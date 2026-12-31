// @ts-check
/* Доступ к данным. Каждая функция принимает salonId — записи одного салона не видны другому.
   SQL общий для SQLite и PostgreSQL (см. schema.js). Наружу — объекты в camelCase. */

import * as db from './db.js';
import { config } from './config.js';
import { makeId } from '../../contracts/index.js';
import { slugify } from './slug.js';

const now = () => new Date().toISOString();

/** Накладывает patch на текущий объект, пропуская undefined. */
function merge(cur, patch) {
  const next = { ...cur };
  for (const [k, v] of Object.entries(patch || {})) if (v !== undefined) next[k] = v;
  return next;
}

/** Ошибка «время занято» — маршрут превращает её в 409. */
export class ConflictError extends Error {
  constructor(message = 'это время у мастера уже занято') { super(message); this.status = 409; }
}

// ───────────────────────── Салоны

/** Действующий тариф: оплаченный «Про» с истёкшим сроком — снова free. Без срока — выдан вручную. */
const planNow = (r) => (r.plan === 'pro' && r.plan_until && r.plan_until < new Date().toISOString() ? 'free' : (r.plan || 'free'));

const toSalon = (r) => r && ({
  id: r.id, name: r.name, tz: r.tz, phone: r.phone, address: r.address, lang: r.lang, kind: r.kind === 'clinic' ? 'clinic' : 'salon',
  slotStepMin: Number(r.slot_step_min), slug: r.slug || '', reminders: r.reminders === undefined || !!Number(r.reminders),
  plan: planNow(r), planUntil: r.plan_until || '', bonusEvery: Number(r.bonus_every || 0), createdAt: r.created_at,
});

/** Тариф меняет только владелец сервиса (routes/admin.js). */
export const setSalonPlan = (id, plan) => db.run(`UPDATE salons SET plan = ?, plan_until = '' WHERE id = ?`, [plan, id]);

/** Все салоны с числом мастеров и записей — для владельца сервиса. */
export async function listSalonsAdmin() {
  return (await db.all(`
    SELECT s.*, (SELECT COUNT(*) FROM staff st WHERE st.salon_id = s.id AND st.active = 1) AS staff_n,
           (SELECT COUNT(*) FROM appointments a WHERE a.salon_id = s.id) AS appts_n,
           (SELECT MAX(a.created_at) FROM appointments a WHERE a.salon_id = s.id) AS last_appt
    FROM salons s ORDER BY s.created_at DESC`))
    .map((r) => ({ ...toSalon(r), staffCount: Number(r.staff_n), appointmentsCount: Number(r.appts_n), lastAppointmentAt: r.last_appt || '' }));
}

export const countActiveStaff = async (salonId) =>
  Number((await db.get('SELECT COUNT(*) AS n FROM staff WHERE salon_id = ? AND active = 1', [salonId]))?.n || 0);

/** Свободное имя для ссылки: из названия, при занятости — с номером. */
async function uniqueSlug(name, t = db, excludeId = null) {
  const base = slugify(name);
  for (let i = 0; i < 50; i++) {
    const cand = i ? `${base}-${i + 1}` : base;
    const r = await t.get('SELECT id FROM salons WHERE slug = ?', [cand]);
    if (!r || r.id === excludeId) return cand;
  }
  return `${base}-${makeId('').slice(1, 7)}`;
}

