// @ts-check
/* Бот записи с поддельным Telegram: обновления шлём в webhook, ответы бота ловим из подменённой
   сети. Настоящий Telegram проверяется только с токеном владельца. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

process.env.BOT_TOKEN = 'test-token';            // до импорта config
import { boot, seedSalon, futureDay } from './helpers.js';
import { localToUtc } from '../src/tz.js';

let api, close, base, t, staff, service, salon, secret;
/** @type {{method:string, body:any}[]} */
const calls = [];
let tgm, reminders, repo;

beforeAll(async () => {
  ({ api, close, base } = await boot('bot'));
  const { config } = await import('../src/config.js');
  secret = config.botWebhookSecret;
  tgm = await import('../src/telegram.js');
  reminders = await import('../src/reminders.js');
  repo = await import('../src/repo.js');
  tgm.useFetch(async (url, init) => {
    const method = String(url).split('/').pop();
    calls.push({ method, body: JSON.parse(init.body) });
    const result = method === 'getMe' ? { id: 1, is_bot: true, username: 'SalonTestBot' } : { message_id: 77 };
    return new Response(JSON.stringify({ ok: true, result }), { headers: { 'content-type': 'application/json' } });
  });
  await tgm.getMe();
  ({ token: t, staff, service } = await seedSalon(api));
  // Вторые услуга и мастер — чтобы в основном сценарии был настоящий выбор (с одним вариантом шаг пропускается).
  await api('POST', '/api/services', { name: 'Окрашивание', durationMin: 120, price: 300 }, t);
  await api('POST', '/api/staff', { name: 'Мастер Зарина', color: '#60a5fa' }, t);
  salon = (await api('GET', '/api/salon', undefined, t)).body.data;
});
afterAll(async () => close());

const CHAT = 555001;
const monday = futureDay(1);
const hook = (update, headerSecret = secret) => fetch(base + '/api/telegram/webhook', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': headerSecret },
  body: JSON.stringify(update),
});
const text = (s, chat = CHAT) => hook({ message: { chat: { id: chat }, from: { id: chat }, text: s } });
const press = (data, chat = CHAT) => hook({ callback_query: { id: 'q1', from: { id: chat }, data, message: { message_id: 77, chat: { id: chat } } } });
const last = () => [...calls].reverse().find((c) => c.method === 'sendMessage' || c.method === 'editMessageText');
const buttons = () => (last()?.body.reply_markup?.inline_keyboard || []).flat();

describe('webhook', () => {
  it('ссылка записи появляется в настройках салона', () => {
    expect(salon.slug).toBeTruthy();
    expect(salon.botLink).toBe(`https://t.me/SalonTestBot?start=${salon.slug}`);
    expect(salon.botConfigured).toBe(true);
  });

  it('чужой секрет — 403, обновление не обрабатывается', async () => {
    const before = calls.length;
    expect((await hook({ message: { chat: { id: 1 }, text: '/start' } }, 'wrong')).status).toBe(403);
    expect((await hook({ message: { chat: { id: 1 }, text: '/start' } }, '')).status).toBe(403);
    expect(calls.length).toBe(before);
  });
});

