// @ts-check
/* Единственное место, где читается окружение. Дальше по коду — только импорт отсюда. */

import { fileURLToPath } from 'node:url';
import path from 'node:path';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const config = {
  port: Number(process.env.PORT) || 8210,
  corsOrigin: process.env.CORS_ORIGIN || '*',

  // Пусто → SQLite-файл в папке server/ (не зависит от того, откуда запущен процесс).
  // Задано → PostgreSQL.
  databaseUrl: process.env.DATABASE_URL || '',
  sqlitePath: process.env.SQLITE_PATH || path.join(serverDir, 'data.sqlite'),

  sessionDays: Number(process.env.SESSION_DAYS) || 30,

  // Папка PWA, которую сервер отдаёт как статику (один сервис на Render = и API, и приложение).
  webappDir: path.resolve(serverDir, '..', 'webapp'),
};
