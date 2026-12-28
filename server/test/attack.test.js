// @ts-check
/* Атака на своё приложение: каждый адрес API пробуем без входа, чужим салоном, младшей ролью и
   мусором. Список адресов берётся из самого приложения: новый адрес без строки в ROUTES роняет тест. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

process.env.BOT_TOKEN = 'test-token';                // до импорта config
process.env.PUBLIC_URL = 'https://salon.example';
process.env.ADMIN_TOKEN = 'admin-test-token';
import { boot, seedSalon, nextPhone, futureDay } from './helpers.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const DAY = futureDay(3);
const at = (h) => `${DAY}T${String(h).padStart(2, '0')}:00:00.000Z`;

/* who — кому можно: all — любой вошедший, admin — владелец и администратор, owner — владелец;
   open — вход не нужен, own — своя проверка (подпись или токен сервиса).
   body — годное тело: на нём же строится мусор. */
const ROUTES = {
  'GET /api/health': { who: 'open' },
  'POST /api/auth/register': { who: 'open', body: () => ({ salonName: 'Ещё салон', name: 'Имя', phone: nextPhone(), password: 'secret123', lang: 'ru', kind: 'salon' }) },
  'POST /api/auth/login': { who: 'open', body: () => ({ phone: nextPhone(), password: 'wrong-pass' }) },
  'GET /api/auth/recover': { who: 'open' },
  'POST /api/auth/reset': { who: 'open', body: () => ({ token: 'us_1.99999999999999.aaaa', newPassword: 'secret123' }) },
  'GET /api/auth/me': { who: 'all' },
  'POST /api/auth/password': { who: 'all', body: () => ({ oldPassword: 'wrong-pass', newPassword: 'secret123' }) },
  'POST /api/auth/logout': { who: 'all' },
  'POST /api/telegram/webhook': { who: 'own', body: () => ({ update_id: 1 }) },
  'POST /api/webhooks/alif': { who: 'own', body: () => ({ orderId: 'x' }) },
  'GET /api/admin/salons': { who: 'own' },
  'POST /api/admin/salons/:id/plan': { who: 'own', body: () => ({ plan: 'pro' }) },
  'GET /api/client/:slug': { who: 'own' },
  'GET /api/client/:slug/slots': { who: 'own' },
  'POST /api/client/:slug/appointments': { who: 'own', body: () => ({}) },
  'POST /api/client/:slug/appointments/:id/cancel': { who: 'own', body: () => ({}) },
  'GET /api/salon': { who: 'all' },
  'GET /api/salon/qr': { who: 'all' },
  'PATCH /api/salon': { who: 'admin', body: () => ({ name: 'Салон', phone: '+992900000001', address: 'ул. Мира', tz: 'Asia/Dushanbe', lang: 'ru', kind: 'salon', slotStepMin: 15, slug: 'attack-slug', reminders: true, bonusEvery: 0 }) },
  'GET /api/users': { who: 'admin' },
  'POST /api/users': { who: 'owner', body: (x) => ({ name: 'Сотрудник', phone: nextPhone(), password: 'secret123', role: 'master', staffId: x.staff }) },
  'POST /api/users/:id/password': { who: 'owner', id: 'user', body: () => ({ newPassword: 'hacked-123' }) },
  'PATCH /api/users/:id': { who: 'owner', id: 'user', body: () => ({ name: 'Взломан', role: 'admin', active: true }) },
  'GET /api/rooms': { who: 'all' },
  'POST /api/rooms': { who: 'admin', body: () => ({ name: 'Кабинет', active: true, sort: 1 }) },
  'PATCH /api/rooms/:id': { who: 'admin', id: 'room', body: () => ({ name: 'Взломан', active: true, sort: 2 }) },
  'GET /api/staff': { who: 'all' },
  'POST /api/staff': { who: 'admin', body: (x) => ({ name: 'Мастер', phone: '', color: '#fff', active: true, sort: 1, roomId: x.room }) },
  'GET /api/staff/:id': { who: 'all', id: 'staff' },
  'PATCH /api/staff/:id': { who: 'admin', id: 'staff', body: (x) => ({ name: 'Взломан', phone: '1', color: '#000', active: true, sort: 1, roomId: x.room }) },
  'PUT /api/staff/:id/schedule': { who: 'admin', id: 'staff', body: () => ({ days: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMin: 0, endMin: 1440 })) }) },
  'GET /api/staff/:id/days-off': { who: 'all', id: 'staff' },
  'POST /api/staff/:id/days-off': { who: 'admin', id: 'staff', body: () => ({ day: '2099-01-01', reason: 'взлом' }) },
  'DELETE /api/staff/:id/days-off/:day': { who: 'admin', id: 'staff' },
  'GET /api/services': { who: 'all' },
  'POST /api/services': { who: 'admin', body: () => ({ name: 'Услуга', durationMin: 30, price: 10, active: true, sort: 1, recallMonths: 0 }) },
  'PATCH /api/services/:id': { who: 'admin', id: 'service', body: () => ({ name: 'Взломана', durationMin: 30, price: 1, active: true, sort: 1, recallMonths: 0 }) },
  'GET /api/slots': { who: 'all', query: (x) => ({ date: DAY, serviceId: x.service, staffId: x.staff }) },
  'GET /api/appointments': { who: 'all', query: (x) => ({ date: DAY, staffId: x.staff }) },
  'GET /api/journal/week': { who: 'all', query: (x) => ({ start: DAY, staffId: x.staff }) },
  'GET /api/appointments/:id': { who: 'all', id: 'appt' },
  'POST /api/appointments': { who: 'all', body: (x) => ({ staffId: x.staff, serviceId: x.service, startsAt: at(9), clientId: x.client, note: 'н', roomId: x.room }) },
  'PATCH /api/appointments/:id': { who: 'all', id: 'appt', body: (x) => ({ status: 'booked', note: 'взлом', startsAt: at(11), staffId: x.staff, serviceId: x.service, roomId: x.room }) },
  'GET /api/clients': { who: 'all', query: () => ({ q: 'Секретная' }) },
  'POST /api/clients': { who: 'all', body: () => ({ name: 'Клиент', phone: nextPhone(), note: '' }) },
  'GET /api/clients/:id': { who: 'all', id: 'client' },
  'PATCH /api/clients/:id': { who: 'all', id: 'client', body: () => ({ name: 'Взломан', phone: '+992900000002', note: 'взлом', birthday: '1990-01-01', marketingOk: true, consent: true }) },
  'GET /api/clients/:id/files': { who: 'all', id: 'client' },
  'POST /api/clients/:id/files': { who: 'all', id: 'client', body: () => ({ kind: 'before', mime: 'image/png', data: PNG, note: 'взлом', consent: true }) },
  'GET /api/files/:id': { who: 'all', id: 'file' },
  'DELETE /api/files/:id': { who: 'admin', id: 'file' },
  'GET /api/mailings': { who: 'admin' },
  'POST /api/mailings/preview': { who: 'admin', body: (x) => ({ segment: { type: 'service', serviceId: x.service } }) },
  'POST /api/mailings': { who: 'admin', body: (x) => ({ title: 'Рассылка', text: 'Текст рассылки', segment: { type: 'service', serviceId: x.service }, scheduledAt: at(5) }) },
  'GET /api/mailings/:id': { who: 'admin', id: 'mailing' },
  'POST /api/mailings/:id/cancel': { who: 'admin', id: 'mailing' },
  'GET /api/reports': { who: 'admin', query: () => ({ from: DAY, to: DAY }) },
  'GET /api/salon/export': { who: 'owner' },
  'GET /api/billing': { who: 'admin' },
  'POST /api/billing/checkout': { who: 'owner', body: () => ({ months: 1 }) },
  'POST /api/billing/dev/pay/:id': { who: 'owner', id: 'order', body: () => ({}) },
  'DELETE /api/clients/:id': { who: 'admin', id: 'client' },   // последним: стирает клиента
};
const LIST = Object.entries(ROUTES).map(([key, r]) => ({ key, method: key.split(' ')[0], path: key.split(' ')[1], ...r }));

