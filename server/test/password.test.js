// @ts-check
/* Смена и сброс пароля (#38): свой, сотруднику от владельца, забытый — по ссылке из бота. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

process.env.BOT_TOKEN = 'test-token';                // до импорта config
process.env.PUBLIC_URL = 'https://salon.example';
process.env.LOGIN_MAX_ATTEMPTS = '5';
import { boot, registerSalon, nextPhone } from './helpers.js';

let api, close, base, secret, auth, repo;
/** @type {{method:string, body:any}[]} */
const calls = [];

beforeAll(async () => {
  ({ api, close, base } = await boot('password'));
  auth = await import('../src/auth.js');
  repo = await import('../src/repo.js');
  secret = (await import('../src/config.js')).config.botWebhookSecret;
  const tgm = await import('../src/telegram.js');
  tgm.useFetch(async (url, init) => {
    const method = String(url).split('/').pop();
    calls.push({ method, body: JSON.parse(init.body) });
    const result = method === 'getMe' ? { id: 1, is_bot: true, username: 'SalonTestBot' } : { message_id: 1 };
    return new Response(JSON.stringify({ ok: true, result }), { headers: { 'content-type': 'application/json' } });
  });
  await tgm.getMe();
});
afterAll(async () => close());

const login = async (phone, password) => (await api('POST', '/api/auth/login', { phone, password })).status;
const me = async (token) => (await api('GET', '/api/auth/me', undefined, token)).status;
const session = async (phone, password) => (await api('POST', '/api/auth/login', { phone, password })).body.data.token;
const reset = (token, newPassword = 'novyj-parol') => api('POST', '/api/auth/reset', { token, newPassword });
const say = (id, extra, chat = { id, type: 'private' }) => fetch(`${base}/api/telegram/webhook`, {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret },
  body: JSON.stringify({ message: { message_id: 1, chat, from: { id }, ...extra } }),
});
/** Ссылка из последнего ответа бота, если она там есть. */
const linkToken = () => /#reset=(.+)$/.exec(calls.at(-1)?.body.reply_markup?.inline_keyboard?.[0][0].url || '')?.[1] || '';
const ask = async (id, phone, owner = id) => {
  calls.length = 0;
  await say(id, { text: '/password' });
  await say(id, { contact: { phone_number: phone, user_id: owner } });
  return linkToken();
};

describe('свой пароль', () => {
  it('меняется по старому; этот вход остаётся, остальные закрываются', async () => {
    const o = await registerSalon(api);
    const other = await session(o.phone, o.password);
    const r = await api('POST', '/api/auth/password', { oldPassword: o.password, newPassword: 'novyj-parol' }, o.token);
    expect(r.status).toBe(200);
    expect(await me(o.token)).toBe(200);
    expect(await me(other)).toBe(401);
    expect(await login(o.phone, o.password)).toBe(401);
    expect(await login(o.phone, 'novyj-parol')).toBe(200);
  });

  it('неверный старый — 400 (не 401), короткий новый — 400, без входа — 401, перебор — 429', async () => {
    const o = await registerSalon(api);
    const send = (oldPassword, newPassword, token = o.token) => api('POST', '/api/auth/password', { oldPassword, newPassword }, token);
    expect((await send(o.password, '123')).status).toBe(400);
    expect((await send(o.password, 'novyj-parol', '')).status).toBe(401);
    for (let i = 0; i < 5; i++) expect((await send('ne-tot', 'novyj-parol')).status).toBe(400);
    expect((await send(o.password, 'novyj-parol')).status).toBe(429);
    expect(await login(o.phone, o.password)).toBe(200);
  });
});

describe('пароль сотруднику', () => {
  let o, admin, adminToken;
  beforeAll(async () => {
    o = await registerSalon(api);
    const phone = nextPhone();
    admin = { phone, ...(await api('POST', '/api/users', { name: 'Админ', phone, password: 'secret123', role: 'admin' }, o.token)).body.data };
    adminToken = await session(phone, 'secret123');
  });

  it('чужой салон, администратор и сам владелец этим путём не могут', async () => {
    const stranger = await registerSalon(api);
    const p = { newPassword: 'novyj-parol' };
    expect((await api('POST', `/api/users/${admin.id}/password`, p, stranger.token)).status).toBe(404);
    expect((await api('POST', `/api/users/${admin.id}/password`, p, adminToken)).status).toBe(403);
    expect((await api('POST', `/api/users/${o.user.id}/password`, p, o.token)).status).toBe(400);
    expect(await login(admin.phone, 'secret123')).toBe(200);
  });

  it('владелец задаёт новый — прежние входы сотрудника закрыты, вход владельца остаётся', async () => {
    expect((await api('POST', `/api/users/${admin.id}/password`, { newPassword: 'novyj-parol' }, o.token)).status).toBe(200);
    expect(await me(adminToken)).toBe(401);
    expect(await me(o.token)).toBe(200);
    expect(await login(admin.phone, 'secret123')).toBe(401);
    expect(await login(admin.phone, 'novyj-parol')).toBe(200);
  });
});