export async function createSalon({ name, lang = 'ru', kind = 'salon', tz = 'Asia/Dushanbe' }, t = db) {
  const s = { id: makeId('sl'), name, tz, phone: '', address: '', lang, kind, slotStepMin: 15,
    slug: await uniqueSlug(name, t), reminders: true, createdAt: now() };
  await t.run(`INSERT INTO salons (id, name, tz, phone, address, lang, kind, slot_step_min, slug, reminders, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    [s.id, s.name, s.tz, s.phone, s.address, s.lang, s.kind, s.slotStepMin, s.slug, s.createdAt]);
  return s;
}

export const getSalon = async (id) => toSalon(await db.get('SELECT * FROM salons WHERE id = ?', [id]));
export const getSalonBySlug = async (slug) => toSalon(await db.get('SELECT * FROM salons WHERE slug = ?', [slug]));

/** Салонам, заведённым до появления ссылок, выдаём имя при старте сервера. */
export async function ensureSlugs() {
  const rows = await db.all(`SELECT id, name FROM salons WHERE slug IS NULL OR slug = ''`);
  for (const r of rows) await db.run('UPDATE salons SET slug = ? WHERE id = ?', [await uniqueSlug(r.name), r.id]);
  return rows.length;
}

export async function updateSalon(id, patch) {
  const cur = await getSalon(id);
  if (!cur) return null;
  const n = merge(cur, patch);
  await db.run(`UPDATE salons SET name = ?, tz = ?, phone = ?, address = ?, lang = ?, kind = ?, slot_step_min = ?,
                slug = ?, reminders = ?, bonus_every = ? WHERE id = ?`,
    [n.name, n.tz, n.phone, n.address, n.lang, n.kind, n.slotStepMin, n.slug, n.reminders ? 1 : 0, n.bonusEvery || 0, id]);
  return n;
}

// ───────────────────────── Пользователи и сеансы

const toUser = (r) => r && ({
  id: r.id, salonId: r.salon_id, name: r.name, phone: r.phone, role: r.role,
  staffId: r.staff_id || null, active: !!Number(r.active), createdAt: r.created_at,
});

export async function createUser({ salonId, name, phone, passwordHash, role, staffId = null }, t = db) {
  const u = { id: makeId('us'), salonId, name, phone, role, staffId, active: true, createdAt: now() };
  await t.run(`INSERT INTO users (id, salon_id, name, phone, password_hash, role, staff_id, active, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`,
    [u.id, salonId, name, phone, passwordHash, role, staffId, u.createdAt]);
  return u;
}

/** Для входа: пользователь + хэш пароля. Телефон уникален во всей базе. */
export async function findUserByPhone(phone) {
  const r = await db.get('SELECT * FROM users WHERE phone = ?', [phone]);
  return r ? { user: toUser(r), passwordHash: r.password_hash } : null;
}

export const getUser = async (salonId, id) =>
  toUser(await db.get('SELECT * FROM users WHERE id = ? AND salon_id = ?', [id, salonId]));

export const listUsers = async (salonId) =>
  (await db.all('SELECT * FROM users WHERE salon_id = ? ORDER BY created_at', [salonId])).map(toUser);

export async function updateUser(salonId, id, patch) {
  const cur = await getUser(salonId, id);
  if (!cur) return null;
  const n = merge(cur, patch);
  await db.run('UPDATE users SET name = ?, role = ?, staff_id = ?, active = ? WHERE id = ?',
    [n.name, n.role, n.staffId, n.active ? 1 : 0, id]);
  return n;
}

/** Для ссылки сброса: пользователь по id вместе с хэшем пароля. */
export async function findUserById(id) {
  const r = await db.get('SELECT * FROM users WHERE id = ?', [id]);
  return r ? { user: toUser(r), passwordHash: r.password_hash } : null;
}

/**
 * Новый пароль и закрытие сеансов — одной транзакцией. oldHash — пароль, который проверяли: если его
 * успели сменить, вернётся false (так ссылка сброса срабатывает один раз даже при двух нажатиях сразу).
 */
export const setPassword = (userId, passwordHash, { oldHash = '', keepTokenHash = '' } = {}) => db.tx(async (t) => {
  const r = oldHash
    ? await t.run('UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?', [passwordHash, userId, oldHash])
    : await t.run('UPDATE users SET password_hash = ? WHERE id = ?', [passwordHash, userId]);
  if (!r.changes) return false;
  await t.run('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [userId, keepTokenHash]);
  return true;
});

export async function createSession(userId, tokenHash, days) {
  const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
  await db.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    [tokenHash, userId, now(), expiresAt]);
  return expiresAt;
}

export async function findSession(tokenHash) {
  const r = await db.get(`SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
                          WHERE s.token_hash = ?`, [tokenHash]);
  return r ? { expiresAt: r.expires_at, user: toUser(r) } : null;
}

export const deleteSession = (tokenHash) => db.run('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
export const purgeSessions = () => db.run('DELETE FROM sessions WHERE expires_at < ?', [now()]);

// ───────────────────────── Мастера и графики

const toStaff = (r) => r && ({
  id: r.id, salonId: r.salon_id, name: r.name, phone: r.phone, color: r.color,
  active: !!Number(r.active), sort: Number(r.sort), roomId: r.room_id || '', createdAt: r.created_at,
});

export async function listStaff(salonId, { includeInactive = false } = {}) {
  const sql = 'SELECT * FROM staff WHERE salon_id = ?' + (includeInactive ? '' : ' AND active = 1')
    + ' ORDER BY sort, created_at';
  return (await db.all(sql, [salonId])).map(toStaff);
}

export const getStaff = async (salonId, id) =>
  toStaff(await db.get('SELECT * FROM staff WHERE id = ? AND salon_id = ?', [id, salonId]));

export async function createStaff(salonId, { name, phone = '', color = '', active = true, sort = 0, roomId = '' }) {
  const s = { id: makeId('st'), salonId, name, phone, color, active, sort, roomId, createdAt: now() };
  await db.run(`INSERT INTO staff (id, salon_id, name, phone, color, active, sort, room_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [s.id, salonId, name, phone, color, active ? 1 : 0, sort, roomId, s.createdAt]);
  return s;
}

export async function updateStaff(salonId, id, patch) {
  const cur = await getStaff(salonId, id);
  if (!cur) return null;
  const n = merge(cur, patch);
  await db.run('UPDATE staff SET name = ?, phone = ?, color = ?, active = ?, sort = ?, room_id = ? WHERE id = ?',
    [n.name, n.phone, n.color, n.active ? 1 : 0, n.sort, n.roomId || '', id]);
  return n;
}

const toDay = (r) => ({ weekday: Number(r.weekday), startMin: Number(r.start_min), endMin: Number(r.end_min) });

export const getSchedule = async (staffId) =>
  (await db.all('SELECT * FROM staff_schedule WHERE staff_id = ? ORDER BY weekday', [staffId])).map(toDay);

/** Заменяет недельный график целиком. days: [{ weekday, startMin, endMin }]. */
export async function setSchedule(staffId, days) {
  await db.tx(async (t) => {
    await t.run('DELETE FROM staff_schedule WHERE staff_id = ?', [staffId]);
    for (const d of days) {
      await t.run('INSERT INTO staff_schedule (staff_id, weekday, start_min, end_min) VALUES (?, ?, ?, ?)',
        [staffId, d.weekday, d.startMin, d.endMin]);
    }
  });
  return getSchedule(staffId);
}

/** Графики всех мастеров салона на один день недели: { staffId → { startMin, endMin } }. */
export async function schedulesForWeekday(salonId, weekday) {
  const rows = await db.all(`SELECT ss.* FROM staff_schedule ss JOIN staff s ON s.id = ss.staff_id
                             WHERE s.salon_id = ? AND ss.weekday = ?`, [salonId, weekday]);
  const map = {};
  for (const r of rows) map[r.staff_id] = { startMin: Number(r.start_min), endMin: Number(r.end_min) };
  return map;
}

export const listDaysOff = async (staffId, from, to) =>
  (await db.all('SELECT * FROM staff_day_off WHERE staff_id = ? AND day >= ? AND day <= ? ORDER BY day',
    [staffId, from, to])).map((r) => ({ day: r.day, reason: r.reason }));

export async function setDayOff(staffId, day, reason = '') {
  await db.run(`INSERT INTO staff_day_off (staff_id, day, reason) VALUES (?, ?, ?)
                ON CONFLICT (staff_id, day) DO UPDATE SET reason = excluded.reason`, [staffId, day, reason]);
  return { day, reason };
}

export const removeDayOff = async (staffId, day) =>
  (await db.run('DELETE FROM staff_day_off WHERE staff_id = ? AND day = ?', [staffId, day])).changes > 0;

/** Кто из мастеров салона не работает в этот день (множество staffId). */
export async function daysOffForDay(salonId, day) {
  const rows = await db.all(`SELECT d.staff_id FROM staff_day_off d JOIN staff s ON s.id = d.staff_id
                             WHERE s.salon_id = ? AND d.day = ?`, [salonId, day]);
  return new Set(rows.map((r) => r.staff_id));
}

// ───────────────────────── Услуги

const toService = (r) => r && ({
  id: r.id, salonId: r.salon_id, name: r.name, durationMin: Number(r.duration_min), price: Number(r.price),
  active: !!Number(r.active), sort: Number(r.sort), recallMonths: Number(r.recall_months || 0), createdAt: r.created_at,
});

export async function listServices(salonId, { includeInactive = false } = {}) {
  const sql = 'SELECT * FROM services WHERE salon_id = ?' + (includeInactive ? '' : ' AND active = 1')
    + ' ORDER BY sort, created_at';
  return (await db.all(sql, [salonId])).map(toService);
}

export const getService = async (salonId, id) =>
  toService(await db.get('SELECT * FROM services WHERE id = ? AND salon_id = ?', [id, salonId]));

export async function createService(salonId, { name, durationMin, price = 0, active = true, sort = 0, recallMonths = 0 }) {
  const s = { id: makeId('sv'), salonId, name, durationMin, price, active, sort, recallMonths, createdAt: now() };
  await db.run(`INSERT INTO services (id, salon_id, name, duration_min, price, active, sort, recall_months, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [s.id, salonId, name, durationMin, price, active ? 1 : 0, sort, recallMonths, s.createdAt]);
  return s;
}

export async function updateService(salonId, id, patch) {
  const cur = await getService(salonId, id);
  if (!cur) return null;
  const n = merge(cur, patch);
  await db.run('UPDATE services SET name = ?, duration_min = ?, price = ?, active = ?, sort = ?, recall_months = ? WHERE id = ?',
    [n.name, n.durationMin, n.price, n.active ? 1 : 0, n.sort, n.recallMonths || 0, id]);
  return n;
}

// ───────────────────────── Кабинеты

const toRoom = (r) => r && ({ id: r.id, salonId: r.salon_id, name: r.name, active: !!Number(r.active), sort: Number(r.sort), createdAt: r.created_at });

export async function listRooms(salonId, { includeInactive = false } = {}) {
  const sql = 'SELECT * FROM rooms WHERE salon_id = ?' + (includeInactive ? '' : ' AND active = 1') + ' ORDER BY sort, created_at';
  return (await db.all(sql, [salonId])).map(toRoom);
}

export const getRoom = async (salonId, id) =>
  toRoom(await db.get('SELECT * FROM rooms WHERE id = ? AND salon_id = ?', [id, salonId]));

export async function createRoom(salonId, { name, active = true, sort = 0 }) {
  const r = { id: makeId('rm'), salonId, name, active, sort, createdAt: now() };
  await db.run('INSERT INTO rooms (id, salon_id, name, active, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [r.id, salonId, name, active ? 1 : 0, sort, r.createdAt]);
  return r;
}

export async function updateRoom(salonId, id, patch) {
  const cur = await getRoom(salonId, id);
  if (!cur) return null;
  const n = merge(cur, patch);
  await db.run('UPDATE rooms SET name = ?, active = ?, sort = ? WHERE id = ?', [n.name, n.active ? 1 : 0, n.sort, id]);
  return n;
}

// ───────────────────────── Снимки и фото клиента

const toFileMeta = (r) => r && ({ id: r.id, clientId: r.client_id, kind: r.kind, note: r.note, mime: r.mime,
  size: Number(r.size), createdBy: r.created_by, createdAt: r.created_at });

export const listClientFiles = async (salonId, clientId) =>
  (await db.all(`SELECT id, client_id, kind, note, mime, size, created_by, created_at FROM client_files
                 WHERE salon_id = ? AND client_id = ? ORDER BY created_at DESC`, [salonId, clientId])).map(toFileMeta);

export async function addClientFile(salonId, clientId, { kind, note = '', mime, size, data, createdBy = null }) {
  const f = { id: makeId('fl'), clientId, kind, note, mime, size, createdBy, createdAt: now() };
  await db.run(`INSERT INTO client_files (id, salon_id, client_id, kind, note, mime, size, data, created_by, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [f.id, salonId, clientId, kind, note, mime, size, data, createdBy, f.createdAt]);
  return f;
}

/** Файл целиком (с данными) — только своего салона. */
export async function getClientFile(salonId, id) {
  const r = await db.get('SELECT * FROM client_files WHERE id = ? AND salon_id = ?', [id, salonId]);
  return r && { ...toFileMeta(r), data: r.data };
}

export const deleteClientFile = async (salonId, id) =>
  (await db.run('DELETE FROM client_files WHERE id = ? AND salon_id = ?', [id, salonId])).changes > 0;

/** Сколько места занимают файлы салона, байт. */
export const filesBytes = async (salonId) =>
  Number((await db.get('SELECT COALESCE(SUM(size), 0) AS n FROM client_files WHERE salon_id = ?', [salonId]))?.n || 0);

// ───────────────────────── Клиенты

const toClient = (r) => r && ({
  id: r.id, salonId: r.salon_id, name: r.name, phone: r.phone, note: r.note,
  tgUserId: r.tg_user_id || '', tgChatId: r.tg_chat_id || '',
  birthday: r.birthday || '', marketingOk: r.marketing_ok === undefined || !!Number(r.marketing_ok),
  lastMailingAt: r.last_mailing_at || '', createdAt: r.created_at,
  consentAt: r.consent_at || '', consentSrc: r.consent_src || '', deleted: !!r.deleted_at,
});

/** Зафиксировать согласие клиента на обработку данных: где получено (bot | miniapp | salon) и когда. Первое согласие не перезаписывается. */
export const setClientConsent = (clientId, src) =>
  db.run(`UPDATE clients SET consent_at = ?, consent_src = ? WHERE id = ? AND consent_at = ''`, [now(), src, clientId]);

/**
 * Удалить данные клиента по его требованию: имя, телефон, Telegram, день рождения и заметка
 * стираются, будущие записи отменяются. Сами прошедшие визиты остаются обезличенными — без них
 * у салона сломались бы отчёты и выручка.
 */
export async function eraseClient(salonId, id) {
  return db.tx(async (t) => {
    const r = await t.get('SELECT id, tg_user_id FROM clients WHERE id = ? AND salon_id = ?', [id, salonId]);
    if (!r) return false;
    const ts = now();
    // В незаконченном диалоге бота тоже лежат имя и телефон.
    if (r.tg_user_id) await t.run('DELETE FROM bot_sessions WHERE tg_user_id = ? AND salon_id = ?', [r.tg_user_id, salonId]);
    await t.run(`UPDATE appointments SET status = 'cancelled', note = '', updated_at = ?
                 WHERE client_id = ? AND status = 'booked' AND starts_at > ?`, [ts, id, ts]);
    await t.run(`UPDATE appointments SET note = '' WHERE client_id = ?`, [id]);
    await t.run('DELETE FROM client_files WHERE client_id = ?', [id]);   // снимки и фото — тоже личные данные
    await t.run(`UPDATE clients SET name = 'Данные удалены', phone = '', note = '', search = '', birthday = '',
                   tg_user_id = '', tg_chat_id = '', marketing_ok = 0, deleted_at = ? WHERE id = ?`, [ts, id]);
    return true;
  });
}

/** Согласие на рассылки по Telegram-аккаунту (команды /stop и /resume в боте). */
export const setMarketingByTg = (tgUserId, ok) =>
  db.run('UPDATE clients SET marketing_ok = ? WHERE tg_user_id = ?', [ok ? 1 : 0, String(tgUserId)]);

/** Клиент салона по его Telegram-аккаунту (для бота). */
export const findClientByTg = async (salonId, tgUserId) =>
  toClient(await db.get('SELECT * FROM clients WHERE salon_id = ? AND tg_user_id = ?', [salonId, String(tgUserId)]));

/** Привязать карточку клиента к Telegram: дальше бот не спрашивает имя и телефон. */
export const linkClientTg = (clientId, tgUserId, tgChatId) =>
  db.run('UPDATE clients SET tg_user_id = ?, tg_chat_id = ? WHERE id = ?', [String(tgUserId), String(tgChatId), clientId]);

export const getClient = async (salonId, id) =>
  toClient(await db.get('SELECT * FROM clients WHERE id = ? AND salon_id = ?', [id, salonId]));

/** Строка для поиска: имя и телефон в нижнем регистре (JS знает кириллицу, SQLite — нет). */
const searchKey = (name, phone) => `${name} ${phone}`.toLowerCase();

/** Поиск по имени и телефону; в каждой строке — число визитов (без отменённых) и последний визит. */
export async function searchClients(salonId, q = '', limit = 50) {
  const like = `%${String(q).trim().toLowerCase()}%`;
  const rows = await db.all(`
    SELECT c.*, COUNT(a.id) AS visits, MAX(a.starts_at) AS last_visit,
           SUM(CASE WHEN a.status = 'done' THEN 1 ELSE 0 END) AS done_n
    FROM clients c
    LEFT JOIN appointments a ON a.client_id = c.id AND a.status <> 'cancelled'
    WHERE c.salon_id = ? AND c.deleted_at = '' AND c.search LIKE ?
    GROUP BY c.id ORDER BY c.name LIMIT ?`, [salonId, like, limit]);
  return rows.map((r) => ({ ...toClient(r), visits: Number(r.visits), doneVisits: Number(r.done_n || 0), lastVisit: r.last_visit || null }));
}

export async function createClient(salonId, { name, phone = '', note = '', tgUserId = '', tgChatId = '' }, t = db) {
  const c = { id: makeId('cl'), salonId, name, phone, note, tgUserId: String(tgUserId), tgChatId: String(tgChatId), createdAt: now() };
  // Новости — отдельное согласие: пока клиент (или салон с его слов) не включил, рассылки не идут.
  await t.run(`INSERT INTO clients (id, salon_id, name, phone, note, search, tg_user_id, tg_chat_id, created_at, marketing_ok)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    [c.id, salonId, name, phone, note, searchKey(name, phone), c.tgUserId, c.tgChatId, c.createdAt]);
  return c;
}

// ───────────────────────── Диалоги бота (где в сценарии каждый чат)

const toSession = (r) => r && ({
  chatId: r.chat_id, salonId: r.salon_id, tgUserId: r.tg_user_id, state: r.state,
  data: JSON.parse(r.data || '{}'), updatedAt: r.updated_at,
});

export const getBotSession = async (chatId) =>
  toSession(await db.get('SELECT * FROM bot_sessions WHERE chat_id = ?', [String(chatId)]));

export async function setBotSession(chatId, { salonId, tgUserId = '', state = 'menu', data = {} }) {
  await db.run(`INSERT INTO bot_sessions (chat_id, salon_id, tg_user_id, state, data, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (chat_id) DO UPDATE SET salon_id = excluded.salon_id, tg_user_id = excluded.tg_user_id,
                  state = excluded.state, data = excluded.data, updated_at = excluded.updated_at`,
    [String(chatId), salonId, String(tgUserId), state, JSON.stringify(data), now()]);
  return { chatId: String(chatId), salonId, tgUserId: String(tgUserId), state, data };
}

/** По телефону находим существующего клиента; без телефона — заводим нового. */
export async function findOrCreateClient(salonId, { name, phone = '' }, t = db) {
  if (phone) {
    const r = await t.get('SELECT * FROM clients WHERE salon_id = ? AND phone = ? ORDER BY created_at', [salonId, phone]);
    if (r) return toClient(r);
  }
  return createClient(salonId, { name, phone }, t);
}

/**
 * Клиент, который записывается сам (бот или приложение клиента) и ещё не привязан к этому Telegram.
 * Карточка открывает имя и записи человека, поэтому уже существующую отдаём, только если номер
 * подтвердил Telegram (клиент отправил СВОЙ контакт кнопкой: verified). Номер, набранный руками,
 * может быть чужим — тогда заводим отдельную карточку с пометкой `note`, решает салон.
 */
export async function claimClient(salonId, { name, phone, tgUserId, tgChatId, verified = false, note = '' }) {
  const known = await db.get('SELECT * FROM clients WHERE salon_id = ? AND phone = ? ORDER BY created_at', [salonId, phone]);
  if (known && verified) {
    await linkClientTg(known.id, tgUserId, tgChatId);
    return getClient(salonId, known.id);
  }
  return createClient(salonId, { name, phone, note: known ? note : '', tgUserId, tgChatId });
}

export async function updateClient(salonId, id, patch) {
  const cur = await getClient(salonId, id);
  if (!cur) return null;
  const n = merge(cur, patch);
  await db.run(`UPDATE clients SET name = ?, phone = ?, note = ?, search = ?, birthday = ?, marketing_ok = ?
                WHERE id = ?`,
    [n.name, n.phone, n.note, searchKey(n.name, n.phone), n.birthday || '', n.marketingOk ? 1 : 0, id]);
  return n;
}

// ───────────────────────── Рассылки

const toMailing = (r) => r && ({
  id: r.id, salonId: r.salon_id, title: r.title, text: r.text, segment: JSON.parse(r.segment || '{}'),
  status: r.status, scheduledAt: r.scheduled_at, createdBy: r.created_by, createdAt: r.created_at,
  finishedAt: r.finished_at || '', total: Number(r.total), sent: Number(r.sent), skipped: Number(r.skipped),
  failed: Number(r.failed),
});

export const listMailings = async (salonId, limit = 100) =>
  (await db.all('SELECT * FROM mailings WHERE salon_id = ? ORDER BY created_at DESC LIMIT ?', [salonId, limit])).map(toMailing);

export const getMailing = async (salonId, id) =>
  toMailing(await db.get('SELECT * FROM mailings WHERE id = ? AND salon_id = ?', [id, salonId]));

/** Рассылка + снимок получателей одной транзакцией. */
export async function createMailing(salonId, { title, text, segment, scheduledAt, createdBy = null }, clientIds) {
  const m = { id: makeId('ml'), salonId, title, text, segment, status: 'scheduled', scheduledAt, createdBy,
    createdAt: now(), finishedAt: '', total: clientIds.length, sent: 0, skipped: 0, failed: 0 };
  await db.tx(async (t) => {
    await t.run(`INSERT INTO mailings (id, salon_id, title, text, segment, status, scheduled_at, created_by, created_at, total)
                 VALUES (?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, ?)`,
      [m.id, salonId, title, text, JSON.stringify(segment), scheduledAt, createdBy, m.createdAt, clientIds.length]);
    for (const cid of clientIds) {
      await t.run('INSERT INTO mailing_items (id, mailing_id, client_id) VALUES (?, ?, ?)', [makeId('mi'), m.id, cid]);
    }
  });
  return m;
}

export const setMailingStatus = (id, status, finishedAt = '') =>
  db.run('UPDATE mailings SET status = ?, finished_at = ? WHERE id = ?', [status, finishedAt, id]);

/** Рассылки, которым пора отправляться (время пришло или уже идёт отправка). */
export const dueMailings = async (nowIso) =>
  (await db.all(`SELECT * FROM mailings WHERE (status = 'scheduled' AND scheduled_at <= ?) OR status = 'sending'
                 ORDER BY scheduled_at`, [nowIso])).map(toMailing);

/** Следующая пачка неотправленных получателей рассылки — с данными клиента. */
export async function pendingItems(mailingId, limit) {
  return (await db.all(`SELECT i.id, i.client_id, c.name, c.tg_chat_id, c.marketing_ok, c.last_mailing_at
    FROM mailing_items i JOIN clients c ON c.id = i.client_id
    WHERE i.mailing_id = ? AND i.status = 'pending' ORDER BY i.id LIMIT ?`, [mailingId, limit]))
    .map((r) => ({ id: r.id, clientId: r.client_id, name: r.name, tgChatId: r.tg_chat_id || '',
      marketingOk: !!Number(r.marketing_ok), lastMailingAt: r.last_mailing_at || '' }));
}

/** Отметить получателя и обновить счётчик рассылки одним махом. */
export async function finishItem(mailingId, itemId, status, reason = '', sentAt = '') {
  const col = status === 'sent' ? 'sent' : status === 'failed' ? 'failed' : 'skipped';
  await db.tx(async (t) => {
    await t.run('UPDATE mailing_items SET status = ?, reason = ?, sent_at = ? WHERE id = ?', [status, reason, sentAt, itemId]);
    await t.run(`UPDATE mailings SET ${col} = ${col} + 1 WHERE id = ?`, [mailingId]);
  });
}

export const touchClientMailing = (clientId, atIso) =>
  db.run('UPDATE clients SET last_mailing_at = ? WHERE id = ?', [atIso, clientId]);

/** Все получатели рассылки с итогом по каждому — для карточки рассылки. */
export const listItems = async (mailingId) =>
  (await db.all(`SELECT i.*, c.name AS client_name FROM mailing_items i JOIN clients c ON c.id = i.client_id
                 WHERE i.mailing_id = ? ORDER BY i.id`, [mailingId]))
    .map((r) => ({ id: r.id, clientId: r.client_id, clientName: r.client_name, status: r.status, reason: r.reason, sentAt: r.sent_at || '' }));

export const countPending = async (mailingId) =>
  Number((await db.get(`SELECT COUNT(*) AS n FROM mailing_items WHERE mailing_id = ? AND status = 'pending'`, [mailingId]))?.n || 0);

/** Кандидаты в получатели салона: с Telegram, с согласием. Сегментация — в segments.js. */
export const reachableClients = async (salonId) =>
  (await db.all(`SELECT * FROM clients WHERE salon_id = ? AND tg_chat_id <> '' AND marketing_ok = 1 AND deleted_at = '' ORDER BY name`, [salonId])).map(toClient);

/** Для сегментов: последний визит (без отменённых), ближайшая запись, услуги — по клиентам салона. */
export async function clientActivity(salonId, nowIso) {
  const rows = await db.all(`
    SELECT client_id,
           MAX(CASE WHEN starts_at < ? AND status <> 'cancelled' THEN starts_at ELSE NULL END) AS last_visit,
           MAX(CASE WHEN starts_at >= ? AND status = 'booked' THEN 1 ELSE 0 END) AS has_upcoming
    FROM appointments WHERE salon_id = ? GROUP BY client_id`, [nowIso, nowIso, salonId]);
  const map = {};
  for (const r of rows) map[r.client_id] = { lastVisit: r.last_visit || '', hasUpcoming: !!Number(r.has_upcoming) };
  return map;
}

// ───────────────────────── Оплата тарифа

const toOrder = (r) => r && ({
  id: r.id, salonId: r.salon_id, plan: r.plan, months: Number(r.months), amount: Number(r.amount), currency: r.currency,
  status: r.status, provider: r.provider, providerRef: r.provider_ref || '', createdAt: r.created_at, paidAt: r.paid_at || '',
});

export async function createOrder(salonId, { months, amount, currency = 'TJS', provider, createdBy = null }) {
  const o = { id: makeId('or'), salonId, plan: 'pro', months, amount, currency, status: 'pending', provider,
    providerRef: '', createdAt: now(), paidAt: '' };
  await db.run(`INSERT INTO orders (id, salon_id, plan, months, amount, currency, status, provider, created_by, created_at)
                VALUES (?, ?, 'pro', ?, ?, ?, 'pending', ?, ?, ?)`,
    [o.id, salonId, months, amount, currency, provider, createdBy, o.createdAt]);
  return o;
}

export const getOrder = async (id) => toOrder(await db.get('SELECT * FROM orders WHERE id = ?', [id]));
export const listOrders = async (salonId, limit = 5) =>
  (await db.all('SELECT * FROM orders WHERE salon_id = ? ORDER BY created_at DESC LIMIT ?', [salonId, limit])).map(toOrder);
export const setOrderRef = (id, ref) => db.run('UPDATE orders SET provider_ref = ? WHERE id = ?', [ref, id]);

/** Прибавить календарные месяцы к моменту ISO. */
const addMonthsIso = (iso, n) => { const d = new Date(iso); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString(); };

/**
 * Отметить заказ оплаченным и продлить «Про»: от конца текущего оплаченного срока, если он ещё
 * идёт, иначе от сейчас. Повторный вызов (провайдер прислал вебхук дважды) ничего не меняет.
 * @returns {Promise<{order:any, applied:boolean, until?:string}|null>} null — заказа нет
 */
export async function payOrder(id, nowIso = now()) {
  return db.tx(async (t) => {
    const r = await t.get(`SELECT * FROM orders WHERE id = ?${t.kind === 'postgres' ? ' FOR UPDATE' : ''}`, [id]);
    if (!r) return null;
    if (r.status === 'paid') return { order: toOrder(r), applied: false };
    const s = await t.get('SELECT plan, plan_until FROM salons WHERE id = ?', [r.salon_id]);
    const from = s.plan === 'pro' && s.plan_until && s.plan_until > nowIso ? s.plan_until : nowIso;
    const until = addMonthsIso(from, Number(r.months));
    await t.run(`UPDATE orders SET status = 'paid', paid_at = ? WHERE id = ?`, [nowIso, id]);
    await t.run(`UPDATE salons SET plan = 'pro', plan_until = ? WHERE id = ?`, [until, r.salon_id]);
    return { order: { ...toOrder(r), status: 'paid', paidAt: nowIso }, applied: true, until };
  });
}

// ───────────────────────── Отчёты и резервная копия

/** Записи салона за период (по началу), без имён — для расчётов. */
export const appointmentsBetween = async (salonId, fromIso, toIso) =>
  (await db.all(`SELECT id, staff_id, service_id, client_id, starts_at, ends_at, status, price, source, created_at
                 FROM appointments WHERE salon_id = ? AND starts_at >= ? AND starts_at < ?`, [salonId, fromIso, toIso]))
    .map((r) => ({ id: r.id, staffId: r.staff_id, serviceId: r.service_id, clientId: r.client_id, startsAt: r.starts_at,
      endsAt: r.ends_at, status: r.status, price: Number(r.price), source: r.source, createdAt: r.created_at }));

/** Графики всех мастеров салона: { staffId → [{ weekday, startMin, endMin }] }. */
export async function schedulesAll(salonId) {
  const rows = await db.all(`SELECT ss.* FROM staff_schedule ss JOIN staff s ON s.id = ss.staff_id WHERE s.salon_id = ?`, [salonId]);
  const map = {};
  for (const r of rows) (map[r.staff_id] ||= []).push(toDay(r));
  return map;
}

/** Выходные мастеров салона в диапазоне дат: Set «staffId|day». */
export async function daysOffBetween(salonId, fromDay, toDay) {
  const rows = await db.all(`SELECT d.staff_id, d.day FROM staff_day_off d JOIN staff s ON s.id = d.staff_id
                             WHERE s.salon_id = ? AND d.day >= ? AND d.day <= ?`, [salonId, fromDay, toDay]);
  return new Set(rows.map((r) => `${r.staff_id}|${r.day}`));
}

/** Первый состоявшийся визит каждого клиента: { clientId → starts_at }. */
export async function firstDoneVisits(salonId) {
  const rows = await db.all(`SELECT client_id, MIN(starts_at) AS first FROM appointments
                             WHERE salon_id = ? AND status = 'done' GROUP BY client_id`, [salonId]);
  const map = {};
  for (const r of rows) map[r.client_id] = r.first;
  return map;
}

/** Всё содержимое салона одним объектом — резервная копия для владельца салона. */
export async function exportSalon(salonId) {
  const salon = await getSalon(salonId);
  const staff = (await db.all('SELECT * FROM staff WHERE salon_id = ? ORDER BY created_at', [salonId])).map(toStaff);
  for (const s of staff) s.schedule = await getSchedule(s.id);
  return {
    exportedAt: now(), salon,
    staff,
    services: (await db.all('SELECT * FROM services WHERE salon_id = ? ORDER BY created_at', [salonId])).map(toService),
    rooms: (await db.all('SELECT * FROM rooms WHERE salon_id = ? ORDER BY created_at', [salonId])).map(toRoom),
    // Снимки и фото — только список: сами картинки в копию не входят (объём).
    files: (await db.all('SELECT id, client_id, kind, note, mime, size, created_by, created_at FROM client_files WHERE salon_id = ? ORDER BY created_at', [salonId])).map(toFileMeta),
    clients: (await db.all('SELECT * FROM clients WHERE salon_id = ? ORDER BY created_at', [salonId])).map(toClient),
    appointments: (await db.all(APPT_SELECT + ' WHERE a.salon_id = ? ORDER BY a.starts_at', [salonId])).map(toAppt),
  };
}

export async function clientsWithService(salonId, serviceId) {
  return new Set((await db.all(`SELECT DISTINCT client_id FROM appointments
    WHERE salon_id = ? AND service_id = ? AND status <> 'cancelled'`, [salonId, serviceId])).map((r) => r.client_id));
}

// ───────────────────────── Записи

const APPT_SELECT = `
  SELECT a.*, s.name AS staff_name, sv.name AS service_name, c.name AS client_name, c.phone AS client_phone,
         c.tg_chat_id AS client_tg_chat, c.tg_user_id AS client_tg_user, rm.name AS room_name
  FROM appointments a
  JOIN staff s ON s.id = a.staff_id
  JOIN services sv ON sv.id = a.service_id
  JOIN clients c ON c.id = a.client_id
  LEFT JOIN rooms rm ON rm.id = a.room_id`;

const toAppt = (r) => r && ({
  id: r.id, salonId: r.salon_id, staffId: r.staff_id, serviceId: r.service_id, clientId: r.client_id,
  startsAt: r.starts_at, endsAt: r.ends_at, status: r.status, price: Number(r.price), note: r.note,
  source: r.source, createdBy: r.created_by, createdAt: r.created_at, updatedAt: r.updated_at,
  staffName: r.staff_name, serviceName: r.service_name, clientName: r.client_name, clientPhone: r.client_phone,
  clientTgChat: r.client_tg_chat || '', clientTgUser: r.client_tg_user || '', isBonus: !!Number(r.is_bonus || 0),
  roomId: r.room_id || '', roomName: r.room_name || '',
});

/** Ближайшие живые записи клиента (для «Мои записи» в боте). */
export async function listUpcomingForClient(salonId, clientId, fromIso, limit = 10) {
  return (await db.all(APPT_SELECT + ` WHERE a.salon_id = ? AND a.client_id = ? AND a.status = 'booked'
    AND a.starts_at >= ? ORDER BY a.starts_at LIMIT ?`, [salonId, clientId, fromIso, limit])).map(toAppt);
}

/** Клиент записывается сам и уже держит предел будущих записей — чтобы один человек не занял весь журнал. */
export const tooManyUpcoming = async (salonId, clientId) =>
  (await listUpcomingForClient(salonId, clientId, now(), config.maxUpcoming)).length >= config.maxUpcoming;

/**
 * Записи, которым пора напомнить: живые, у клиента есть чат в Telegram, у салона напоминания
 * включены, начало в (from, to], отметки ещё нет. kind — '24' или '2'.
 */
export async function dueReminders(kind, fromIso, toIso) {
  const col = kind === '24' ? 'reminded24' : 'reminded2';
  return (await db.all(APPT_SELECT + ` JOIN salons sl ON sl.id = a.salon_id
    WHERE a.status = 'booked' AND c.tg_chat_id <> '' AND sl.reminders = 1
      AND a.starts_at > ? AND a.starts_at <= ? AND a.${col} = 0 ORDER BY a.starts_at`, [fromIso, toIso])).map(toAppt);
}

/**
 * Состоявшиеся визиты, после которых по услуге положено позвать на повторный (services.recall_months),
 * и о которых ещё не звали. Решение «пора / уже не надо» — в reminders.js (сроки в месяцах проще в JS).
 * upcoming — у клиента есть будущая запись; later — после этого визита был такой же.
 */
export async function recallCandidates(beforeIso, nowIso) {
  return (await db.all(`SELECT a.id, a.salon_id, a.client_id, a.service_id, a.starts_at,
      sv.name AS service_name, sv.recall_months, c.tg_chat_id, c.deleted_at, sl.reminders,
      (SELECT COUNT(*) FROM appointments b WHERE b.client_id = a.client_id AND b.status = 'booked' AND b.starts_at > ?) AS upcoming,
      (SELECT COUNT(*) FROM appointments b WHERE b.client_id = a.client_id AND b.service_id = a.service_id
         AND b.status = 'done' AND b.starts_at > a.starts_at) AS later
    FROM appointments a
    JOIN services sv ON sv.id = a.service_id
    JOIN clients c ON c.id = a.client_id
    JOIN salons sl ON sl.id = a.salon_id
    WHERE a.status = 'done' AND a.recalled = 0 AND sv.recall_months > 0 AND a.starts_at < ?
    ORDER BY a.starts_at`, [nowIso, beforeIso])).map((r) => ({
    id: r.id, salonId: r.salon_id, clientId: r.client_id, serviceId: r.service_id, startsAt: r.starts_at,
    serviceName: r.service_name, recallMonths: Number(r.recall_months), tgChatId: r.tg_chat_id || '',
    deleted: !!r.deleted_at, reminders: !!Number(r.reminders), upcoming: Number(r.upcoming) > 0, later: Number(r.later) > 0,
  }));
}

export const markRecalled = (id) => db.run('UPDATE appointments SET recalled = 1 WHERE id = ?', [id]);

export const markReminded = (id, kind) =>
  db.run(`UPDATE appointments SET ${kind === '24' ? 'reminded24' : 'reminded2'} = 1 WHERE id = ?`, [id]);

/** Записи салона, начинающиеся в [from, to). */
export async function listAppointments(salonId, { from, to, staffId = null, clientId = null }) {
  let sql = APPT_SELECT + ' WHERE a.salon_id = ? AND a.starts_at >= ? AND a.starts_at < ?';
  const params = [salonId, from, to];
  if (staffId) { sql += ' AND a.staff_id = ?'; params.push(staffId); }
  if (clientId) { sql += ' AND a.client_id = ?'; params.push(clientId); }
  sql += ' ORDER BY a.starts_at';
  return (await db.all(sql, params)).map(toAppt);
}

export const getAppointment = async (salonId, id) =>
  toAppt(await db.get(APPT_SELECT + ' WHERE a.id = ? AND a.salon_id = ?', [id, salonId]));

/** Живые записи мастера, пересекающие [from, to): для расчёта слотов. */
export async function listBusy(salonId, from, to) {
  return (await db.all(`SELECT staff_id, room_id, starts_at, ends_at FROM appointments
                        WHERE salon_id = ? AND status <> 'cancelled' AND starts_at < ? AND ends_at > ?`,
    [salonId, to, from])).map((r) => ({ staffId: r.staff_id, roomId: r.room_id || '', startsAt: r.starts_at, endsAt: r.ends_at }));
}

/** Есть ли у мастера живая запись, пересекающая [startsAt, endsAt). Вызывать внутри транзакции. */
async function hasClash(t, staffId, startsAt, endsAt, excludeId = null) {
  let sql = `SELECT id FROM appointments WHERE staff_id = ? AND status <> 'cancelled'
             AND starts_at < ? AND ends_at > ?`;
  const params = [staffId, endsAt, startsAt];
  if (excludeId) { sql += ' AND id <> ?'; params.push(excludeId); }
  return !!(await t.get(sql, params));
}

/** Занят ли кабинет живой записью, пересекающей [startsAt, endsAt). '' — без кабинета, не занят. */
async function hasRoomClash(t, roomId, startsAt, endsAt, excludeId = null) {
  if (!roomId) return false;
  let sql = `SELECT id FROM appointments WHERE room_id = ? AND status <> 'cancelled'
             AND starts_at < ? AND ends_at > ?`;
  const params = [roomId, endsAt, startsAt];
  if (excludeId) { sql += ' AND id <> ?'; params.push(excludeId); }
  return !!(await t.get(sql, params));
}

/** Кабинет по умолчанию у мастера (внутри транзакции). */
const staffRoom = async (t, staffId) => (await t.get('SELECT room_id FROM staff WHERE id = ?', [staffId]))?.room_id || '';

export const ROOM_BUSY = 'в это время кабинет занят';

/**
 * Создание записи с защитой от двойной записи: транзакция, в PostgreSQL ещё и блокировка
 * строки мастера (FOR UPDATE), чтобы два одновременных запроса не прошли проверку оба.
 * В SQLite писатель всегда один (BEGIN IMMEDIATE).
 */
/** Сколько визитов осталось до бесплатного: 0 — следующий визит бонусный; null — программа выключена. */
export const bonusLeft = (done, every) => (every >= 2 ? (every - 1) - (done % every) : null);

/**
 * Положение клиента в бонусной программе. Считаются только состоявшиеся визиты; пока у клиента
 * уже есть записанный бонусный визит, второй бонус не выдаётся.
 * @returns {Promise<{done:number, left:number, next:boolean}|null>} null — программа выключена
 */
export async function bonusPreview(salonId, clientId, every, t = db) {
  if (!(every >= 2)) return null;
  const done = Number((await t.get(`SELECT COUNT(*) AS n FROM appointments
    WHERE salon_id = ? AND client_id = ? AND status = 'done'`, [salonId, clientId]))?.n || 0);
  const pending = !!(await t.get(`SELECT id FROM appointments
    WHERE salon_id = ? AND client_id = ? AND is_bonus = 1 AND status = 'booked'`, [salonId, clientId]));
  const left = bonusLeft(done, every);
  return { done, left, next: left === 0 && !pending };
}

/** Записи одного клиента по очереди: иначе две сразу к разным мастерам обе стали бы бонусными. */
const lockClient = async (t, clientId) => {
  if (t.kind === 'postgres') await t.run('SELECT id FROM clients WHERE id = ? FOR UPDATE', [clientId]);
};

/**
 * Бонус после смены статуса (в той же транзакции). «Бонусный или нет» решается при записи, но
 * клиент часто записан вперёд — раньше, чем состоялся предыдущий визит. Поэтому:
 *  1) вернули отменённый бонусный визит, а бонус уже потрачен другим — визит снова платный;
 *  2) бонус заработан, а бесплатного визита в записи нет — им становится ближайшая запись.
 */
async function settleBonus(t, salonId, cur, status) {
  const every = Number((await t.get('SELECT bonus_every FROM salons WHERE id = ?', [salonId]))?.bonus_every || 0);
  if (!(every >= 2)) return;
  const setPaid = (id, serviceId) => t.run(`UPDATE appointments SET is_bonus = 0,
    price = (SELECT price FROM services WHERE id = ?) WHERE id = ?`, [serviceId, id]);
  const alive = (s) => s === 'booked' || s === 'done';
  if (cur.isBonus && alive(status) && !alive(cur.status)) {
    // Счёт — от первого бонусного визита: что было до включения программы, сюда не входит.
    const rows = await t.all(`SELECT id, service_id, status, is_bonus FROM appointments
      WHERE salon_id = ? AND client_id = ? AND id <> ? AND status IN ('booked', 'done') AND starts_at >=
        (SELECT MIN(starts_at) FROM appointments WHERE salon_id = ? AND client_id = ? AND is_bonus = 1)
      ORDER BY starts_at`, [salonId, cur.clientId, cur.id, salonId, cur.clientId]);
    const bonus = rows.filter((r) => Number(r.is_bonus));
    const allowed = 1 + Math.floor(rows.filter((r) => r.status === 'done').length / every);
    if (bonus.length + 1 > allowed) {
      const spare = bonus.find((r) => r.status === 'booked');   // замена ещё впереди — платной станет она
      await setPaid(spare ? spare.id : cur.id, spare ? spare.service_id : cur.serviceId);
    }
  }
  if ((await bonusPreview(salonId, cur.clientId, every, t)).next) {
    const nearest = await t.get(`SELECT id FROM appointments WHERE salon_id = ? AND client_id = ? AND status = 'booked'
      ORDER BY starts_at LIMIT 1`, [salonId, cur.clientId]);
    if (nearest) await t.run('UPDATE appointments SET is_bonus = 1, price = 0 WHERE id = ?', [nearest.id]);
  }
}

export async function createAppointment(salonId, a) {
  const id = await db.tx(async (t) => {
    if (t.kind === 'postgres') await t.run('SELECT id FROM staff WHERE id = ? FOR UPDATE', [a.staffId]);
    if (await hasClash(t, a.staffId, a.startsAt, a.endsAt)) throw new ConflictError();
    // Кабинет: явно выбранный или кабинет врача. Блокировки всегда в порядке «мастер → кабинет».
    const roomId = a.roomId !== undefined ? a.roomId : await staffRoom(t, a.staffId);
    if (roomId && t.kind === 'postgres') await t.run('SELECT id FROM rooms WHERE id = ? FOR UPDATE', [roomId]);
    if (await hasRoomClash(t, roomId, a.startsAt, a.endsAt)) throw new ConflictError(ROOM_BUSY);
    const client = a.clientId
      ? { id: a.clientId }
      : await findOrCreateClient(salonId, { name: a.clientName, phone: a.clientPhone || '' }, t);
    // Бонусный визит: каждый N-й состоявшийся — бесплатно. Решается здесь, в той же транзакции.
    const every = Number((await t.get('SELECT bonus_every FROM salons WHERE id = ?', [salonId]))?.bonus_every || 0);
    if (every >= 2) await lockClient(t, client.id);
    const bonus = await bonusPreview(salonId, client.id, every, t);
    const isBonus = !!bonus?.next;
    const apptId = makeId('ap');
    const ts = now();
    await t.run(`INSERT INTO appointments (id, salon_id, staff_id, service_id, client_id, starts_at, ends_at,
                   status, price, note, source, created_by, created_at, updated_at, is_bonus, room_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'booked', ?, ?, ?, ?, ?, ?, ?, ?)`,
      [apptId, salonId, a.staffId, a.serviceId, client.id, a.startsAt, a.endsAt,
        isBonus ? 0 : (a.price || 0), a.note || '', a.source || 'app', a.createdBy || null, ts, ts, isBonus ? 1 : 0, roomId]);
    return apptId;
  }).catch(rethrowUnique);
  return getAppointment(salonId, id);
}

/** Перенос, смена мастера или статуса. При переносе — та же проверка пересечений. */
export async function updateAppointment(salonId, id, patch) {
  const cur = await getAppointment(salonId, id);
  if (!cur) return null;
  const n = merge(cur, patch);
  const timeChanged = n.staffId !== cur.staffId || n.startsAt !== cur.startsAt || n.endsAt !== cur.endsAt
    || (cur.status === 'cancelled' && n.status !== 'cancelled') || (patch.roomId !== undefined && patch.roomId !== cur.roomId);
  await db.tx(async (t) => {
    // Сменили врача, а кабинет явно не выбран — запись переезжает в кабинет нового врача.
    if (patch.roomId === undefined && n.staffId !== cur.staffId) n.roomId = await staffRoom(t, n.staffId);
    if (timeChanged && n.status !== 'cancelled') {
      if (t.kind === 'postgres') await t.run('SELECT id FROM staff WHERE id = ? FOR UPDATE', [n.staffId]);
      if (await hasClash(t, n.staffId, n.startsAt, n.endsAt, id)) throw new ConflictError();
      if (n.roomId && t.kind === 'postgres') await t.run('SELECT id FROM rooms WHERE id = ? FOR UPDATE', [n.roomId]);
      if (await hasRoomClash(t, n.roomId, n.startsAt, n.endsAt, id)) throw new ConflictError(ROOM_BUSY);
    }
    await t.run(`UPDATE appointments SET staff_id = ?, service_id = ?, starts_at = ?, ends_at = ?, status = ?,
                   price = ?, note = ?, room_id = ?, updated_at = ? WHERE id = ?`,
      [n.staffId, n.serviceId, n.startsAt, n.endsAt, n.status, n.price, n.note, n.roomId || '', now(), id]);
    // Время изменилось — о новом нужно напомнить заново.
    if (n.startsAt !== cur.startsAt) await t.run('UPDATE appointments SET reminded24 = 0, reminded2 = 0 WHERE id = ?', [id]);
    if (n.status !== cur.status) {
      await lockClient(t, cur.clientId);
      await settleBonus(t, salonId, { ...cur, serviceId: n.serviceId }, n.status);
    }
  }).catch(rethrowUnique);
  return getAppointment(salonId, id);
}

/** Уникальный индекс сработал (тот же старт у мастера) — это тоже «занято», а не 500. */
function rethrowUnique(e) {
  if (e instanceof ConflictError) throw e;
  if (/appts_room_no_double|room_id/.test(String(e?.message || '') + String(e?.constraint || ''))) throw new ConflictError(ROOM_BUSY);
  if (/UNIQUE|unique|23505/.test(String(e?.message || e?.code))) throw new ConflictError();
  throw e;
}
