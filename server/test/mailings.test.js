// @ts-check
/* Рассылки: сегменты, снимок получателей, отправка пачками, лимит частоты, отписка через бота. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

process.env.BOT_TOKEN = 'test-token';
import { boot, seedSalon, registerSalon } from './helpers.js';

let api, close, base, t, staff, service, salon, repo, mailings, secret;
const DAY = 86400000;

beforeAll(async () => {
  ({ api, close, base } = await boot('mailings'));
  const { config } = await import('../src/config.js');
  secret = config.botWebhookSecret;
  const tgm = await import('../src/telegram.js');
  tgm.useFetch(async () => new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { headers: { 'content-type': 'application/json' } }));
  repo = await import('../src/repo.js');
  mailings = await import('../src/mailings.js');
  ({ token: t, staff, service, salon } = await seedSalon(api));
});
afterAll(async () => close());

const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
const ahead = (days) => new Date(Date.now() + days * DAY).toISOString();
const md = (daysAhead) => { const d = new Date(Date.now() + daysAhead * DAY + 5 * 3600000); return `${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };

/** Клиент с Telegram (или без) и визитом в прошлом. */
async function mkClient(name, { tg = true, lastVisitDaysAgo = null, upcoming = false, birthday = '', marketingOk = true } = {}) {
  const c = await repo.createClient(salon.id, { name, phone: '', tgUserId: tg ? `u-${name}` : '', tgChatId: tg ? `c-${name}` : '' });
  if (birthday || !marketingOk) await repo.updateClient(salon.id, c.id, { birthday, marketingOk });
  if (lastVisitDaysAgo !== null) {
    const r = await api('POST', '/api/appointments', { staffId: staff.id, serviceId: service.id, startsAt: ago(lastVisitDaysAgo), clientId: c.id }, t);
    expect(r.status).toBe(201);
    await api('PATCH', `/api/appointments/${r.body.data.id}`, { status: 'done' }, t);
  }
  if (upcoming) expect((await api('POST', '/api/appointments', { staffId: staff.id, serviceId: service.id, startsAt: ahead(2), clientId: c.id }, t)).status).toBe(201);
  return c;
}
const preview = async (segment) => (await api('POST', '/api/mailings/preview', { segment }, t)).body;

describe('сегменты', () => {
  beforeAll(async () => {
    await mkClient('Давно', { lastVisitDaysAgo: 90 });                       // не был 60+ → да
    await mkClient('Недавно', { lastVisitDaysAgo: 10 });                     // был недавно → нет
    await mkClient('ДавноНоЗаписан', { lastVisitDaysAgo: 91, upcoming: true }); // уже записан → нет
    await mkClient('БезТелеграма', { tg: false, lastVisitDaysAgo: 92 });     // недостижим
    await mkClient('Именинник', { birthday: `1990-${md(3)}` });              // ДР через 3 дня
    await mkClient('ИменинникПозже', { birthday: md(20) });                  // через 20 дней
    await mkClient('Отписан', { lastVisitDaysAgo: 93, marketingOk: false }); // отказался
  });

  it('«не был 60+ дней»: только давние без будущей записи и с Telegram', async () => {
    const r = await preview({ type: 'inactive', days: 60 });
    expect(r.data.count).toBe(1);
    expect(r.data.sample).toEqual(['Давно']);
  });

  it('именинники в ближайшие 7 дней', async () => {
    expect((await preview({ type: 'birthday', within: 7 })).data.sample).toEqual(['Именинник']);
    expect((await preview({ type: 'birthday', within: 30 })).data.count).toBe(2);
  });

  it('по услуге — все, кто её делал; «все» — все достижимые', async () => {
    expect((await preview({ type: 'service', serviceId: service.id })).data.count).toBe(3);   // Давно, Недавно, ДавноНоЗаписан
    expect((await preview({ type: 'all' })).data.count).toBe(5);
  });

  it('кривой сегмент — 400', async () => {
    expect((await api('POST', '/api/mailings/preview', { segment: { type: 'inactive', days: 0 } }, t)).status).toBe(400);
    expect((await api('POST', '/api/mailings/preview', { segment: { type: 'что-то' } }, t)).status).toBe(400);
  });

  it('мастеру рассылки недоступны', async () => {
    const u = (await api('POST', '/api/users', { name: 'М', phone: '+992900777001', password: 'master1', role: 'master' }, t)).body.data;
    const login = (await api('POST', '/api/auth/login', { phone: u.phone, password: 'master1' })).body.data;
    expect((await api('GET', '/api/mailings', undefined, login.token)).status).toBe(403);
  });
});

