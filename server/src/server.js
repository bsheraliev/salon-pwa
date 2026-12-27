// @ts-check
/* Сборка приложения: API под /api, PWA — статикой из ../webapp. Роуты тонкие (routes/*),
   данные — repo.js, правила времени — tz.js и slots.js. */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config } from './config.js';
import * as db from './db.js';
import * as repo from './repo.js';
import { ok, fail, API_VERSION } from '../../contracts/index.js';
import { authRouter } from './routes/auth.js';
import { salonRouter } from './routes/salon.js';
import { catalogRouter } from './routes/catalog.js';
import { bookingRouter } from './routes/booking.js';
import { telegramRouter } from './routes/telegram.js';
import { mailingsRouter } from './routes/mailings.js';
import { reportsRouter } from './routes/reports.js';
import { adminRouter } from './routes/admin.js';
import { clientRouter } from './routes/client.js';
import { filesRouter } from './routes/files.js';
import { billingRouter, webhooksRouter } from './routes/billing.js';
import { requireAuth } from './auth.js';
import * as tg from './telegram.js';
import { tickReminders, tickRecalls } from './reminders.js';
import { tickMailings } from './mailings.js';

/** Что странице разрешено загружать. Скрипты — свои и SDK Telegram; встраивать — только Telegram. */
const csp = ({ script = '', style = '', font = '' } = {}) => [
  "default-src 'self'", `script-src 'self' https://telegram.org${script}`, `style-src 'self' 'unsafe-inline'${style}`,
  "img-src 'self' data: blob:", `font-src 'self'${font}`, "connect-src 'self'", "object-src 'none'",
  "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self' https://web.telegram.org",
].join('; ');
const CSP = csp();
// Проводник собран одним файлом: скрипт внутри страницы и шрифты Google. Данных салона на ней нет.
const CSP_GUIDE = csp({ script: " 'unsafe-inline'", style: ' https://fonts.googleapis.com', font: ' https://fonts.gstatic.com' });

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('Content-Security-Policy', req.path === '/guide.html' ? CSP_GUIDE : CSP);
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (config.onRender) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  // Сырое тело нужно вебхуку оплаты: подпись провайдера считается по байтам, а не по разобранному JSON.
  // Загрузка снимка — единственный большой запрос: свой предел, до общего разбора JSON.
  app.post('/api/clients/:id/files', requireAuth, express.json({ limit: '5mb' }));   // вход — до чтения 5 МБ
  app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { /** @type {any} */ (req).rawBody = buf.toString('utf8'); } }));

  // CORS вручную: одна политика, без лишней зависимости. Нужен, если PWA живёт на другом домене.
  app.use('/api', (req, res, next) => {
    if (config.corsOrigin) {
      res.set('Access-Control-Allow-Origin', config.corsOrigin);
      res.set('Access-Control-Allow-Headers', 'content-type, authorization');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS');
    }
    res.set('Cache-Control', 'no-store');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Хостинг дёргает этот адрес постоянно, пока сервис не спит. Поэтому базу он не трогает —
  // иначе бесплатная база Neon никогда не уснёт и сожжёт месячный лимит. Проверка с базой: ?deep=1.
  app.get('/api/health', async (req, res) => {
    let dbState = db.kind;
    if (req.query.deep === '1') {
      try { await db.ping(); } catch { dbState = `${db.kind} (недоступна)`; }
    }
    res.json(ok({ db: dbState, api: API_VERSION, time: new Date().toISOString() }));
  });

  app.use('/api/auth', authRouter);
  app.use('/api/telegram', telegramRouter);
  app.use('/api/admin', adminRouter);          // до защищённых роутеров: у него свой токен, не сеанс
  app.use('/api/client', clientRouter);        // приложение клиента в Telegram: вход по подписи initData
  app.use('/api/webhooks', webhooksRouter);    // вебхуки оплаты: вход по подписи провайдера
  app.use('/api', salonRouter);
  app.use('/api', catalogRouter);
  app.use('/api', bookingRouter);
  app.use('/api', filesRouter);
  app.use('/api', mailingsRouter);
  app.use('/api', reportsRouter);
  app.use('/api', billingRouter);
  app.use('/api', (_req, res) => res.status(404).json(fail('нет такого маршрута')));

  // PWA. Оболочку кэширует service worker, поэтому с сервера — без долгого кэша.
  app.use(express.static(config.webappDir, { etag: true, setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));
  app.use('/contracts', express.static(path.resolve(config.webappDir, '..', 'contracts'),
    { setHeaders: (res) => res.set('Cache-Control', 'no-cache') }));

  // Ошибки: свои — с их статусом, чужие — 500 и в лог. Битый JSON от express.json — 400.
  app.use((err, _req, res, _next) => {
    // PostgreSQL не принял само значение: нулевой байт в тексте (22021), не число (22P02), число вне границ (22003).
    if (['22021', '22P02', '22003'].includes(err.code)) {
      console.warn('[api] база не приняла значение:', err.code, err.message);
      return res.status(400).json(fail('недопустимое значение'));
    }
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error('[api]', err);
    // Текст ошибок 5xx наружу не отдаём, кроме написанных для пользователя (expose: true).
    res.status(status).json(fail(status >= 500 && !err.expose ? 'внутренняя ошибка сервера' : err.message));
  });

  return app;
}

// Запускаемся только при прямом вызове — при импорте из тестов слушать порт не нужно.
const isMain = !!process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  // Мониторинг на минималках: любая необработанная ошибка — в лог Render, а не тихая смерть.
  process.on('unhandledRejection', (e) => console.error('[unhandled]', e));
  process.on('uncaughtException', (e) => { console.error('[uncaught]', e); process.exit(1); });
  await db.initSchema();
  await repo.purgeSessions();
  await repo.ensureSlugs();
  if (tg.botConfigured()) {
    const me = await tg.getMe();
    const hooked = await tg.setupWebhook();
    console.log(`[bot] @${me?.username || '?'} · webhook: ${hooked ? config.publicUrl : 'не поставлен (нет PUBLIC_URL)'}`);
    // Напоминания и рассылки проверяются редко, чтобы база успевала засыпать между проверками,
    // и сразу после старта: на бесплатном хостинге старт = сервис проснулся от первого запроса.
    const tick = () => tickReminders()
      .then(() => tickRecalls())
      .then(() => tickMailings())
      .catch((e) => console.error('[tick]', e));
    setTimeout(tick, 5_000);
    setInterval(tick, config.tickMinutes * 60_000);
  } else {
    console.log('[bot] не настроен (нет BOT_TOKEN) — запись только через приложение');
  }
  createApp().listen(config.port, () => {
    console.log(`[api] http://localhost:${config.port} · БД: ${db.kind} · PWA: ${config.webappDir}`);
  });
}
