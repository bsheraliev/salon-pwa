// @ts-check
/* Выбор хранилища: DATABASE_URL задан → PostgreSQL, иначе → SQLite.
   Наружу один интерфейс: all / get / run / exec / tx / ping / close + initSchema. */

import { config } from './config.js';
import { migrate } from './schema.js';

const usePg = !!config.databaseUrl;
const mod = usePg ? await import('./db.pg.js') : await import('./db.sqlite.js');

export const kind  = mod.kind;
export const all   = mod.all;
export const get   = mod.get;
export const run   = mod.run;
export const exec  = mod.exec;
export const tx    = mod.tx;
export const ping  = mod.ping;
export const close = mod.close;

export async function initSchema() {
  await migrate(mod);
}

console.log(`[db] хранилище: ${kind}`);
