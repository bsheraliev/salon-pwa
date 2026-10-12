// @ts-check
/* T-30: оплата тарифа «Про» через Alif — создание оплаты, вебхук с подписью, срок тарифа. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';

process.env.PAYMENT_PROVIDER = 'alif';              // до импорта config
process.env.ALIF_TOKEN = 'alif-token';
process.env.ALIF_SECRET = 'alif-secret';
process.env.PRO_PRICE_TJS = '150';
process.env.PUBLIC_URL = 'https://salon.example';
process.env.ADMIN_TOKEN = 'admin-secret';
import { boot, registerSalon, nextPhone } from './helpers.js';

let api, close, base, owner, db, pay;
/** @type {{url:string, init:any}[]} */
const outgoing = [];
let providerOk = true;
const DAY = 86400000;

beforeAll(async () => {
  ({ api, close, base } = await boot('billing'));
  db = await import('../src/db.js');
  pay = await import('../src/payments.js');
  pay.useFetch(async (url, init) => {
    outgoing.push({ url: String(url), init });
    return providerOk
      ? new Response(JSON.stringify({ id: 'alif-777', url: 'https://pay.alif.test/abc' }), { headers: { 'content-type': 'application/json' } })
      : new Response(JSON.stringify({ error: 'down' }), { status: 500, headers: { 'content-type': 'application/json' } });
  });
  owner = await registerSalon(api, { salonName: 'Платящий салон' });
});
afterAll(async () => close());

