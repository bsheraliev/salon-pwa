// @ts-check
/* Единственное место, где читается окружение. Дальше по коду — только импорт отсюда. */

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const botToken = process.env.BOT_TOKEN || '';

export const config = {
  port: Number(process.env.PORT) || 8210,
  corsOrigin: process.env.CORS_ORIGIN || '*',

  // Пусто → SQLite-файл в папке server/ (не зависит от того, откуда запущен процесс).
  // Задано → PostgreSQL.
  databaseUrl: process.env.DATABASE_URL || '',
  sqlitePath: process.env.SQLITE_PATH || path.join(serverDir, 'data.sqlite'),

  sessionDays: Number(process.env.SESSION_DAYS) || 30,

  // Защита входа от перебора: столько неудач подряд по одному телефону — и блокировка на 15 минут.
  loginMaxAttempts: Number(process.env.LOGIN_MAX_ATTEMPTS) || 5,
  loginBlockMin: Number(process.env.LOGIN_BLOCK_MIN) || 15,

  // Рассылки: не чаще одного сообщения клиенту за столько дней (напоминания о записи не в счёт).
  mailingGapDays: Number(process.env.MAILING_GAP_DAYS) || 7,

  // Тарифы: бесплатный — столько активных мастеров и без рассылок.
  freeMaxStaff: Number(process.env.FREE_MAX_STAFF) || 1,
  // Токен владельца сервиса для /api/admin (список салонов, смена тарифа). Пусто — раздел выключен.
  adminToken: process.env.ADMIN_TOKEN || '',

  // Папка PWA, которую сервер отдаёт как статику (один сервис на Render = и API, и приложение).
  webappDir: path.resolve(serverDir, '..', 'webapp'),

  // Telegram-бот записи. Токен — от @BotFather, вводит владелец в панели Render. Публичный адрес
  // Render подставляет сам (RENDER_EXTERNAL_URL); без него webhook не ставится — бот молчит.
  botToken,
  publicUrl: process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '',
  // Секрет, по которому webhook отличает Telegram от посторонних. Выводится из токена,
  // если не задан отдельно.
  botWebhookSecret: process.env.BOT_WEBHOOK_SECRET
    || (botToken ? crypto.createHash('sha256').update(botToken).digest('hex').slice(0, 40) : ''),
};