let api, close, repo, A, B;

/** Все адреса, которые на самом деле обслуживает приложение (Express 4 хранит их в стопке слоёв). */
function realRoutes(app) {
  const out = [];
  const walk = (stack, prefix) => {
    for (const l of stack) {
      if (l.route) for (const m of Object.keys(l.route.methods)) out.push(`${m.toUpperCase()} ${prefix}${l.route.path}`);
      else if (l.handle?.stack) {
        const m = /^\/\^((?:\\\/[\w-]+)*)/.exec(String(l.regexp));
        walk(l.handle.stack, prefix + (m ? m[1].replace(/\\\//g, '/') : ''));
      }
    }
  };
  walk(app._router.stack, '');
  return [...new Set(out)];
}

/** Салон со всем, что можно украсть или испортить. */
async function fullSalon(mark) {
  const s = await seedSalon(api);
  const t = s.token;
  const post = async (p, b) => { const r = await api('POST', p, b, t); if (r.status >= 300) throw new Error(`${p}: ${r.status} ${JSON.stringify(r.body)}`); return r.body.data; };
  const room = await post('/api/rooms', { name: `${mark} кабинет` });
  const client = await post('/api/clients', { name: `${mark} клиентка`, phone: nextPhone(), note: `${mark} диагноз` });
  const appt = await post('/api/appointments', { staffId: s.staff.id, serviceId: s.service.id, startsAt: at(7), clientId: client.id, note: `${mark} визит` });
  const file = await post(`/api/clients/${client.id}/files`, { kind: 'before', mime: 'image/png', data: PNG, note: `${mark} снимок`, consent: true });
  await api('PATCH', `/api/clients/${client.id}`, { marketingOk: true, consent: true }, t);
  await repo.linkClientTg(client.id, `tg-${mark}`, `tg-${mark}`);
  const mailing = await post('/api/mailings', { title: `${mark} рассылка`, text: 'Текст рассылки', segment: { type: 'all' }, scheduledAt: at(6) });
  const mPhone = nextPhone();
  const user = await post('/api/users', { name: `${mark} сотрудник`, phone: mPhone, password: 'secret123', role: 'master' });
  const aPhone = nextPhone();
  await post('/api/users', { name: `${mark} админ`, phone: aPhone, password: 'secret123', role: 'admin' });
  await api('POST', `/api/staff/${s.staff.id}/days-off`, { day: '2098-01-01', reason: 'x' }, t);
  const order = await repo.createOrder(s.salon.id, { months: 1, amount: 100, provider: 'dev' });
  const login = async (phone) => (await api('POST', '/api/auth/login', { phone, password: 'secret123' })).body.data.token;
  return { mark, token: t, master: await login(mPhone), admin: await login(aPhone), salonId: s.salon.id, slug: s.salon.slug,
    ids: { staff: s.staff.id, service: s.service.id, room: room.id, client: client.id, appt: appt.id, file: file.id, mailing: mailing.id, user: user.id, order: order.id } };
}
const url = (r, ids, slug = 'x') => r.path.replace(':slug', slug).replace(':day', '2098-01-01').replace(':id', r.id ? ids[r.id] : 'nope')
  + (r.query ? `?${new URLSearchParams(r.query(ids))}` : '');
const body = (r, ids) => (r.method === 'GET' || r.method === 'DELETE' ? undefined : r.body?.(ids) ?? {});
const snapshot = async (s) => {
  const e = { ...(await repo.exportSalon(s.salonId)), exportedAt: '' };
  return JSON.stringify([e, await repo.listUsers(s.salonId), await repo.listMailings(s.salonId), await repo.listItems(s.ids.mailing),
    await repo.listClientFiles(s.salonId, s.ids.client), await repo.listOrders(s.salonId), await repo.listDaysOff(s.ids.staff, '2000-01-01', '2100-01-01')]);
};

beforeAll(async () => {
  ({ api, close } = await boot('attack'));
  repo = await import('../src/repo.js');
  const tg = await import('../src/telegram.js');
  tg.useFetch(async () => new Response(JSON.stringify({ ok: true, result: { id: 1, username: 'SalonTestBot' } }), { headers: { 'content-type': 'application/json' } }));
  A = await fullSalon('Секретная');
  B = await fullSalon('Соседняя');
});
afterAll(async () => close());

describe('атака на каждый адрес API', () => {
  it('список адресов полный: новый адрес нужно внести в ROUTES и решить, кому он открыт', async () => {
    const { createApp } = await import('../src/server.js');
    const real = realRoutes(createApp()).sort();
    expect(real.length).toBeGreaterThan(50);
    expect(real).toEqual(Object.keys(ROUTES).sort());
  });

  it('без входа и с выдуманным токеном закрыто всё, кроме открытых адресов', async () => {
    const bad = [];
    for (const r of LIST.filter((x) => x.who !== 'open')) {
      for (const token of ['', 'made-up-token']) {
        const res = await api(r.method, url(r, A.ids, A.slug), body(r, A.ids), token);
        if (![401, 403, 429].includes(res.status)) bad.push(`${r.key} → ${res.status}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('младшая роль не проходит туда, куда нельзя', async () => {
    const bad = [];
    for (const r of LIST) {
      const tokens = r.who === 'owner' ? [A.master, A.admin] : r.who === 'admin' ? [A.master] : [];
      for (const token of tokens) {
        const res = await api(r.method, url(r, A.ids), body(r, A.ids), token);
        if (res.status !== 403) bad.push(`${r.key} → ${res.status}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('владелец соседнего салона с настоящими чужими номерами ничего не видит и не меняет', async () => {
    const before = await snapshot(A);
    const bad = [];
    for (const r of LIST.filter((x) => ['all', 'admin', 'owner'].includes(x.who) && !x.key.includes('/auth/'))) {
      const res = await api(r.method, url(r, A.ids), body(r, A.ids), B.token);
      if (r.id && res.status !== 404) bad.push(`${r.key} → ${res.status}`);
      if (JSON.stringify(res.body).includes('Секретная')) bad.push(`${r.key} → в ответе чужие данные`);
    }
    // Свои записи с чужими номерами внутри: мастер, услуга, клиент, кабинет по одному.
    const own = { staffId: B.ids.staff, serviceId: B.ids.service, clientId: B.ids.client, roomId: B.ids.room, startsAt: at(8) };
    for (const f of ['staffId', 'serviceId', 'clientId', 'roomId']) {
      const foreign = A.ids[f.replace('Id', '')];
      const c = await api('POST', '/api/appointments', { ...own, [f]: foreign }, B.token);
      if (c.status !== 404) bad.push(`POST /api/appointments с чужим ${f} → ${c.status}`);
      if (f !== 'clientId') {
        const p = await api('PATCH', `/api/appointments/${B.ids.appt}`, { [f]: foreign }, B.token);
        if (p.status !== 404) bad.push(`PATCH /api/appointments с чужим ${f} → ${p.status}`);
      }
    }
    expect(bad).toEqual([]);
    expect(await snapshot(A)).toBe(before);
  });

  it('мусор в любом поле не роняет сервер', async () => {
    const JUNK = [null, '', ' ', '\u0000', '\ud800', '%', "' OR 1=1 --", 'x'.repeat(5000), -1, 1.5, 1e300, true, [null], { a: 1 },
      '+275760-09-13T00:00:00.000Z', '9999-12-31'];
    const bad = new Set();
    const show = (v) => (JSON.stringify(v) ?? '').slice(0, 40);
    // Адреса — одновременно, значения внутри адреса — по очереди: так быстрее, проверок столько же.
    const targets = LIST.filter((x) => x.who !== 'own' && x.path !== '/api/auth/logout' && x.method !== 'DELETE');
    await Promise.all(targets.map(async (r) => {
      const good = body(r, B.ids);
      for (const field of Object.keys(good || {})) {
        for (const v of JUNK) {
          const res = await api(r.method, url(r, B.ids), { ...body(r, B.ids), [field]: v }, B.token);
          if (res.status >= 500) bad.add(`${r.key} ${field}=${show(v)} → ${res.status}`);
        }
      }
      for (const v of [null, [], 'x', 1]) if (good) {
        const res = await api(r.method, url(r, B.ids), v, B.token);
        if (res.status >= 500) bad.add(`${r.key} тело=${show(v)} → ${res.status}`);
      }
      for (const field of Object.keys(r.query?.(B.ids) || {})) {
        for (const v of ['', '\u0000', '0000-01-01', '9999-12-31', '2026-02-30', 'x'.repeat(3000), '%']) {
          const u = new URLSearchParams({ ...r.query(B.ids), [field]: v });
          const res = await api(r.method, `${r.path}?${u}`, undefined, B.token);
          if (res.status >= 500) bad.add(`${r.key} ?${field}=${show(v)} → ${res.status}`);
        }
      }
      if (r.id) for (const v of ['%00', '%', '..%2f..', 'x'.repeat(3000)]) {
        const res = await api(r.method, r.path.replace(':id', v).replace(':day', v), good, B.token);
        if (res.status >= 500) bad.add(`${r.key} номер=${v.slice(0, 20)} → ${res.status}`);
      }
    }));
    expect([...bad]).toEqual([]);
  }, 60_000);
});

describe('правка полей', () => {
  it('пустой часовой пояс и пустое имя салона не сохраняются: журнал продолжает работать', async () => {
    for (const patch of [{ tz: '' }, { tz: null }, { name: '' }]) expect((await api('PATCH', '/api/salon', patch, B.token)).status).toBe(400);
    expect((await api('PATCH', '/api/salon', { address: '', phone: '' }, B.token)).status).toBe(200);   // очистить можно
    expect((await api('GET', '/api/appointments', undefined, B.token)).status).toBe(200);
  });
  it('цена с копейками — понятный отказ, а не ошибка сервера', async () => {
    const r = await api('POST', '/api/services', { name: 'Укладка', durationMin: 30, price: 99.5 }, B.token);
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('целое число');
  });
});
