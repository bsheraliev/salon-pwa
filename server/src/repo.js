// @ts-check
/* Доступ к данным. Каждая функция принимает salonId — записи одного салона не видны другому.
   SQL общий для SQLite и PostgreSQL (см. schema.js). Наружу — объекты в camelCase. */

import * as db from './db.js';
import { makeId } from '../../contracts/index.js';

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

const toSalon = (r) => r && ({
  id: r.id, name: r.name, tz: r.tz, phone: r.phone, address: r.address, lang: r.lang,
  slotStepMin: Number(r.slot_step_min), createdAt: r.created_at,
});

export async function createSalon({ name, lang = 'ru', tz = 'Asia/Dushanbe' }, t = db) {
  const s = { id: makeId('sl'), name, tz, phone: '', address: '', lang, slotStepMin: 15, createdAt: now() };
  await t.run(`INSERT INTO salons (id, name, tz, phone, address, lang, slot_step_min, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [s.id, s.name, s.tz, s.phone, s.address, s.lang, s.slotStepMin, s.createdAt]);
  return s;
}

export const getSalon = async (id) => toSalon(await db.get('SELECT * FROM salons WHERE id = ?', [id]));

export async function updateSalon(id, patch) {
  const cur = await getSalon(id);
  if (!cur) return null;
  const n = merge(cur, patch);
  await db.run('UPDATE salons SET name = ?, tz = ?, phone = ?, address = ?, lang = ?, slot_step_min = ? WHERE id = ?',
    [n.name, n.tz, n.phone, n.address, n.lang, n.slotStepMin, id]);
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
  active: !!Number(r.active), sort: Number(r.sort), createdAt: r.created_at,
});

export async function listStaff(salonId, { includeInactive = false } = {}) {
  const sql = 'SELECT * FROM staff WHERE salon_id = ?' + (includeInactive ? '' : ' AND active = 1')
    + ' ORDER BY sort, created_at';
  return (await db.all(sql, [salonId])).map(toStaff);
}

export const getStaff = async (salonId, id) =>
  toStaff(await db.get('SELECT * FROM staff WHERE id = ? AND salon_id = ?', [id, salonId]));

export async function createStaff(salonId, { name, phone = '', color = '', active = true, sort = 0 }) {
  const s = { id: makeId('st'), salonId, name, phone, color, active, sort, createdAt: now() };
  await db.run(`INSERT INTO staff (id, salon_id, name, phone, color, active, sort, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [s.id, salonId, name, phone, color, active ? 1 : 0, sort, s.createdAt]);
  return s;
}

export async function updateStaff(salonId, id, patch) {
  const cur = await getStaff(salonId, id);
  if (!cur) return null;
  const n = merge(cur, patch);
  await db.run('UPDATE staff SET name = ?, phone = ?, color = ?, active = ?, sort = ? WHERE id = ?',
    [n.name, n.phone, n.color, n.active ? 1 : 0, n.sort, id]);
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
  active: !!Number(r.active), sort: Number(r.sort), createdAt: r.created_at,
});

export async function listServices(salonId, { includeInactive = false } = {}) {
  const sql = 'SELECT * FROM services WHERE salon_id = ?' + (includeInactive ? '' : ' AND active = 1')
    + ' ORDER BY sort, created_at';
  return (await db.all(sql, [salonId])).map(toService);
}

export const getService = async (salonId, id) =>
  toService(await db.get('SELECT * FROM services WHERE id = ? AND salon_id = ?', [id, salonId]));

