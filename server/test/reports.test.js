// @ts-check
/* S6: отчёт за период, тарифы, резервная копия, раздел владельца сервиса, политика данных. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

process.env.ADMIN_TOKEN = 'admin-secret';
import { boot, seedSalon, futureDay } from './helpers.js';
import { localToUtc, addDays } from '../src/tz.js';

const TZ = 'Asia/Dushanbe';
let api, close, base, t, staff, service, salon;
const monday = futureDay(1);
const at = (day, min) => localToUtc(day, min, TZ);

beforeAll(async () => {
  ({ api, close, base } = await boot('reports'));
  ({ token: t, staff, service, salon } = await seedSalon(api));
});
afterAll(async () => close());

describe('тарифы', () => {
  it('новый салон — бесплатный: второй работающий мастер даёт 402', async () => {
    expect(salon.plan).toBe('free');                   // при регистрации; seedSalon поднял до Про — вернём
    expect((await api('POST', `/api/admin/salons/${salon.id}/plan`, { plan: 'free' }, 'admin-secret')).status).toBe(200);
    const r = await api('POST', '/api/staff', { name: 'Второй' }, t);
    expect(r.status).toBe(402);
    expect(r.body.error).toContain('Про');
    // неактивного завести можно, но включить — нет
    const inactive = (await api('POST', '/api/staff', { name: 'Запасной', active: false }, t)).body.data;
    expect((await api('PATCH', `/api/staff/${inactive.id}`, { active: true }, t)).status).toBe(402);
    // рассылки на бесплатном недоступны
    expect((await api('POST', '/api/mailings', { title: 'x', text: 'Текст рассылки', segment: { type: 'all' } }, t)).status).toBe(402);
  });

  it('владелец сервиса видит салоны и переключает тариф по ADMIN_TOKEN', async () => {
    expect((await api('GET', '/api/admin/salons')).status).toBe(403);
    expect((await api('GET', '/api/admin/salons', undefined, 'wrong')).status).toBe(403);
    const list = await api('GET', '/api/admin/salons', undefined, 'admin-secret');
    expect(list.status).toBe(200);
    expect(list.body.data.some((s) => s.id === salon.id && s.staffCount === 1)).toBe(true);
    expect((await api('POST', `/api/admin/salons/${salon.id}/plan`, { plan: 'gold' }, 'admin-secret')).status).toBe(400);
    const r = await api('POST', `/api/admin/salons/${salon.id}/plan`, { plan: 'pro' }, 'admin-secret');
    expect(r.body.data.plan).toBe('pro');
    expect((await api('POST', '/api/staff', { name: 'Второй' }, t)).status).toBe(201);
    expect((await api('GET', '/api/salon', undefined, t)).body.data.plan).toBe('pro');
  });
});

describe('отчёт', () => {
  let client;
  beforeAll(async () => {
    // Мастер Анна: пн–сб 09–18 (540 мин/день). Неделя с понедельника: 6 рабочих дней = 3240 мин.
    const book = (day, min, extra = {}) => api('POST', '/api/appointments',
      { staffId: staff.id, serviceId: service.id, startsAt: at(day, min), clientName: 'Гульнора', clientPhone: '93 100 20 30', ...extra }, t);
    const a1 = (await book(monday, 600)).body.data;                       // пришёл
    const a2 = (await book(monday, 720)).body.data;                       // не пришёл
    const a3 = (await book(addDays(monday, 1), 600)).body.data;           // отменена
    await book(addDays(monday, 2), 600);                                  // записан (будущее)
    await book(addDays(monday, 3), 600, { clientName: 'Новая', clientPhone: '93 999 00 11' }); // пришла новая
    await api('PATCH', `/api/appointments/${a1.id}`, { status: 'done' }, t);
    await api('PATCH', `/api/appointments/${a2.id}`, { status: 'no_show' }, t);
    await api('PATCH', `/api/appointments/${a3.id}`, { status: 'cancelled' }, t);
    const a5 = (await api('GET', `/api/appointments?date=${addDays(monday, 3)}`, undefined, t)).body.data.appointments[0];
    await api('PATCH', `/api/appointments/${a5.id}`, { status: 'done' }, t);
    client = a1.clientId;
    // Гульнора была и раньше — визит за месяц до периода, чтобы считалась вернувшейся.
    const old = (await book(addDays(monday, -30), 600)).body.data;
    await api('PATCH', `/api/appointments/${old.id}`, { status: 'done' }, t);
    // выходной в субботу — доступные минуты уменьшаются на 540
    await api('POST', `/api/staff/${staff.id}/days-off`, { day: addDays(monday, 5) }, t);
  });

  it('загрузка, неявки, выручка и возвратность за неделю', async () => {
    const { status, body } = await api('GET', `/api/reports?from=${monday}&to=${addDays(monday, 6)}`, undefined, t);
    expect(status).toBe(200);
    const r = body.data;
    const anna = r.staff.find((s) => s.staffId === staff.id);
    expect(anna.appointments).toBe(5);
    expect(anna.done).toBe(2);
    expect(anna.noShow).toBe(1);
    expect(anna.cancelled).toBe(1);
    expect(anna.booked).toBe(1);
    expect(anna.availableMin).toBe(5 * 540);           // 6 рабочих дней минус выходной
    expect(anna.busyMin).toBe(3 * 60);                 // 2 пришли + 1 записан; неявка и отмена не в счёт
    expect(anna.load).toBe(Math.round((180 / 2700) * 100));
    expect(anna.noShowRate).toBe(33);                  // 1 из 3 (2 пришли + 1 нет)
    expect(anna.revenue).toBe(200);
    expect(r.totals.clients).toBe(2);
    expect(r.totals.returning).toBe(1);                // Гульнора
    expect(r.totals.newClients).toBe(1);               // Новая
    expect(r.totals.returnRate).toBe(50);
    expect(r.totals.bySource.app).toBe(5);
    expect(client).toBeTruthy();
  });

  it('без параметров — последние 30 дней; кривой период — 400; мастеру — 403', async () => {
    const r = await api('GET', '/api/reports', undefined, t);
    expect(r.status).toBe(200);
    expect(addDays(r.body.data.from, 29)).toBe(r.body.data.to);
    expect((await api('GET', `/api/reports?from=${monday}&to=${addDays(monday, -1)}`, undefined, t)).status).toBe(400);
    expect((await api('GET', `/api/reports?from=2020-01-01&to=2022-01-01`, undefined, t)).status).toBe(400);
    const u = (await api('POST', '/api/users', { name: 'М', phone: '+992900777002', password: 'master1', role: 'master' }, t)).body.data;
    const login = (await api('POST', '/api/auth/login', { phone: u.phone, password: 'master1' })).body.data;
    expect((await api('GET', '/api/reports', undefined, login.token)).status).toBe(403);
  });
});

describe('резервная копия и политика', () => {
  it('владелец выгружает всё содержимое салона; администратору — 403', async () => {
    const r = await api('GET', '/api/salon/export', undefined, t);
    expect(r.status).toBe(200);
    const d = r.body.data;
    expect(d.salon.id).toBe(salon.id);
    expect(d.staff.length).toBeGreaterThanOrEqual(2);
    expect(d.staff[0].schedule.length).toBe(6);
    expect(d.services).toHaveLength(1);
    expect(d.clients.length).toBeGreaterThanOrEqual(2);
    expect(d.appointments.length).toBeGreaterThanOrEqual(6);
    const admin = (await api('POST', '/api/users', { name: 'А', phone: '+992900777003', password: 'admin12', role: 'admin' }, t)).body.data;
    const login = (await api('POST', '/api/auth/login', { phone: admin.phone, password: 'admin12' })).body.data;
    expect((await api('GET', '/api/salon/export', undefined, login.token)).status).toBe(403);
  });

  it('без провайдера и цены оплата выключена, вебхук не принимает ничего', async () => {
    const b = (await api('GET', '/api/billing', undefined, t)).body.data;
    expect(b.enabled).toBe(false);
    expect(b.provider).toBe('');
    expect((await api('POST', '/api/billing/checkout', { months: 1 }, t)).status).toBe(404);
    expect((await api('POST', '/api/billing/dev/pay/or_x', {}, t)).status).toBe(404);
    const res = await fetch(base + '/api/webhooks/alif', { method: 'POST', headers: { 'content-type': 'application/json', signature: 'AAAA' }, body: '{"order_id":"x","status":"ok"}' });
    expect(res.status).toBe(403);
  });

  it('страница политики данных отдаётся без входа', async () => {
    const res = await fetch(base + '/policy.html');
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('Политика');
    expect(html).toContain('/stop');
  });
});
