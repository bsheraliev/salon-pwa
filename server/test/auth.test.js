// @ts-check
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { boot, registerSalon, nextPhone, DB_KIND } from './helpers.js';

let api, close, base;
beforeAll(async () => ({ api, close, base } = await boot('auth')));
afterAll(async () => close());

describe('здоровье', () => {
  it('поднимается и отвечает, на какой базе работает', async () => {
    const { status, body } = await api('GET', '/api/health');
    expect(status).toBe(200);
    expect(body.data.db).toBe(DB_KIND);
    // полная проверка с обращением к базе — по запросу
    expect((await api('GET', '/api/health?deep=1')).body.data.db).toBe(DB_KIND);
  });

  it('битый JSON — 400 в формате API, а не падение', async () => {
    const res = await fetch(base + '/api/auth/login',
      { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
    expect(res.status).toBe(400);
    expect((await res.json()).ok).toBe(false);
  });

  it('неизвестный маршрут API — 404 в формате API (без входа — 401, карта маршрутов не светится)', async () => {
    expect((await api('GET', '/api/nothing')).status).toBe(401);
    const { token } = await registerSalon(api);
    const { status, body } = await api('GET', '/api/nothing', undefined, token);
    expect(status).toBe(404);
    expect(body.ok).toBe(false);
  });
});

describe('регистрация и вход', () => {
  let reg;

  it('регистрирует салон и владельца, сразу выдаёт токен', async () => {
    reg = await registerSalon(api, { salonName: 'Салон «Ситора»', name: 'Малика' });
    expect(reg.token).toBeTruthy();
    expect(reg.user.role).toBe('owner');
    expect(reg.salon.name).toBe('Салон «Ситора»');
    expect(reg.salon.tz).toBe('Asia/Dushanbe');
  });

  it('второй раз тот же телефон — 409', async () => {
    const { status } = await api('POST', '/api/auth/register',
      { salonName: 'Другой', name: 'Кто-то', phone: reg.phone, password: 'secret123' });
    expect(status).toBe(409);
  });

  it('короткий пароль — 400 с понятным текстом', async () => {
    const { status, body } = await api('POST', '/api/auth/register',
      { salonName: 'Х', name: 'Y', phone: nextPhone(), password: '123' });
    expect(status).toBe(400);
    expect(body.error).toContain('password');
  });

  it('вход по телефону и паролю', async () => {
    const { status, body } = await api('POST', '/api/auth/login', { phone: reg.phone, password: reg.password });
    expect(status).toBe(200);
    expect(body.data.token).toBeTruthy();
    expect(body.data.user.id).toBe(reg.user.id);
  });

  it('телефон в другом написании — тот же пользователь', async () => {
    const local = reg.phone.replace('+992', '');          // 90xxxxxxx
    const spaced = `${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5)}`;
    const { status } = await api('POST', '/api/auth/login', { phone: spaced, password: reg.password });
    expect(status).toBe(200);
  });

  it('неверный пароль — 401', async () => {
    const { status } = await api('POST', '/api/auth/login', { phone: reg.phone, password: 'wrong-pass' });
    expect(status).toBe(401);
  });

  it('без токена защищённый маршрут — 401', async () => {
    expect((await api('GET', '/api/auth/me')).status).toBe(401);
    expect((await api('GET', '/api/staff')).status).toBe(401);
  });

  it('«кто я» по токену', async () => {
    const { status, body } = await api('GET', '/api/auth/me', undefined, reg.token);
    expect(status).toBe(200);
    expect(body.data.user.name).toBe('Малика');
    expect(body.data.salon.id).toBe(reg.salon.id);
  });

  it('пять неверных паролей подряд — блокировка, даже верный пароль даёт 429', async () => {
    const victim = await registerSalon(api);
    for (let i = 0; i < 5; i++) {
      expect((await api('POST', '/api/auth/login', { phone: victim.phone, password: 'wrong-' + i })).status).toBe(401);
    }
    const blocked = await api('POST', '/api/auth/login', { phone: victim.phone, password: victim.password });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error).toContain('подождите');
    // другой телефон с той же машины входит как обычно
    expect((await api('POST', '/api/auth/login', { phone: reg.phone, password: reg.password })).status).toBe(200);
  });

  it('выход отзывает токен', async () => {
    const login = (await api('POST', '/api/auth/login', { phone: reg.phone, password: reg.password })).body.data;
    expect((await api('POST', '/api/auth/logout', {}, login.token)).status).toBe(200);
    expect((await api('GET', '/api/auth/me', undefined, login.token)).status).toBe(401);
  });
});

describe('роли', () => {
  let owner, master, staff;

  beforeAll(async () => {
    owner = await registerSalon(api);
    staff = (await api('POST', '/api/staff', { name: 'Зарина' }, owner.token)).body.data;
  });

  it('владелец заводит вход для мастера с привязкой к карточке', async () => {
    const phone = nextPhone();
    const { status, body } = await api('POST', '/api/users',
      { name: 'Зарина', phone, password: 'master12', role: 'master', staffId: staff.id }, owner.token);
    expect(status).toBe(201);
    expect(body.data.staffId).toBe(staff.id);
    master = (await api('POST', '/api/auth/login', { phone, password: 'master12' })).body.data;
    expect(master.user.role).toBe('master');
  });

  it('мастер видит журнал и справочники, но не меняет их', async () => {
    expect((await api('GET', '/api/staff', undefined, master.token)).status).toBe(200);
    expect((await api('GET', '/api/services', undefined, master.token)).status).toBe(200);
    expect((await api('POST', '/api/staff', { name: 'Х' }, master.token)).status).toBe(403);
    expect((await api('POST', '/api/services', { name: 'Х', durationMin: 30 }, master.token)).status).toBe(403);
    expect((await api('PATCH', '/api/salon', { name: 'Х' }, master.token)).status).toBe(403);
    expect((await api('GET', '/api/users', undefined, master.token)).status).toBe(403);
  });

  it('только владелец заводит пользователей', async () => {
    const admin = (await api('POST', '/api/users',
      { name: 'Админ', phone: nextPhone(), password: 'admin123', role: 'admin' }, owner.token)).body.data;
    const login = (await api('POST', '/api/auth/login', { phone: admin.phone, password: 'admin123' })).body.data;
    expect((await api('POST', '/api/users',
      { name: 'Ещё', phone: nextPhone(), password: 'xxxxxx', role: 'admin' }, login.token)).status).toBe(403);
    // а справочники администратору можно
    expect((await api('POST', '/api/services', { name: 'Укладка', durationMin: 40 }, login.token)).status).toBe(201);
  });

  it('отключённый пользователь не входит', async () => {
    const u = (await api('POST', '/api/users',
      { name: 'Уволен', phone: nextPhone(), password: 'byebye1', role: 'master' }, owner.token)).body.data;
    expect((await api('PATCH', `/api/users/${u.id}`, { active: false }, owner.token)).status).toBe(200);
    expect((await api('POST', '/api/auth/login', { phone: u.phone, password: 'byebye1' })).status).toBe(401);
  });
});

describe('изоляция салонов', () => {
  it('другой салон не видит чужих мастеров и услуг', async () => {
    const a = await registerSalon(api, { salonName: 'A' });
    const b = await registerSalon(api, { salonName: 'B' });
    const staffA = (await api('POST', '/api/staff', { name: 'Мастер A' }, a.token)).body.data;
    const svcA = (await api('POST', '/api/services', { name: 'Услуга A', durationMin: 30 }, a.token)).body.data;

    expect((await api('GET', `/api/staff/${staffA.id}`, undefined, b.token)).status).toBe(404);
    expect((await api('PATCH', `/api/services/${svcA.id}`, { price: 1 }, b.token)).status).toBe(404);
    expect((await api('GET', '/api/staff', undefined, b.token)).body.data).toEqual([]);
    expect((await api('GET', '/api/slots?date=2027-01-11&serviceId=' + svcA.id, undefined, b.token)).status).toBe(404);
  });
});
