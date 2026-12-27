// @ts-check
/* Общее для тестов API: поднять сервер на свободном порту со своей SQLite-базой,
   ходить в него через fetch, в конце закрыть и удалить файл базы. */

import { rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** На какой базе идут тесты: 'postgres' (CI, TEST_DATABASE_URL) или 'sqlite'. */
export const DB_KIND = process.env.TEST_DATABASE_URL ? 'postgres' : 'sqlite';

/** Поднимает приложение. name — имя файла теста, чтобы базы разных файлов не пересекались. */
export async function boot(name) {
  const dbFile = path.join(here, `test-${name}.sqlite`);
  const files = [dbFile, `${dbFile}-shm`, `${dbFile}-wal`];
  for (const f of files) rmSync(f, { force: true });

  // Переменные окружения выставляем ДО импорта: config читается на импорте.
  // По умолчанию тесты идут на своей SQLite. Если задан TEST_DATABASE_URL (так делает CI) — на
  // настоящем PostgreSQL: перед каждым файлом тестов схема сносится и создаётся заново.
  process.env.REGISTER_MAX_PER_HOUR ||= '1000';   // тесты заводят много салонов с одного адреса
  const pgUrl = process.env.TEST_DATABASE_URL || '';
  process.env.SQLITE_PATH = dbFile;
  if (pgUrl) process.env.DATABASE_URL = pgUrl; else delete process.env.DATABASE_URL;

  const db = await import('../src/db.js');
  if (pgUrl) await db.exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await db.initSchema();
  const { createApp } = await import('../src/server.js');
  const server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${/** @type {any} */ (server.address()).port}`;

  /** @returns {Promise<{status:number, body:any}>} */
  const api = async (method, p, body = undefined, token = '') => {
    const res = await fetch(base + p, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  };

  const close = async () => {
    await new Promise((r) => server.close(r));
    await db.close();   // пока файл открыт, Windows не даст его удалить
    for (const f of files) rmSync(f, { force: true });
  };

  return { base, api, close };
}

let phoneSeq = 100;
/** Уникальный таджикский номер для каждого вызова. */
export const nextPhone = () => `+99290${String(phoneSeq++).padStart(7, '0')}`;

/** Регистрирует салон, возвращает { token, user, salon, phone, password }. */
export async function registerSalon(api, overrides = {}) {
  const phone = overrides.phone || nextPhone();
  const password = overrides.password || 'secret123';
  const { status, body } = await api('POST', '/api/auth/register', {
    salonName: overrides.salonName || 'Тестовый салон',
    name: overrides.name || 'Владелец',
    phone, password,
  });
  if (status !== 201) throw new Error(`регистрация не удалась: ${status} ${JSON.stringify(body)}`);
  return { ...body.data, phone, password };
}

/** Салон на тарифе Про с одним мастером (пн–сб 09:00–18:00) и одной услугой на 60 минут. */
export async function seedSalon(api) {
  const reg = await registerSalon(api);
  const t = reg.token;
  // Тесты заводят по нескольку мастеров и рассылки — бесплатный тариф этого не позволяет.
  await (await import('../src/repo.js')).setSalonPlan(reg.salon.id, 'pro');
  const staff = (await api('POST', '/api/staff', { name: 'Мастер Анна', color: '#f472b6' }, t)).body.data;
  await api('PUT', `/api/staff/${staff.id}/schedule`, {
    days: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMin: 9 * 60, endMin: 18 * 60 })),
  }, t);
  const service = (await api('POST', '/api/services', { name: 'Стрижка', durationMin: 60, price: 100 }, t)).body.data;
  return { ...reg, token: t, staff, service };
}

/** Ближайший день недели wd (0–6) не раньше, чем через 30 дней: тесты не зависят от «сегодня». */
export function futureDay(wd) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + 30);
  while (d.getUTCDay() !== wd) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
