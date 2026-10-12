// @ts-check
/* T-27: бонусные визиты — каждый N-й состоявшийся визит бесплатный. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

process.env.BOT_TOKEN = 'test-token';            // до импорта config
import { boot, seedSalon, futureDay } from './helpers.js';
import { localToUtc, addDays } from '../src/tz.js';

const TZ = 'Asia/Dushanbe';
let api, close, base, t, staff, service, salon, secret;
/** @type {{method:string, body:any}[]} */
const calls = [];
const monday = futureDay(1);
let n = 0;
/** Каждое обращение — новый час нового дня: записи одного мастера не пересекаются. */
const nextAt = () => { const i = n++; return localToUtc(addDays(monday, Math.floor(i / 8)), 540 + (i % 8) * 60, TZ); };

beforeAll(async () => {
  ({ api, close, base } = await boot('bonus'));
  const { config } = await import('../src/config.js');
  secret = config.botWebhookSecret;
  const tgm = await import('../src/telegram.js');
  tgm.useFetch(async (url, init) => {
    const method = String(url).split('/').pop();
    calls.push({ method, body: JSON.parse(init.body) });
    const result = method === 'getMe' ? { id: 1, is_bot: true, username: 'SalonTestBot' } : { message_id: 77 };
    return new Response(JSON.stringify({ ok: true, result }), { headers: { 'content-type': 'application/json' } });
  });
  await tgm.getMe();
  ({ token: t, staff, service, salon } = await seedSalon(api));
});
afterAll(async () => close());

const book = (extra) => api('POST', '/api/appointments', { staffId: staff.id, serviceId: service.id, startsAt: nextAt(), ...extra }, t);
const setStatus = (id, status) => api('PATCH', `/api/appointments/${id}`, { status }, t);
/** Записать и отметить «пришёл». */
async function visit(extra) {
  const r = await book(extra);
  expect(r.status).toBe(201);
  await setStatus(r.body.data.id, 'done');
  return r.body.data;
}
const card = async (id) => (await api('GET', `/api/clients/${id}`, undefined, t)).body.data;

describe('программа выключена (по умолчанию)', () => {
  it('ни один визит не бонусный, в карточке клиента нет счётчика', async () => {
    expect(salon.bonusEvery).toBe(0);
    const first = await visit({ clientName: 'Без бонуса', clientPhone: '93 000 00 01' });
    for (let i = 0; i < 3; i++) await visit({ clientId: first.clientId });
    const next = (await book({ clientId: first.clientId })).body.data;
    expect(next.isBonus).toBe(false);
    expect(next.price).toBe(100);
    expect((await card(first.clientId)).toBonus).toBeNull();
  });
});