describe('отправка', () => {
  let first;

  it('создание фиксирует получателей, отправка подставляет имя и салон', async () => {
    const r = await api('POST', '/api/mailings', { title: 'Скидка', text: '{name}, в {salon} скидка 20% на стрижку до пятницы!', segment: { type: 'inactive', days: 60 } }, t);
    expect(r.status).toBe(201);
    first = r.body.data;
    expect(first.total).toBe(1);
    expect(first.status).toBe('scheduled');

    const sent = [];
    const n = await mailings.tickMailings(new Date(), async (chatId, text) => { sent.push({ chatId, text }); return { ok: true }; });
    expect(n).toBe(1);
    expect(sent[0].chatId).toBe('c-Давно');
    expect(sent[0].text).toContain('Давно, в Тестовый салон скидка 20%');
    expect(sent[0].text).toContain('/stop');
    const m = (await api('GET', `/api/mailings/${first.id}`, undefined, t)).body.data;
    expect(m.status).toBe('done');
    expect(m.sent).toBe(1);
  });

  it('лимит частоты: тому же клиенту вторая рассылка за неделю пропускается', async () => {
    const r = await api('POST', '/api/mailings', { title: 'Ещё', text: 'Ещё одно предложение для вас', segment: { type: 'all' } }, t);
    expect(r.status).toBe(201);
    expect(r.body.data.total).toBe(5);
    const sent = [];
    await mailings.tickMailings(new Date(), async (chatId) => { sent.push(chatId); return { ok: true }; });
    const m = (await api('GET', `/api/mailings/${r.body.data.id}`, undefined, t)).body.data;
    expect(sent).not.toContain('c-Давно');
    expect(sent.length).toBe(4);
    expect(m.items.find((i) => i.clientName === 'Давно').reason).toContain('уже получал');
    expect(m.skipped).toBe(1);
    expect(m.sent).toBe(4);
    expect(m.status).toBe('done');
  });

  it('запланированная на будущее не уходит раньше времени; отмена останавливает', async () => {
    // новый клиент, чтобы лимит не мешал
    await mkClient('Будущий', { lastVisitDaysAgo: 101 });
    const at = new Date(Date.now() + 3600000).toISOString();
    const r = await api('POST', '/api/mailings', { title: 'Потом', text: 'Через час', segment: { type: 'inactive', days: 60 }, scheduledAt: at }, t);
    expect(r.status).toBe(201);
    expect(await mailings.tickMailings(new Date(), async () => ({ ok: true }))).toBe(0);
    expect((await api('POST', `/api/mailings/${r.body.data.id}/cancel`, {}, t)).body.data.status).toBe('cancelled');
    expect(await mailings.tickMailings(new Date(Date.now() + 2 * 3600000), async () => ({ ok: true }))).toBe(0);
  });

  it('ошибка отправки — failed, остальные уходят', async () => {
    await mkClient('Заблокировал', { lastVisitDaysAgo: 102 });
    const r = await api('POST', '/api/mailings', { title: 'Тест', text: 'Проверка доставки', segment: { type: 'inactive', days: 60 } }, t);
    await mailings.tickMailings(new Date(), async (chatId) => (chatId === 'c-Заблокировал' ? { ok: false, description: 'Forbidden: bot was blocked' } : { ok: true }));
    const m = (await api('GET', `/api/mailings/${r.body.data.id}`, undefined, t)).body.data;
    expect(m.failed).toBe(1);
    expect(m.status).toBe('done');
  });

  it('пустой сегмент — 400, короткий текст — 400', async () => {
    expect((await api('POST', '/api/mailings', { title: 'x', text: 'Текст рассылки', segment: { type: 'birthday', within: 0 } }, t)).status).toBe(400);
    expect((await api('POST', '/api/mailings', { title: 'x', text: 'кор', segment: { type: 'all' } }, t)).status).toBe(400);
  });
});

describe('отписка через бота', () => {
  it('/stop снимает согласие, /resume возвращает', async () => {
    const hook = (txt) => fetch(base + '/api/telegram/webhook', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
      body: JSON.stringify({ message: { chat: { id: 'c-Недавно' }, from: { id: 'u-Недавно' }, text: txt } }),
    });
    const flag = async () => (await repo.searchClients(salon.id, 'недавно'))[0].marketingOk;
    const before = (await preview({ type: 'all' })).data.count;
    expect((await hook('/stop')).status).toBe(200);
    expect(await flag()).toBe(false);
    expect((await preview({ type: 'all' })).data.count).toBe(before - 1);
    await hook('/resume');
    expect(await flag()).toBe(true);
    expect((await preview({ type: 'all' })).data.count).toBe(before);
  });

  it('день рождения клиента правится из карточки, кривая дата — 400', async () => {
    const c = (await api('GET', '/api/clients?q=недавно', undefined, t)).body.data[0];
    expect((await api('PATCH', `/api/clients/${c.id}`, { birthday: '03-08' }, t)).body.data.birthday).toBe('03-08');
    expect((await api('PATCH', `/api/clients/${c.id}`, { birthday: '8 марта' }, t)).status).toBe(400);
    expect((await api('PATCH', `/api/clients/${c.id}`, { marketingOk: false }, t)).body.data.marketingOk).toBe(false);
  });
});

describe('изоляция', () => {
  it('чужой салон не видит рассылок', async () => {
    const other = await registerSalon(api, { salonName: 'Чужой' });
    expect((await api('GET', '/api/mailings', undefined, other.token)).body.data.list).toEqual([]);
    const mine = (await api('GET', '/api/mailings', undefined, t)).body.data.list[0];
    expect((await api('GET', `/api/mailings/${mine.id}`, undefined, other.token)).status).toBe(404);
  });
});