describe('сценарий записи', () => {
  let bookedId;

  it('/start без ссылки — просим ссылку; с неизвестным салоном — не нашли', async () => {
    await text('/start');
    expect(last().body.text).toContain('ссылку салона');
    await text('/start no-such-salon');
    expect(last().body.text).toContain('не нашли');
  });

  it('/start <slug> — меню салона', async () => {
    expect((await text(`/start ${salon.slug}`)).status).toBe(200);
    expect(last().body.text).toContain(salon.name);
    expect(buttons().map((b) => b.callback_data)).toEqual(['book', 'my']);
  });

  it('услуга → мастер → день → время', async () => {
    await press('book');
    expect(last().body.text).toContain('услугу');
    const svcBtn = buttons().find((b) => b.callback_data === `svc:${service.id}`);
    expect(svcBtn.text).toContain('Стрижка');

    await press(`svc:${service.id}`);
    expect(buttons().some((b) => b.callback_data === 'staff:any')).toBe(true);
    expect(buttons().some((b) => b.callback_data === `staff:${staff.id}`)).toBe(true);

    await press(`staff:${staff.id}`);
    expect(buttons().filter((b) => b.callback_data.startsWith('day:'))).toHaveLength(7);

    await press(`day:${monday}`);
    const slots = buttons().filter((b) => b.callback_data.startsWith('slot:'));
    expect(slots.length).toBeGreaterThan(20);
    expect(slots[0].text).toBe('09:00');
    expect(slots[0].callback_data).toBe(`slot:${staff.id}:540`);
  });

  it('новый клиент: имя и телефон, затем подтверждение', async () => {
    await press(`slot:${staff.id}:600`);
    expect(last().body.text).toContain('Вы согласны на обработку');
    expect(last().body.text).toContain('/policy');
    await text('Фарангис');                      // без согласия имя не принимается — бот возвращает в меню
    expect(last().body.text).not.toContain('номер');
    await press('book'); await press(`svc:${service.id}`); await press(`staff:${staff.id}`); await press(`day:${monday}`);
    await press(`slot:${staff.id}:600`);
    await press('agree');
    expect(last().body.text).toContain('зовут');
    await text('Фарангис');
    expect(last().body.text).toContain('номер');
    await text('не номер');
    expect(last().body.text).toContain('Не похоже');
    await text('93 777 88 99');
    expect(last().body.text).toContain('Проверьте запись');
    expect(last().body.text).toContain('Фарангис');
    expect(last().body.text).toContain('+992937778899');
    expect(last().body.text).toContain('10:00');
  });

  it('подтверждение создаёт запись из бота в журнале салона', async () => {
    await press('confirm');
    expect(last().body.text).toContain('Вы записаны');
    const day = (await api('GET', `/api/appointments?date=${monday}`, undefined, t)).body.data;
    const a = day.appointments.find((x) => x.startMin === 600);
    expect(a).toBeTruthy();
    expect(a.source).toBe('bot');
    expect(a.clientName).toBe('Фарангис');
    expect(a.clientPhone).toBe('+992937778899');
    bookedId = a.id;
    const c = (await api('GET', `/api/clients/${a.clientId}`, undefined, t)).body.data;
    expect(c.consentSrc).toBe('bot');
    expect(c.consentAt).toBeTruthy();
    expect(c.marketingOk).toBe(false);                    // новости — отдельное согласие
  });

  it('новости включаются только кнопкой, после этого кнопки нет', async () => {
    expect(buttons().some((b) => b.callback_data === 'news')).toBe(true);
    await press('news');
    expect(last().body.text).toContain('/stop');
    const c = await repo.findClientByTg(salon.id, String(CHAT));
    expect(c.marketingOk).toBe(true);
    const { afterBooking, TEXTS } = await import('../src/bot.js');
    expect(afterBooking(TEXTS.ru, c, [])).toHaveLength(1);
  });

  it('занятое время не предлагается, а попытка взять его — «только что заняли»', async () => {
    await press('book'); await press(`svc:${service.id}`); await press(`staff:${staff.id}`); await press(`day:${monday}`);
    const slots = buttons().filter((b) => b.callback_data.startsWith('slot:')).map((b) => b.text);
    expect(slots).not.toContain('10:00');
    expect(slots).not.toContain('09:15');
    expect(slots).toContain('11:00');
    await press(`slot:${staff.id}:600`);
    expect(last().body.text).toContain('заняли');
  });

  it('знакомый клиент: имя и телефон не спрашиваем, сразу подтверждение', async () => {
    await press(`day:${monday}`);
    await press(`slot:${staff.id}:720`);
    expect(last().body.text).toContain('Проверьте запись');
    expect(last().body.text).toContain('Фарангис');
    await press('confirm');
    expect(last().body.text).toContain('Вы записаны');
    const clients = (await api('GET', '/api/clients?q=фаранг', undefined, t)).body.data;
    expect(clients).toHaveLength(1);      // не задвоился
    expect(clients[0].visits).toBe(2);
  });

  it('«Мои записи» показывает обе, отмена освобождает время', async () => {
    await press('my');
    expect(last().body.text).toContain('10:00');
    expect(last().body.text).toContain('12:00');
    const cancelBtn = buttons().find((b) => b.callback_data === `cancel:${bookedId}`);
    expect(cancelBtn).toBeTruthy();
    await press(`cancel:${bookedId}`);
    expect(last().body.text).toContain('отменена');
    const a = (await api('GET', `/api/appointments/${bookedId}`, undefined, t)).body.data;
    expect(a.status).toBe('cancelled');
    // чужую запись отменить нельзя
    await text(`/start ${salon.slug}`, 555002);
    await press(`cancel:${bookedId}`, 555002);
    expect(last().body.text).toContain('не ваша');
  });

  it('перенос своей записи: день → время → перенесена; занятое — отказ', async () => {
    await press('my');
    const moveBtn = buttons().find((b) => b.callback_data.startsWith('move:'));
    expect(moveBtn).toBeTruthy();
    const id = moveBtn.callback_data.slice(5);
    await press(`move:${id}`);
    expect(last().body.text).toContain('перенести');
    await press(`day:${monday}`);
    const slots = buttons().filter((b) => b.callback_data.startsWith('slot:'));
    expect(slots.some((b) => b.text === '14:00')).toBe(true);
    // занятое чужой записью время: ставим запись через API на 15:00 и пробуем туда
    const busy = localToUtc(monday, 900, 'Asia/Dushanbe');
    expect((await api('POST', '/api/appointments', { staffId: staff.id, serviceId: service.id, startsAt: busy, clientName: 'Кто-то' }, t)).status).toBe(201);
    await press(`slot:${staff.id}:900`);
    expect(last().body.text).toContain('заняли');
    await press(`day:${monday}`);
    await press(`slot:${staff.id}:840`);
    expect(last().body.text).toContain('перенесена');
    const a = (await api('GET', `/api/appointments/${id}`, undefined, t)).body.data;
    expect(a.startsAt).toBe(localToUtc(monday, 840, 'Asia/Dushanbe'));
    expect(a.status).toBe('booked');
  });

  it('QR-код ссылки отдаётся как SVG', async () => {
    const { status, body } = await api('GET', '/api/salon/qr', undefined, t);
    expect(status).toBe(200);
    expect(body.data.link).toContain('t.me/SalonTestBot?start=');
    expect(body.data.svg).toContain('<svg');
  });

  it('салон на таджикском — бот отвечает по-таджикски', async () => {
    const { registerSalon } = await import('./helpers.js');
    const tj = await registerSalon(api, { salonName: 'Салони Нигина' });
    await api('PATCH', '/api/salon', { lang: 'tg' }, tj.token);
    const tjSalon = (await api('GET', '/api/salon', undefined, tj.token)).body.data;
    await text(`/start ${tjSalon.slug}`, 555003);
    expect(last().body.text).toContain('Чӣ кор кунем?');
    expect(buttons().map((b) => b.text)).toEqual(['Қайд шудан', 'Қайдҳои ман']);
    await press('book', 555003);
    expect(last().body.text).toContain('ҳоло хизмат барои қайд нест');
    await text('/stop', 555003);
    expect(last().body.text).toContain('Хабарҳои салон дигар');
  });

  it('одна услуга и один мастер — выбор не предлагается, бот сразу спрашивает день', async () => {
    const solo = await seedSalon(api);
    const soloSalon = (await api('GET', '/api/salon', undefined, solo.token)).body.data;
    const chat = 555004;
    await text(`/start ${soloSalon.slug}`, chat);
    await press('book', chat);
    expect(buttons().filter((b) => b.callback_data.startsWith('day:'))).toHaveLength(7);
    expect(buttons().some((b) => b.callback_data.startsWith('svc:') || b.callback_data.startsWith('staff:'))).toBe(false);
    expect(last().body.text).toContain('Стрижка');          // на что записываемся — видно без шага выбора
    expect(last().body.text).toContain('Мастер Анна');
    expect(last().body.text).toContain('На какой день?');

    await press(`day:${monday}`, chat);
    const slots = buttons().filter((b) => b.callback_data.startsWith('slot:'));
    expect(slots[0].text).toBe('09:00');                     // мастер известен — имя в кнопке не нужно
    expect(slots[0].callback_data).toBe(`slot:${solo.staff.id}:540`);
  });

  it('одна услуга, мастеров двое — спрашиваем только мастера', async () => {
    const duo = await seedSalon(api);
    await api('POST', '/api/staff', { name: 'Мастер Зарина', color: '#60a5fa' }, duo.token);
    const duoSalon = (await api('GET', '/api/salon', undefined, duo.token)).body.data;
    const chat = 555005;
    await text(`/start ${duoSalon.slug}`, chat);
    await press('book', chat);
    expect(last().body.text).toContain('Стрижка');
    expect(last().body.text).toContain('К кому записать?');
    expect(buttons().some((b) => b.callback_data === 'staff:any')).toBe(true);
    expect(buttons().some((b) => b.callback_data.startsWith('svc:'))).toBe(false);
  });

  it('любой мастер: слоты подписаны именем мастера', async () => {
    await press('book'); await press(`svc:${service.id}`); await press('staff:any'); await press(`day:${monday}`);
    const slots = buttons().filter((b) => b.callback_data.startsWith('slot:'));
    expect(slots[0].text).toContain('Мастер Анна');
  });
});