describe('каждый третий визит бесплатно', () => {
  let clientId, bonusAppt;

  it('настройка: 1 и 21 — отказ, 3 — принято', async () => {
    expect((await api('PATCH', '/api/salon', { bonusEvery: 1 }, t)).status).toBe(400);
    expect((await api('PATCH', '/api/salon', { bonusEvery: 21 }, t)).status).toBe(400);
    expect((await api('PATCH', '/api/salon', { bonusEvery: 2.5 }, t)).status).toBe(400);
    const r = await api('PATCH', '/api/salon', { bonusEvery: 3 }, t);
    expect(r.status).toBe(200);
    expect(r.body.data.bonusEvery).toBe(3);
  });

  it('два состоявшихся визита — третий записывается бесплатным', async () => {
    const first = await visit({ clientName: 'Бонусная', clientPhone: '93 000 00 02' });
    clientId = first.clientId;
    expect(first.isBonus).toBe(false);
    expect((await card(clientId)).toBonus).toBe(1);
    await visit({ clientId });
    const c = await card(clientId);
    expect(c.toBonus).toBe(0);
    expect(c.bonusNext).toBe(true);
    const list = (await api('GET', '/api/clients?q=бонусная', undefined, t)).body.data;
    expect(list[0].toBonus).toBe(0);
    expect(list[0].doneVisits).toBe(2);

    bonusAppt = (await book({ clientId })).body.data;
    expect(bonusAppt.isBonus).toBe(true);
    expect(bonusAppt.price).toBe(0);
  });

  it('пока бонусный визит записан, второй бонус не выдаётся', async () => {
    const other = (await book({ clientId })).body.data;
    expect(other.isBonus).toBe(false);
    expect(other.price).toBe(100);
    const c = await card(clientId);
    expect(c.toBonus).toBe(0);
    expect(c.bonusNext).toBe(false);
    await setStatus(other.id, 'cancelled');
  });

  it('смена услуги у бонусного визита не возвращает цену', async () => {
    const dear = (await api('POST', '/api/services', { name: 'Окрашивание', durationMin: 60, price: 250 }, t)).body.data;
    const r = await api('PATCH', `/api/appointments/${bonusAppt.id}`, { serviceId: dear.id }, t);
    expect(r.status).toBe(200);
    expect(r.body.data.price).toBe(0);
    expect(r.body.data.isBonus).toBe(true);
  });

  it('бонусный визит состоялся — счёт начинается заново', async () => {
    await setStatus(bonusAppt.id, 'done');
    const c = await card(clientId);
    expect(c.doneVisits).toBe(3);
    expect(c.toBonus).toBe(2);
    expect((await book({ clientId })).body.data.isBonus).toBe(false);
  });

  it('неявка на бонусный визит бонус не сжигает', async () => {
    const first = await visit({ clientName: 'Забывчивая', clientPhone: '93 000 00 03' });
    await visit({ clientId: first.clientId });
    const free = (await book({ clientId: first.clientId })).body.data;
    expect(free.isBonus).toBe(true);
    await setStatus(free.id, 'no_show');
    const again = (await book({ clientId: first.clientId })).body.data;
    expect(again.isBonus).toBe(true);
    expect(again.price).toBe(0);
  });

  it('выручка в отчёте бонусный визит не считает', async () => {
    const r = (await api('GET', `/api/reports?from=${monday}&to=${addDays(monday, 10)}`, undefined, t)).body.data;
    // «Бонусная»: два платных по 100 и бесплатный; «Без бонуса»: четыре по 100; «Забывчивая»: два по 100.
    expect(r.totals.revenue).toBe(800);
    expect(r.totals.done).toBe(9);
  });
});

describe('бот', () => {
  const CHAT = 777001;
  const hook = (update) => fetch(base + '/api/telegram/webhook', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
    body: JSON.stringify(update),
  });
  const text = (s) => hook({ message: { chat: { id: CHAT }, from: { id: CHAT }, text: s } });
  const press = (data) => hook({ callback_query: { id: 'q', from: { id: CHAT }, data, message: { message_id: 77, chat: { id: CHAT } } } });
  const last = () => [...calls].reverse().find((c) => c.method === 'sendMessage' || c.method === 'editMessageText');
  let dayN = 21;   // понедельник через три недели: у мастера график пн–сб
  /** Дойти до экрана подтверждения на новом дне. */
  async function toConfirm() {
    const day = addDays(monday, dayN++);
    await press('book'); await press(`svc:${service.id}`); await press(`staff:${staff.id}`); await press(`day:${day}`);
    await press(`slot:${staff.id}:600`);
    return day;
  }
  const markDone = async (day) => {
    const a = (await api('GET', `/api/appointments?date=${day}`, undefined, t)).body.data.appointments.find((x) => x.startMin === 600);
    await setStatus(a.id, 'done');
    return a;
  };

  it('после записи бот говорит, сколько осталось до бесплатного визита', async () => {
    const s = (await api('GET', '/api/salon', undefined, t)).body.data;
    await text(`/start ${s.slug}`);
    const d1 = await toConfirm();
    await press('agree'); await text('Малика'); await text('93 000 00 04');
    await press('confirm');
    expect(last().body.text).toContain('Вы записаны');
    expect(last().body.text).toContain('До бесплатного визита осталось: 2');
    await markDone(d1);
    const d2 = await toConfirm();
    await press('confirm');
    expect(last().body.text).toContain('До бесплатного визита осталось: 1');
    await markDone(d2);
  });

  it('третий визит: в подтверждении цена 0 и пометка, запись бесплатная', async () => {
    const d3 = await toConfirm();
    expect(last().body.text).toContain('Проверьте запись');
    expect(last().body.text).toContain('· 0 сом.');
    expect(last().body.text).toContain('бонусный');
    await press('confirm');
    expect(last().body.text).toContain('Этот визит — бонусный');
    const a = (await api('GET', `/api/appointments?date=${d3}`, undefined, t)).body.data.appointments.find((x) => x.startMin === 600);
    expect(a.isBonus).toBe(true);
    expect(a.price).toBe(0);
    expect(a.source).toBe('bot');
  });
});
