// @ts-check
/* Единственное место, где читается окружение. Дальше по коду — только импорт отсюда. */

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const botToken = process.env.BOT_TOKEN || '';

export const config = {
  port: Number(process.env.PORT) || 8210,
  // Приложение живёт на том же адресе, что и API, поэтому другим сайтам доступ не объявляем. Адрес нужен,
  // только если PWA переедет на свой домен. '*' из старых настроек считаем пустым значением.
  corsOrigin: process.env.CORS_ORIGIN === '*' ? '' : (process.env.CORS_ORIGIN || ''),
  onRender: !!process.env.RENDER,      // Render задаёт сам; от этого зависят HSTS и адрес посетителя

  // Пусто → SQLite-файл в папке server/ (не зависит от того, откуда запущен процесс).
  // Задано → PostgreSQL.
  databaseUrl: process.env.DATABASE_URL || '',
  sqlitePath: process.env.SQLITE_PATH || path.join(serverDir, 'data.sqlite'),

  sessionDays: Number(process.env.SESSION_DAYS) || 30,

  // Защита входа от перебора: столько неудач подряд по одному телефону — и блокировка на 15 минут.
  loginMaxAttempts: Number(process.env.LOGIN_MAX_ATTEMPTS) || 5,
  loginBlockMin: Number(process.env.LOGIN_BLOCK_MIN) || 15,

  // Новых салонов с одного адреса в час: регистрация открыта всем.
  registerMaxPerHour: Number(process.env.REGISTER_MAX_PER_HOUR) || 10,
  // Сколько будущих записей клиент может сделать себе сам (бот и приложение клиента).
  maxUpcoming: Number(process.env.MAX_UPCOMING) || 10,

  // Как часто проверять напоминания и рассылки, минут. Реже — база дольше спит (лимит Neon).
  tickMinutes: Math.max(1, Number(process.env.TICK_MINUTES) || 15),

  // Рассылки: не чаще одного сообщения клиенту за столько дней (напоминания о записи не в счёт).
  mailingGapDays: Number(process.env.MAILING_GAP_DAYS) || 7,

  // Тарифы: бесплатный — столько активных мастеров и без рассылок.
  freeMaxStaff: Number(process.env.FREE_MAX_STAFF) || 1,
  // Токен владельца сервиса для /api/admin (список салонов, смена тарифа). Пусто — раздел выключен.
  adminToken: process.env.ADMIN_TOKEN || '',

  // Оплата тарифа «Про». Провайдер: '' (выключено, по умолчанию) | alif | dev (только локально).
  // Цена за месяц в сомони — решение владельца сервиса; без неё оплата не включается.
  paymentProvider: (process.env.PAYMENT_PROVIDER || '').toLowerCase(),
  proPriceTjs: Math.max(0, Math.floor(Number(process.env.PRO_PRICE_TJS) || 0)),
  alifToken: process.env.ALIF_TOKEN || '',
  alifSecret: process.env.ALIF_SECRET || '',
  alifApiBase: process.env.ALIF_API_BASE || 'https://api.alifpay.uz/v2',
  alifCheckoutPath: process.env.ALIF_CHECKOUT_PATH || '/checkout',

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
