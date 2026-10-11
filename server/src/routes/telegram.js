// @ts-check
/* Webhook Telegram. Без входа пользователя: подлинность — по секретному заголовку,
   который мы сами задали при setWebhook. */

import { Router } from 'express';
import { ok, fail } from '../../../contracts/index.js';
import { config } from '../config.js';
import * as tg from '../telegram.js';
import { handleUpdate } from '../bot.js';

export const telegramRouter = Router();

telegramRouter.post('/webhook', async (req, res, next) => {
  if (!tg.botConfigured()) return res.status(404).json(fail('бот не настроен'));
  if ((req.headers['x-telegram-bot-api-secret-token'] || '') !== config.botWebhookSecret) {
    return res.status(403).json(fail('нет доступа'));
  }
  try {
    await handleUpdate(req.body || {});
    res.json(ok({}));
  } catch (e) {
    // Telegram повторяет доставку, пока не получит 200: ошибку сценария логируем, но отвечаем 200,
    // иначе одно битое обновление будет долбить сервер.
    console.error('[bot]', e);
    res.json(ok({ error: 'handled' }));
    void next;
  }
});
