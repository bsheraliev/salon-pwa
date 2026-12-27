// @ts-check
/* Проверка безопасности 2026-12-27 (список SECURITY-PRELAUNCH): найденное и исправленное. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const TOKEN = 'test-token';
process.env.BOT_TOKEN = TOKEN;                       // до импорта config
process.env.PUBLIC_URL = 'https://salon.example';
process.env.ADMIN_TOKEN = 'admin-test-token';
process.env.REGISTER_MAX_PER_HOUR = '6';
import { boot, seedSalon, nextPhone } from './helpers.js';
import { signInitData } from '../src/tma.js';
import { todayIn, addDays, weekdayOf } from '../src/tz.js';

let api, close, base, t, staff, service, salon, secret, repo, clientIp;
/** @type {{method:string, body:any}[]} */
const calls = [];
const sign = (user) => signInitData({ query_id: 'q1', user, auth_date: String(Math.floor(Date.now() / 1000)) }, TOKEN);
const VICTIM_PHONE = '+992935550011';
let victim;

/** Запрос от имени пользователя Telegram к приложению клиента. */
const mini = async (method, path, user, body = undefined) => {
  const res = await fetch(`${base}/api/client/${salon.slug}${path}`, {
    method, headers: { 'content-type': 'application/json', 'x-telegram-init-data': sign(user) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const hook = (update) => fetch(`${base}/api/telegram/webhook`, {
  method: 'POST', headers: { 'content-type': 'application/json', 'x-telegram-bot-api-secret-token': secret }, body: JSON.stringify(update),
});
const chat = (id) => ({ id, type: 'private' });
const say = (user, extra) => hook({ message: { message_id: 1, chat: chat(user.id), from: user, ...extra } });
const press = (user, data) => hook({ callback_query: { id: 'c1', from: user, message: { message_id: 5, chat: chat(user.id) }, data } });

function workday(from = 1) {
  let d = addDays(todayIn('Asia/Dushanbe'), from);
  while (weekdayOf(d) === 0) d = addDays(d, 1);
  return d;
}
const freeSlots = async (user, day) =>
  (await mini('GET', `/slots?date=${day}&serviceId=${service.id}&staffId=${staff.id}`, user)).body.data[0]?.slots || [];
const cards = async () => (await api('GET', `/api/clients?q=${encodeURIComponent(VICTIM_PHONE)}`, undefined, t)).body.data;

beforeAll(async () => {
  ({ api, close, base } = await boot('security'));
  repo = await import('../src/repo.js');
  ({ clientIp } = await import('../src/ratelimit.js'));
  secret = (await import('../src/config.js')).config.botWebhookSecret;
  const tgm = await import('../src/telegram.js');
  tgm.useFetch(async (url, init) => {
    calls.push({ method: String(url).split('/').pop() || '', body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ ok: true, result: { id: 1, username: 'SalonTestBot', message_id: 5 } }), { headers: { 'content-type': 'application/json' } });
  });
  await tgm.getMe();
  ({ token: t, staff, service } = await seedSalon(api));
  salon = (await api('GET', '/api/salon', undefined, t)).body.data;

  // Клиентка, которую салон записал сам: её имя и запись посторонний видеть не должен.
  victim = (await api('POST', '/api/clients', { name: 'Мадина Настоящая', phone: VICTIM_PHONE }, t)).body.data;
  const slot = (await freeSlots({ id: 1 }, workday()))[0];
  const a = await api('POST', '/api/appointments', { staffId: staff.id, serviceId: service.id, startsAt: slot.startsAt, clientId: victim.id }, t);
  expect(a.status).toBe(201);
});
afterAll(async () => close());

describe('чужой телефон не открывает чужую карточку', () => {
  it('приложение клиента: номер, введённый руками, не привязывает существующую карточку', async () => {
    const stranger = { id: 700100, first_name: 'Посторонний' };
    const slot = (await freeSlots(stranger, workday()))[0];
    const r = await mini('POST', '/appointments', stranger,
      { serviceId: service.id, staffId: staff.id, startsAt: slot.startsAt, name: 'Посторонний', phone: VICTIM_PHONE, consent: true });
    expect(r.status).toBe(201);

    const home = (await mini('GET', '', stranger)).body.data;
    expect(home.me.name).toBe('Посторонний');          // не «Мадина Настоящая»
    expect(home.appointments).toHaveLength(1);         // только своя запись
    const card = (await api('GET', `/api/clients/${victim.id}`, undefined, t)).body.data;
    expect(card.tgUserId || '').toBe('');
    expect(card.visits).toHaveLength(1);

    // Салон видит вторую карточку с тем же номером и пометкой, что номер не подтверждён.
    const list = await cards();
    expect(list).toHaveLength(2);
    expect(list.find((c) => c.id !== victim.id).note).toContain('не подтверждён');
  });

  /** Пройти сценарий бота до подтверждения; phoneMsg — чем клиент отвечает на вопрос о телефоне. */
  const viaBot = async (user, name, phoneMsg) => {
    const day = workday(2);
    const slot = (await freeSlots(user, day))[0];
    await say(user, { text: `/start ${salon.slug}` });
    await press(user, 'book');                         // одна услуга и один мастер — шаги пропускаются
    await press(user, `day:${day}`);
    await press(user, `slot:${staff.id}:${slot.min}`);
    await press(user, 'agree');
    await say(user, { text: name });
    await say(user, phoneMsg);
    await press(user, 'confirm');
    return repo.findClientByTg(salon.id, String(user.id));
  };

  it('бот: чужой номер текстом или чужой контакт — отдельная карточка', async () => {
    const a = await viaBot({ id: 700200 }, 'Текстом', { text: VICTIM_PHONE });
    expect(a.id).not.toBe(victim.id);
    const b = await viaBot({ id: 700201 }, 'Чужой контакт', { contact: { phone_number: VICTIM_PHONE, user_id: 999 } });
    expect(b.id).not.toBe(victim.id);
  });

  it('бот: свой контакт кнопкой подтверждает номер — открывается своя карточка', async () => {
    const me = { id: 700300 };
    const c = await viaBot(me, 'Мадина', { contact: { phone_number: VICTIM_PHONE, user_id: me.id } });
    expect(c.id).toBe(victim.id);
    expect(c.name).toBe('Мадина Настоящая');
  });
});

describe('один клиент не занимает весь журнал', () => {
  it('больше 10 будущих записей себе сделать нельзя', async () => {
    const user = { id: 700400, first_name: 'Жадный' };
    const codes = [];
    for (let d = 3; codes.length < 11; d++) {
      const day = workday(d);
      for (const s of (await freeSlots(user, day)).filter((_, i) => i % 4 === 0)) {
        if (codes.length === 11) break;
        codes.push((await mini('POST', '/appointments', user,
          { serviceId: service.id, staffId: staff.id, startsAt: s.startsAt, name: 'Жадный', phone: '935550099', consent: true })).status);
      }
    }
    expect(codes.slice(0, 10).every((c) => c === 201)).toBe(true);
    expect(codes[10]).toBe(429);
  });
});

describe('заголовки и границы', () => {
  it('страницы отдаются с защитными заголовками, встраивать можно только в Telegram', async () => {
    const h = (await fetch(`${base}/`)).headers;
    const csp = h.get('content-security-policy') || '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain('frame-ancestors');
    expect(csp.split(';').find((x) => x.includes('script-src'))).not.toContain('unsafe-inline');
    expect(h.get('x-content-type-options')).toBe('nosniff');
    expect(h.get('referrer-policy')).toBeTruthy();
    expect(h.get('strict-transport-security')).toBeNull();     // только на боевом сервере
  });

  it('чужим сайтам доступ к API не объявляется', async () => {
    const r = await fetch(`${base}/api/health`, { headers: { origin: 'https://evil.example' } });
    expect(r.headers.get('access-control-allow-origin')).toBeNull();
  });

  it('большой файл без входа отклоняется до чтения', async () => {
    const r = await fetch(`${base}/api/clients/x/files`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{битый' });
    expect(r.status).toBe(401);
  });

  it('адрес посетителя: подставленный X-Forwarded-For не обманывает предел', () => {
    const req = (headers) => /** @type {any} */ ({ headers, ip: '10.0.0.1' });
    expect(clientIp(req({ 'x-forwarded-for': '1.1.1.1' }), false)).toBe('10.0.0.1');
    expect(clientIp(req({ 'x-forwarded-for': '1.1.1.1', 'cf-connecting-ip': '203.0.113.7' }), true)).toBe('203.0.113.7');
    expect(clientIp(req({ 'cf-connecting-ip': '203.0.113.7' }), false)).toBe('10.0.0.1');
    const v6 = (ip) => clientIp(req({ 'cf-connecting-ip': ip }), true);
    expect(v6('2001:db8:1:2:aaaa::1')).toBe(v6('2001:db8:1:2:bbbb::9'));
  });
});

describe('роли и владелец сервиса', () => {
  it('роль проверяется, свою роль владелец сменить не может', async () => {
    const u = (await api('POST', '/api/users', { name: 'Админ', phone: nextPhone(), password: 'secret123', role: 'admin' }, t)).body.data;
    expect((await api('PATCH', `/api/users/${u.id}`, { role: 'бог' }, t)).status).toBe(400);
    expect((await api('PATCH', `/api/users/${u.id}`, { active: 'нет' }, t)).status).toBe(400);
    expect((await api('PATCH', `/api/users/${u.id}`, { role: 'master' }, t)).status).toBe(200);
    const me = (await api('GET', '/api/auth/me', undefined, t)).body.data.user;
    expect((await api('PATCH', `/api/users/${me.id}`, { role: 'master' }, t)).status).toBe(400);
  });

  it('токен владельца сервиса — только в заголовке, перебор останавливается', async () => {
    expect((await api('GET', '/api/admin/salons', undefined, 'admin-test-token')).status).toBe(200);
    expect((await api('GET', '/api/admin/salons?token=admin-test-token')).status).toBe(403);
    let last = 0;
    for (let i = 0; i < 12; i++) last = (await api('GET', '/api/admin/salons', undefined, `мимо-${i}`.replace(/[^\x20-\x7e]/g, 'x'))).status;
    expect(last).toBe(429);
  });
});

describe('поток регистраций', () => {
  it('с одного адреса — не больше заданного числа салонов в час', async () => {
    const codes = [];
    for (let i = 0; i < 7; i++) {
      codes.push((await api('POST', '/api/auth/register', { salonName: 'Спам', name: 'Бот', phone: nextPhone(), password: 'secret123' })).status);
    }
    expect(codes[0]).toBe(201);
    expect(codes[6]).toBe(429);
  });
});