export async function createService(salonId, { name, durationMin, price = 0, active = true, sort = 0 }) {
  const s = { id: makeId('sv'), salonId, name, durationMin, price, active, sort, createdAt: now() };
  await db.run(`INSERT INTO services (id, salon_id, name, duration_min, price, active, sort, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [s.id, salonId, name, durationMin, price, active ? 1 : 0, sort, s.createdAt]);
  return s;
}

export async function updateService(salonId, id, patch) {
  const cur = await getService(salonId, id);
  if (!cur) return null;
  const n = merge(cur, patch);
  await db.run('UPDATE services SET name = ?, duration_min = ?, price = ?, active = ?, sort = ? WHERE id = ?',
    [n.name, n.durationMin, n.price, n.active ? 1 : 0, n.sort, id]);
  return n;
}

// ───────────────────────── Клиенты

const toClient = (r) => r && ({
  id: r.id, salonId: r.salon_id, name: r.name, phone: r.phone, note: r.note, createdAt: r.created_at,
});

export const getClient = async (salonId, id) =>
  toClient(await db.get('SELECT * FROM clients WHERE id = ? AND salon_id = ?', [id, salonId]));

/** Строка для поиска: имя и телефон в нижнем регистре (JS знает кириллицу, SQLite — нет). */
const searchKey = (name, phone) => `${name} ${phone}`.toLowerCase();

/** Поиск по имени и телефону; в каждой строке — число визитов (без отменённых) и последний визит. */
export async function searchClients(salonId, q = '', limit = 50) {
  const like = `%${String(q).trim().toLowerCase()}%`;
  const rows = await db.all(`
    SELECT c.*, COUNT(a.id) AS visits, MAX(a.starts_at) AS last_visit
    FROM clients c
    LEFT JOIN appointments a ON a.client_id = c.id AND a.status <> 'cancelled'
    WHERE c.salon_id = ? AND c.search LIKE ?
    GROUP BY c.id ORDER BY c.name LIMIT ?`, [salonId, like, limit]);
  return rows.map((r) => ({ ...toClient(r), visits: Number(r.visits), lastVisit: r.last_visit || null }));
}

export async function createClient(salonId, { name, phone = '', note = '' }, t = db) {
  const c = { id: makeId('cl'), salonId, name, phone, note, createdAt: now() };
  await t.run(`INSERT INTO clients (id, salon_id, name, phone, note, search, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [c.id, salonId, name, phone, note, searchKey(name, phone), c.createdAt]);
  return c;
}

/** По телефону находим существующего клиента; без телефона — заводим нового. */
export async function findOrCreateClient(salonId, { name, phone = '' }, t = db) {
  if (phone) {
    const r = await t.get('SELECT * FROM clients WHERE salon_id = ? AND phone = ?', [salonId, phone]);
    if (r) return toClient(r);
  }
  return createClient(salonId, { name, phone }, t);
}

export async function updateClient(salonId, id, patch) {
  const cur = await getClient(salonId, id);
  if (!cur) return null;
  const n = merge(cur, patch);
  await db.run('UPDATE clients SET name = ?, phone = ?, note = ?, search = ? WHERE id = ?',
    [n.name, n.phone, n.note, searchKey(n.name, n.phone), id]);
  return n;
}

// ───────────────────────── Записи

const APPT_SELECT = `
  SELECT a.*, s.name AS staff_name, sv.name AS service_name, c.name AS client_name, c.phone AS client_phone
  FROM appointments a
  JOIN staff s ON s.id = a.staff_id
  JOIN services sv ON sv.id = a.service_id
  JOIN clients c ON c.id = a.client_id`;

const toAppt = (r) => r && ({
  id: r.id, salonId: r.salon_id, staffId: r.staff_id, serviceId: r.service_id, clientId: r.client_id,
  startsAt: r.starts_at, endsAt: r.ends_at, status: r.status, price: Number(r.price), note: r.note,
  source: r.source, createdBy: r.created_by, createdAt: r.created_at, updatedAt: r.updated_at,
  staffName: r.staff_name, serviceName: r.service_name, clientName: r.client_name, clientPhone: r.client_phone,
});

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
  return (await db.all(`SELECT staff_id, starts_at, ends_at FROM appointments
                        WHERE salon_id = ? AND status <> 'cancelled' AND starts_at < ? AND ends_at > ?`,
    [salonId, to, from])).map((r) => ({ staffId: r.staff_id, startsAt: r.starts_at, endsAt: r.ends_at }));
}

/** Есть ли у мастера живая запись, пересекающая [startsAt, endsAt). Вызывать внутри транзакции. */
async function hasClash(t, staffId, startsAt, endsAt, excludeId = null) {
  let sql = `SELECT id FROM appointments WHERE staff_id = ? AND status <> 'cancelled'
             AND starts_at < ? AND ends_at > ?`;
  const params = [staffId, endsAt, startsAt];
  if (excludeId) { sql += ' AND id <> ?'; params.push(excludeId); }
  return !!(await t.get(sql, params));
}

/**
 * Создание записи с защитой от двойной записи: транзакция, в PostgreSQL ещё и блокировка
 * строки мастера (FOR UPDATE), чтобы два одновременных запроса не прошли проверку оба.
 * В SQLite писатель всегда один (BEGIN IMMEDIATE).
 */
export async function createAppointment(salonId, a) {
  const id = await db.tx(async (t) => {
    if (t.kind === 'postgres') await t.run('SELECT id FROM staff WHERE id = ? FOR UPDATE', [a.staffId]);
    if (await hasClash(t, a.staffId, a.startsAt, a.endsAt)) throw new ConflictError();
    const client = a.clientId
      ? { id: a.clientId }
      : await findOrCreateClient(salonId, { name: a.clientName, phone: a.clientPhone || '' }, t);
    const apptId = makeId('ap');
    const ts = now();
    await t.run(`INSERT INTO appointments (id, salon_id, staff_id, service_id, client_id, starts_at, ends_at,
                   status, price, note, source, created_by, created_at, updated_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'booked', ?, ?, ?, ?, ?, ?)`,
      [apptId, salonId, a.staffId, a.serviceId, client.id, a.startsAt, a.endsAt,
        a.price || 0, a.note || '', a.source || 'app', a.createdBy || null, ts, ts]);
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
    || (cur.status === 'cancelled' && n.status !== 'cancelled');
  await db.tx(async (t) => {
    if (timeChanged && n.status !== 'cancelled') {
      if (t.kind === 'postgres') await t.run('SELECT id FROM staff WHERE id = ? FOR UPDATE', [n.staffId]);
      if (await hasClash(t, n.staffId, n.startsAt, n.endsAt, id)) throw new ConflictError();
    }
    await t.run(`UPDATE appointments SET staff_id = ?, service_id = ?, starts_at = ?, ends_at = ?, status = ?,
                   price = ?, note = ?, updated_at = ? WHERE id = ?`,
      [n.staffId, n.serviceId, n.startsAt, n.endsAt, n.status, n.price, n.note, now(), id]);
  }).catch(rethrowUnique);
  return getAppointment(salonId, id);
}

/** Уникальный индекс сработал (тот же старт у мастера) — это тоже «занято», а не 500. */
function rethrowUnique(e) {
  if (/UNIQUE|unique|23505/.test(String(e?.message || e?.code))) throw new ConflictError();
  throw e;
}
