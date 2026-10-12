// @ts-check
/* T-21: приложение клиента в Telegram (Mini App) — проверка подписи initData и API клиента. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const TOKEN = 'test-token';
process.env.BOT_TOKEN = TOKEN;                       // до импорта config
process.env.PUBLIC_URL = 'https://salon.example';
import { boot, seedSalon, registerSalon } from './helpers.js';
import { signInitData, verifyInitData } from '../src/tma.js';
import { todayIn, addDays, weekdayOf, localToUtc } from '../src/tz.js';

const TZ = 'Asia/Dushanbe';
let api, close, base, t, staff, service, salon, secret;
/** @type {{method:string, body:any}[]} */
const calls = [];
const nowSec = () => Math.floor(Date.now() / 1000);
const USER = { id: 900100, first_name: 'Ситора', last_name: 'К.', username: 'sitora_k' };
const OTHER = { id: 900200, first_name: 'Чужой' };
const sign = (user, extra = {}) => signInitData({ query_id: 'q1', user, auth_date: String(nowSec()), ...extra }, TOKEN);

/** Запрос от имени пользователя Telegram. init — готовая строка initData. */
const call = async (method, path, init, body = undefined) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', ...(init === null ? {} : { 'x-telegram-init-data': init }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

/** Ближайший рабочий день мастера (пн–сб) начиная с завтра — внутри окна записи клиента. */
function workday() {
  let d = addDays(todayIn(TZ), 1);
  while (weekdayOf(d) === 0) d = addDays(d, 1);
  return d;
}
const DAY = workday();

beforeAll(async () => {
  ({ api, close, base } = await boot('miniapp'));
  const { config } = await import('../src/config.js');
  secret = config.botWebhookSecret;
  const tgm = await import('../src/telegram.js');
  tgm.useFetch(async (url, init) => {
    const method = String(url).split('/').pop();
    calls.push({ method, body: JSON.parse(init.body) });
    const result = method === 'getMe' ? { id: 1, is_bot: true, username: 'SalonTestBot' } : { message_id: 5 };
    return new Response(JSON.stringify({ ok: true, result }), { headers: { 'content-type': 'application/json' } });
  });
  await tgm.getMe();
  ({ token: t, staff, service } = await seedSalon(api));
  salon = (await api('GET', '/api/salon', undefined, t)).body.data;
});
afterAll(async () => close());

describe('подпись Telegram', () => {
  it('верная подпись принимается, пользователь извлекается', () => {
    const v = verifyInitData(sign(USER), TOKEN);
    expect(v?.user.id).toBe(USER.id);
    expect(v?.user.first_name).toBe('Ситора');
  });

  it('чужой токен, подмена данных и просроченная подпись отклоняются', () => {
    expect(verifyInitData(sign(USER), 'other-token')).toBeNull();
    const tampered = sign(USER).replace('900100', '900999');
    expect(verifyInitData(tampered, TOKEN)).toBeNull();
    const old = signInitData({ user: USER, auth_date: String(nowSec() - 2 * 86400) }, TOKEN);
    expect(verifyInitData(old, TOKEN)).toBeNull();
    expect(verifyInitData('', TOKEN)).toBeNull();
    expect(verifyInitData('user=%7B%7D&hash=zz', TOKEN)).toBeNull();
  });

  it('API без подписи или с кривой подписью — 401', async () => {
    expect((await call('GET', `/api/client/${salon.slug}`, null)).status).toBe(401);
    expect((await call('GET', `/api/client/${salon.slug}`, 'user=%7B%22id%22%3A1%7D&auth_date=1&hash=00')).status).toBe(401);
    expect((await call('GET', `/api/client/${salon.slug}`, sign(USER).replace('900100', '1'))).status).toBe(401);
  });
});

