// @ts-check
/* SQLite для разработки и тестов. Встроенный `node:sqlite` (Node 22.13+): без нативной сборки
   и без единой зависимости. Интерфейс тот же, что у db.pg.js: all / get / run / exec / tx. */

import { createRequire } from 'node:module';
import { config } from './config.js';

// Через createRequire, а не import: Vite под Vitest ещё не знает про встроенный модуль.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');

const db = new DatabaseSync(config.sqlitePath);
db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');
db.exec('PRAGMA busy_timeout = 5000');

export const kind = 'sqlite';

/** node:sqlite не принимает undefined и boolean — приводим к NULL и 0/1. */
const norm = (params) => params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
/** Строки приходят объектами без прототипа — делаем обычные, чтобы spread и JSON вели себя привычно. */
const plain = (r) => ({ ...r });

export async function all(sql, params = []) {
  return db.prepare(sql).all(...norm(params)).map(plain);
}

export async function get(sql, params = []) {
  const r = db.prepare(sql).get(...norm(params));
  return r ? plain(r) : null;
}

export async function run(sql, params = []) {
  const r = db.prepare(sql).run(...norm(params));
  return { changes: Number(r.changes) };
}

export async function exec(sql) {
  db.exec(sql);
}

// Транзакции идут по очереди: соединение одно, и два запроса не должны перемешать
// свои BEGIN/COMMIT. Внутри fn допустимы только обращения к базе — без сетевых await.
let queue = Promise.resolve();
export function tx(fn) {
  const job = queue.then(async () => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const out = await fn({ all, get, run, kind });
      db.exec('COMMIT');
      return out;
    } catch (e) {
      try { db.exec('ROLLBACK'); } catch { /* уже откачено */ }
      throw e;
    }
  });
  queue = job.catch(() => {});
  return job;
}

export async function ping() {
  db.prepare('SELECT 1').get();
  return true;
}

/** Закрыть соединение. Нужно тестам: пока файл открыт, Windows не даёт его удалить. */
export async function close() {
  db.close();
}
