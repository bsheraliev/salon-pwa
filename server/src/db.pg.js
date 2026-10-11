// @ts-check
/* PostgreSQL для прода (Neon или Render Postgres). Тот же интерфейс, что у db.sqlite.js.
   SQL пишется с `?` — здесь он переводится в $1..$n, чтобы запросы были общими. */

import pg from 'pg';
import { config } from './config.js';

const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  // Управляемые базы требуют TLS; локальный postgres — нет.
  ssl: /localhost|127\.0\.0\.1/.test(config.databaseUrl) ? false : { rejectUnauthorized: false },
  max: 5,                      // free-план: держим пул маленьким
  idleTimeoutMillis: 30_000,
});

export const kind = 'postgres';

const convert = (sql) => { let i = 0; return sql.replace(/\?/g, () => `$${++i}`); };
const norm = (params) => params.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));

const make = (q) => ({
  kind,
  all: async (sql, params = []) => (await q(convert(sql), norm(params))).rows,
  get: async (sql, params = []) => (await q(convert(sql), norm(params))).rows[0] || null,
  run: async (sql, params = []) => ({ changes: (await q(convert(sql), norm(params))).rowCount || 0 }),
});

const base = make((sql, params) => pool.query(sql, params));
export const all = base.all;
export const get = base.get;
export const run = base.run;

export async function exec(sql) {
  await pool.query(sql);
}

export async function tx(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(make((sql, params) => client.query(sql, params)));
    await client.query('COMMIT');
    return out;
  } catch (e) {
    try { await client.query('ROLLBACK'); } catch { /* соединение могло уже отвалиться */ }
    throw e;
  } finally {
    client.release();
  }
}

export async function ping() {
  await pool.query('SELECT 1');
  return true;
}

export async function close() {
  await pool.end();
}