describe('первый экран', () => {
  it('салон, услуги, мастера, 14 дней; новый пользователь ещё не клиент', async () => {
    const { status, body } = await call('GET', `/api/client/${salon.slug}`, sign(USER));
    expect(status).toBe(200);
    expect(body.data.salon.name).toBe(salon.name);
    expect(body.data.services).toEqual([{ id: service.id, name: 'Стрижка', durationMin: 60, price: 100 }]);
    expect(body.data.staff).toEqual([{ id: staff.id, name: 'Мастер Анна' }]);
    expect(body.data.days).toHaveLength(14);
    expect(body.data.days[0].date).toBe(todayIn(TZ));
    expect(body.data.me.known).toBe(false);
    expect(body.data.me.name).toBe('Ситора К.');
    expect(body.data.appointments).toEqual([]);
    // закрытых данных салона в ответе нет
    expect(JSON.stringify(body.data)).not.toContain('plan');
  });

  it('неизвестный салон — 404', async () => {
    expect((await call('GET', '/api/client/no-such-salon', sign(USER))).status).toBe(404);
  });
});

describe('запись', () => {
  let slot, apptId;

  it('слоты на рабочий день; день вне окна — 400', async () => {
    const { status, body } = await call('GET', `/api/client/${salon.slug}/slots?date=${DAY}&serviceId=${service.id}&staffId=${staff.id}`, sign(USER));
    expect(status).toBe(200);
    expect(body.data[0].staffId).toBe(staff.id);
    slot = body.data[0].slots.find((s) => s.time === '10:00');
    expect(slot.startsAt).toBe(localToUtc(DAY, 600, TZ));
    expect((await call('GET', `/api/client/${salon.slug}/slots?date=${addDays(todayIn(TZ), 40)}&serviceId=${service.id}`, sign(USER))).status).toBe(400);
    expect((await call('GET', `/api/client/${salon.slug}/slots?date=${addDays(todayIn(TZ), -1)}&serviceId=${service.id}`, sign(USER))).status).toBe(400);
  });

  it('первая запись без имени и телефона — 400', async () => {
    const r = await call('POST', `/api/client/${salon.slug}/appointments`, sign(USER), { serviceId: service.id, staffId: staff.id, startsAt: slot.startsAt });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('name');
  });

  it('первая запись без согласия на обработку данных — 400', async () => {
    const r = await call('POST', `/api/client/${salon.slug}/appointments`, sign(USER),
      { serviceId: service.id, staffId: staff.id, startsAt: slot.startsAt, name: 'Ситора', phone: '93 444 55 66' });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('consent');
  });

  it('с именем и телефоном — запись в журнале салона, клиент привязан, в чат ушло подтверждение', async () => {
    const before = calls.length;
    const r = await call('POST', `/api/client/${salon.slug}/appointments`, sign(USER),
      { serviceId: service.id, staffId: staff.id, startsAt: slot.startsAt, name: 'Ситора', phone: '93 444 55 66', consent: true });
    expect(r.status).toBe(201);
    expect(r.body.data.time).toBe('10:00');
    expect(r.body.data.day).toBe(DAY);
    apptId = r.body.data.id;

    const journal = (await api('GET', `/api/appointments?date=${DAY}`, undefined, t)).body.data.appointments;
    const a = journal.find((x) => x.id === apptId);
    expect(a.source).toBe('miniapp');
    expect(a.clientName).toBe('Ситора');
    expect(a.clientPhone).toBe('+992934445566');
    expect(a.clientTgUser).toBe(String(USER.id));
    expect(a.clientTgChat).toBe(String(USER.id));      // напоминания дойдут
    const c = (await api('GET', `/api/clients/${a.clientId}`, undefined, t)).body.data;
    expect(c.consentSrc).toBe('miniapp');

    const sent = calls.slice(before).find((c) => c.method === 'sendMessage');
    expect(sent.body.chat_id).toBe(String(USER.id));
    expect(sent.body.text).toContain('Вы записаны');
  });

  it('то же время второй раз и время мимо графика — 409', async () => {
    const again = await call('POST', `/api/client/${salon.slug}/appointments`, sign(USER), { serviceId: service.id, staffId: staff.id, startsAt: slot.startsAt });
    expect(again.status).toBe(409);
    const night = await call('POST', `/api/client/${salon.slug}/appointments`, sign(USER), { serviceId: service.id, staffId: staff.id, startsAt: localToUtc(DAY, 180, TZ) });
    expect(night.status).toBe(409);
    // Прошедший РАБОЧИЙ день мастера (пн–сб): выходной отказал бы и так, по графику.
    let pastDay = addDays(todayIn(TZ), -1);
    while (weekdayOf(pastDay) === 0) pastDay = addDays(pastDay, -1);
    const past = await call('POST', `/api/client/${salon.slug}/appointments`, sign(USER), { serviceId: service.id, staffId: staff.id, startsAt: localToUtc(pastDay, 600, TZ) });
    expect(past.status).toBe(409);
  });

  it('знакомому клиенту имя не нужно; «Мои записи» видит только свои', async () => {
    const eleven = localToUtc(DAY, 660, TZ);
    expect((await call('POST', `/api/client/${salon.slug}/appointments`, sign(USER), { serviceId: service.id, staffId: staff.id, startsAt: eleven })).status).toBe(201);
    const mine = (await call('GET', `/api/client/${salon.slug}`, sign(USER))).body.data;
    expect(mine.me.known).toBe(true);
    expect(mine.appointments.map((a) => a.time)).toEqual(['10:00', '11:00']);
    const theirs = (await call('GET', `/api/client/${salon.slug}`, sign(OTHER))).body.data;
    expect(theirs.appointments).toEqual([]);
    expect(theirs.me.known).toBe(false);
  });

  it('чужую запись отменить нельзя, свою — можно, время освобождается', async () => {
    expect((await call('POST', `/api/client/${salon.slug}/appointments/${apptId}/cancel`, sign(OTHER), {})).status).toBe(404);
    const r = await call('POST', `/api/client/${salon.slug}/appointments/${apptId}/cancel`, sign(USER), {});
    expect(r.status).toBe(200);
    expect(r.body.data.status).toBe('cancelled');
    expect((await call('POST', `/api/client/${salon.slug}/appointments/${apptId}/cancel`, sign(USER), {})).status).toBe(400);
    const slots = (await call('GET', `/api/client/${salon.slug}/slots?date=${DAY}&serviceId=${service.id}&staffId=${staff.id}`, sign(USER))).body.data[0].slots.map((s) => s.time);
    expect(slots).toContain('10:00');
    expect(slots).not.toContain('11:00');
  });

  it('запись в чужом салоне по своей подписи не видна', async () => {
    const other = await registerSalon(api, { salonName: 'Другой салон' });
    const otherSalon = (await api('GET', '/api/salon', undefined, other.token)).body.data;
    const r = await call('POST', `/api/client/${otherSalon.slug}/appointments/${apptId}/cancel`, sign(USER), {});
    expect(r.status).toBe(404);
  });

  it('отчёт относит записи из приложения клиента к каналу «бот»', async () => {
    const r = (await api('GET', `/api/reports?from=${DAY}&to=${DAY}`, undefined, t)).body.data;
    expect(r.totals.bySource).toEqual({ app: 0, bot: 2 });
  });
});

describe('бот и страница', () => {
  it('в главном меню бота есть кнопка приложения со ссылкой на салон', async () => {
    const res = await fetch(base + '/api/telegram/webhook', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
      body: JSON.stringify({ message: { chat: { id: 900300 }, from: { id: 900300 }, text: `/start ${salon.slug}` } }),
    });
    expect(res.status).toBe(200);
    const menu = [...calls].reverse().find((c) => c.method === 'sendMessage' && String(c.body.chat_id) === '900300');
    const buttons = menu.body.reply_markup.inline_keyboard.flat();
    const appBtn = buttons.find((b) => b.web_app);
    expect(appBtn.text).toBe('Открыть приложение');
    expect(appBtn.web_app.url).toBe(`https://salon.example/client/?salon=${salon.slug}`);
  });

  it('страница приложения клиента отдаётся и подключает SDK Telegram', async () => {
    const res = await fetch(base + '/client/');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('telegram-web-app.js');
    expect((await fetch(base + '/client/app.js')).status).toBe(200);
  });
});