describe('забытый пароль — ссылка из бота', () => {
  it('экран входа знает имя бота', async () => {
    expect((await api('GET', '/api/auth/recover')).body.data.bot).toBe('SalonTestBot');
  });

  it('свой номер → ссылка → новый пароль и сразу вход; второй раз ссылка не работает', async () => {
    const o = await registerSalon(api);
    const token = await ask(7001, o.phone);
    expect(token).toBeTruthy();
    const r = await reset(token);
    expect(r.status).toBe(200);
    expect(r.body.data.user.id).toBe(o.user.id);
    expect(await me(r.body.data.token)).toBe(200);
    expect(await me(o.token)).toBe(401);
    expect(await login(o.phone, 'novyj-parol')).toBe(200);
    expect((await reset(token, 'eshche-odin')).status).toBe(400);
  });

  it('два нажатия сразу — сработает одно', async () => {
    const o = await registerSalon(api);
    const token = await ask(7002, o.phone);
    const codes = (await Promise.all([reset(token, 'parol-odin'), reset(token, 'parol-dva')])).map((r) => r.status).sort();
    expect(codes).toEqual([200, 400]);
  });

  it('пересланный чужой контакт, номер текстом и группа ссылку не дают', async () => {
    const o = await registerSalon(api);
    expect(await ask(7003, o.phone, 999)).toBe('');
    calls.length = 0;
    await say(7003, { text: '/password' });
    await say(7003, { text: o.phone });
    expect(calls.some((c) => JSON.stringify(c.body).includes('#reset='))).toBe(false);
    calls.length = 0;
    const group = { id: -500, type: 'group' };
    await say(7003, { text: '/password' }, group);
    await say(7003, { contact: { phone_number: o.phone, user_id: 7003 } }, group);
    expect(calls.some((c) => JSON.stringify(c.body).includes('#reset='))).toBe(false);
  });

  it('незнакомый номер и отключённый сотрудник ссылку не получают', async () => {
    expect(await ask(7004, nextPhone())).toBe('');
    const o = await registerSalon(api);
    const phone = nextPhone();
    const u = (await api('POST', '/api/users', { name: 'Мастер', phone, password: 'secret123', role: 'master' }, o.token)).body.data;
    const token = await ask(7005, phone);
    expect(token).toBeTruthy();
    await api('PATCH', `/api/users/${u.id}`, { active: false }, o.token);
    expect(await ask(7005, phone)).toBe('');
    expect((await reset(token)).status).toBe(400);       // и выданная раньше не работает
  });

  it('срок и подпись проверяются', async () => {
    const o = await registerSalon(api);
    const found = await repo.findUserByPhone(o.phone);
    const old = auth.newResetToken(found, Date.now() - 31 * 60_000);
    expect((await reset(old)).status).toBe(400);
    const [id, , sign] = old.split('.');
    expect((await reset(`${id}.${Date.now() + 60_000}.${sign}`)).status).toBe(400);   // срок подправлен
    const mine = auth.newResetToken(found).split('.');
    const stranger = await registerSalon(api);
    expect((await reset([stranger.user.id, mine[1], mine[2]].join('.'))).status).toBe(400);
    expect(await login(o.phone, o.password)).toBe(200);
  });

  it('клиент, который записывается через бота, сброс не задевает', async () => {
    const o = await registerSalon(api);
    const salon = (await api('GET', '/api/salon', undefined, o.token)).body.data;
    await say(7006, { text: `/start ${salon.slug}` });
    await repo.setBotSession('7006', { salonId: salon.id, tgUserId: '7006', state: 'phone', data: {} });
    calls.length = 0;
    await say(7006, { contact: { phone_number: o.phone, user_id: 7006 } });
    expect(calls.some((c) => JSON.stringify(c.body).includes('#reset='))).toBe(false);
  });
});