describe('напоминания', () => {
  const H = 3600_000;
  const now = new Date();
  const at = (hours) => new Date(now.getTime() + hours * H).toISOString();
  let client, db, other, a1;
  const collect = () => { const sent = []; return { sent, send: async (chatId, txt) => { sent.push({ chatId, txt }); return { ok: true }; } }; };
  /** Запись «сделана давно»: иначе напоминание о только что созданной записи не уходит. */
  const bookOld = async (staffId, startsAt, extra = { clientId: client.id }) => {
    const r = await api('POST', '/api/appointments', { staffId, serviceId: service.id, startsAt, ...extra }, t);
    expect(r.status).toBe(201);
    await db.run('UPDATE appointments SET created_at = ? WHERE id = ?', [at(-72), r.body.data.id]);
    return r.body.data;
  };

  beforeAll(async () => {
    db = await import('../src/db.js');
    client = (await api('GET', '/api/clients?q=фаранг', undefined, t)).body.data[0];
    other = (await api('POST', '/api/staff', { name: 'Второй мастер' }, t)).body.data;
  });

  it('за сутки и ближе к визиту — по одному разу, только клиентам из Telegram', async () => {
    a1 = await bookOld(staff.id, at(20));                                  // «за сутки»
    await bookOld(staff.id, at(1.5));                                      // «скоро»
    await bookOld(other.id, at(21), { clientName: 'Без телеграма' });      // нет Telegram — молчим
    // записался только что на завтра — напоминать «за сутки» не о чем
    expect((await api('POST', '/api/appointments', { staffId: other.id, serviceId: service.id, startsAt: at(10), clientId: client.id }, t)).status).toBe(201);

    const { sent, send } = collect();
    expect(await reminders.tickReminders(now, send)).toBe(2);
    expect(sent.every((s) => s.chatId === String(CHAT))).toBe(true);
    expect(sent.some((s) => s.txt.includes('Напоминаем о вашей записи'))).toBe(true);
    expect(sent.some((s) => s.txt.includes('Скоро ваша запись'))).toBe(true);
    expect(await reminders.tickReminders(now, send)).toBe(2 - 2);          // второй раз — ничего
  });

  it('сервер проспал оба окна и проснулся за час до визита — уходит одно напоминание', async () => {
    await bookOld(other.id, at(40));
    const { sent, send } = collect();
    expect(await reminders.tickReminders(new Date(now.getTime() + 39 * H), send)).toBe(1);
    expect(sent[0].txt).toContain('Скоро ваша запись');
  });

  it('перенос записи — о новом времени напоминаем заново', async () => {
    expect((await api('PATCH', `/api/appointments/${a1.id}`, { startsAt: at(22) }, t)).status).toBe(200);
    const { sent, send } = collect();
    expect(await reminders.tickReminders(now, send)).toBe(1);
    expect(sent[0].txt).toContain('Напоминаем о вашей записи');
  });

  it('салон выключил напоминания — тишина', async () => {
    await api('PATCH', '/api/salon', { reminders: false }, t);
    const third = (await api('POST', '/api/staff', { name: 'Третий мастер' }, t)).body.data;
    await bookOld(third.id, at(19));
    expect(await reminders.tickReminders(now, async () => ({ ok: true }))).toBe(0);
    await api('PATCH', '/api/salon', { reminders: true }, t);
  });
});

describe('ссылка салона', () => {
  it('имя ссылки можно сменить; занятое или кривое — отказ', async () => {
    const r = await api('PATCH', '/api/salon', { slug: 'sitora-dushanbe' }, t);
    expect(r.status).toBe(200);
    expect(r.body.data.botLink).toBe('https://t.me/SalonTestBot?start=sitora-dushanbe');
    expect((await api('PATCH', '/api/salon', { slug: 'Плохо!' }, t)).status).toBe(400);
    expect((await api('PATCH', '/api/salon', { slug: 'ab' }, t)).status).toBe(400);
    const other = await (await import('./helpers.js')).registerSalon(api, { salonName: 'Другой' });
    expect((await api('PATCH', '/api/salon', { slug: 'sitora-dushanbe' }, other.token)).status).toBe(409);
    expect(await repo.getSalonBySlug('sitora-dushanbe')).toBeTruthy();
  });
});