const sigOf = (raw) => crypto.createHmac('sha256', 'alif-secret').update(raw).digest('base64');
/** Вебхук Alif. sig: undefined — верная подпись, null — без заголовка, строка — как есть. */
const hook = async (obj, sig = undefined) => {
  const raw = JSON.stringify(obj);
  const res = await fetch(base + '/api/webhooks/alif', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(sig === null ? {} : { signature: sig ?? sigOf(raw) }) },
    body: raw,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const salonNow = async () => (await api('GET', '/api/salon', undefined, owner.token)).body.data;
const checkout = (months, token = owner.token) => api('POST', '/api/billing/checkout', { months }, token);

describe('раздел оплаты', () => {
  it('включён: цена, сроки, текущий тариф', async () => {
    const { status, body } = await api('GET', '/api/billing', undefined, owner.token);
    expect(status).toBe(200);
    expect(body.data).toMatchObject({ enabled: true, provider: 'alif', price: 150, currency: 'TJS', months: [1, 3, 12], plan: 'free', planUntil: '' });
    expect(body.data.orders).toEqual([]);
  });

  it('оплатить может только владелец; срок — только из списка', async () => {
    const admin = (await api('POST', '/api/users', { name: 'Админ', phone: nextPhone(), password: 'admin12', role: 'admin' }, owner.token)).body.data;
    const adminToken = (await api('POST', '/api/auth/login', { phone: admin.phone, password: 'admin12' })).body.data.token;
    expect((await checkout(1, adminToken)).status).toBe(403);
    expect((await checkout(2)).status).toBe(400);
    expect((await api('POST', '/api/billing/checkout', {}, owner.token)).status).toBe(400);
    expect((await api('GET', '/api/billing', undefined, adminToken)).status).toBe(200);
  });

  it('симуляция оплаты при боевом провайдере недоступна', async () => {
    expect((await api('POST', '/api/billing/dev/pay/or_x', {}, owner.token)).status).toBe(404);
  });
});

describe('оплата и вебхук', () => {
  let order;

  it('создание оплаты уходит в Alif с токеном, суммой и адресом вебхука', async () => {
    const r = await checkout(1);
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({ amount: 150, url: 'https://pay.alif.test/abc', simulate: false });
    order = r.body.data;
    const req = outgoing.at(-1);
    expect(req.url).toBe('https://api.alifpay.uz/v2/checkout');
    expect(req.init.headers.Token).toBe('alif-token');
    expect(JSON.parse(req.init.body)).toEqual({
      order_id: order.orderId, amount: 150, currency: 'TJS',
      return_url: 'https://salon.example/#settings', callback_url: 'https://salon.example/api/webhooks/alif',
    });
    expect((await salonNow()).plan).toBe('free');       // до вебхука тариф не меняется
  });

  it('без подписи и с чужой подписью вебхук отклоняется, тариф не меняется', async () => {
    const body = { order_id: order.orderId, status: 'ok', amount: 150 };
    expect((await hook(body, null)).status).toBe(403);
    expect((await hook(body, 'AAAA')).status).toBe(403);
    expect((await hook(body, crypto.createHmac('sha256', 'wrong').update(JSON.stringify(body)).digest('base64'))).status).toBe(403);
    expect((await salonNow()).plan).toBe('free');
  });

  it('чужая сумма, неизвестный заказ и неуспешный статус тариф не включают', async () => {
    expect((await hook({ order_id: order.orderId, status: 'ok', amount: 1 })).status).toBe(400);
    expect((await hook({ order_id: 'or_nope', status: 'ok', amount: 150 })).status).toBe(404);
    const failed = await hook({ order_id: order.orderId, status: 'failed', amount: 150 });
    expect(failed.status).toBe(200);
    expect(failed.body.data.status).toBe('pending');
    expect((await salonNow()).plan).toBe('free');
  });

  it('верный вебхук включает Про на месяц; повтор срок не удваивает', async () => {
    expect((await hook({ order_id: order.orderId, status: 'ok', amount: 150 })).body.data.status).toBe('paid');
    const s = await salonNow();
    expect(s.plan).toBe('pro');
    const days = (Date.parse(s.planUntil) - Date.now()) / DAY;
    expect(days).toBeGreaterThan(27);
    expect(days).toBeLessThan(32);

    expect((await hook({ order_id: order.orderId, status: 'ok', amount: 150 })).status).toBe(200);
    expect((await salonNow()).planUntil).toBe(s.planUntil);

    // ограничения бесплатного тарифа сняты
    expect((await api('POST', '/api/staff', { name: 'Первый' }, owner.token)).status).toBe(201);
    expect((await api('POST', '/api/staff', { name: 'Второй' }, owner.token)).status).toBe(201);
    const list = (await api('GET', '/api/billing', undefined, owner.token)).body.data.orders;
    expect(list[0]).toMatchObject({ status: 'paid', months: 1, amount: 150, providerRef: 'alif-777' });
  });

  it('следующая оплата продлевает от конца оплаченного срока', async () => {
    const before = (await salonNow()).planUntil;
    const r = await checkout(3);
    expect(r.body.data.amount).toBe(450);
    await hook({ order_id: r.body.data.orderId, status: 'ok', amount: 450 });
    const after = (await salonNow()).planUntil;
    const added = (Date.parse(after) - Date.parse(before)) / DAY;
    expect(added).toBeGreaterThan(88);
    expect(added).toBeLessThan(93);
  });

  it('платёжный сервис недоступен — понятная ошибка, заказ остаётся неоплаченным', async () => {
    providerOk = false;
    const r = await checkout(1);
    providerOk = true;
    expect(r.status).toBe(502);
    expect(r.body.error).toContain('платёжный сервис');
  });
});

describe('срок тарифа', () => {
  it('оплаченный срок истёк — тариф снова бесплатный со всеми ограничениями', async () => {
    await db.run('UPDATE salons SET plan_until = ? WHERE id = ?', [new Date(Date.now() - DAY).toISOString(), owner.salon.id]);
    expect((await salonNow()).plan).toBe('free');
    expect((await api('POST', '/api/staff', { name: 'Третий' }, owner.token)).status).toBe(402);
    expect((await api('POST', '/api/mailings', { title: 'x', text: 'Текст рассылки', segment: { type: 'all' } }, owner.token)).status).toBe(402);
    // оплата после истечения считает срок от сегодня, а не от старой даты
    const r = await checkout(1);
    await hook({ order_id: r.body.data.orderId, status: 'ok', amount: 150 });
    const days = (Date.parse((await salonNow()).planUntil) - Date.now()) / DAY;
    expect(days).toBeGreaterThan(27);
    expect(days).toBeLessThan(32);
  });

  it('Про, выданный владельцем сервиса вручную, срока не имеет', async () => {
    const r = await api('POST', `/api/admin/salons/${owner.salon.id}/plan`, { plan: 'pro' }, 'admin-secret');
    expect(r.body.data).toMatchObject({ plan: 'pro', planUntil: '' });
    expect((await api('POST', `/api/admin/salons/${owner.salon.id}/plan`, { plan: 'free' }, 'admin-secret')).body.data.plan).toBe('free');
  });
});
