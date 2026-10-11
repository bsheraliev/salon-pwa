// @ts-check
/* Тонкий клиент Telegram Bot API: один общий бот на всех (салон — по ссылке ?start=<slug>).
   Сеть подменяется в тестах через useFetch(). Ошибки Telegram не роняют сервер — пишем в лог. */

import { config } from './config.js';

let fetchImpl = (url, init) => globalThis.fetch(url, init);
/** Подменить транспорт (тесты). */
export function useFetch(fn) { fetchImpl = fn; }

export const botConfigured = () => !!config.botToken;

/** @type {{id?:number, username?:string}|null} */
let me = null;
export const botUsername = () => me?.username || '';

export async function call(method, payload = {}) {
  if (!config.botToken) return { ok: false, description: 'бот не настроен' };
  try {
    const res = await fetchImpl(`https://api.telegram.org/bot${config.botToken}/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (!json?.ok) console.warn(`[tg] ${method}: ${json?.description || `HTTP ${res.status}`}`);
    return json || { ok: false, description: `HTTP ${res.status}` };
  } catch (e) {
    console.warn(`[tg] ${method}: ${e.message}`);
    return { ok: false, description: e.message };
  }
}

export const sendMessage = (chatId, text, extra = {}) =>
  call('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', ...extra });
export const editMessage = (chatId, messageId, text, extra = {}) =>
  call('editMessageText', { chat_id: chatId, message_id: messageId, text, parse_mode: 'HTML', ...extra });
export const answerCallback = (id, text = '') =>
  call('answerCallbackQuery', { callback_query_id: id, ...(text ? { text } : {}) });

export async function getMe() {
  const r = await call('getMe');
  if (r.ok) me = r.result;
  return me;
}

/** Ставит webhook на публичный адрес сервера. Без PUBLIC_URL (RENDER_EXTERNAL_URL) — пропуск. */
export async function setupWebhook() {
  if (!config.botToken || !config.publicUrl) return false;
  const r = await call('setWebhook', {
    url: `${config.publicUrl.replace(/\/$/, '')}/api/telegram/webhook`,
    secret_token: config.botWebhookSecret,
    allowed_updates: ['message', 'callback_query'],
  });
  return !!r.ok;
}

/** Инлайн-клавиатура: массив рядов кнопок. */
export const inline = (rows) => ({ reply_markup: { inline_keyboard: rows } });
export const btn = (text, data) => ({ text, callback_data: data });
/** Экранирование для parse_mode=HTML. */
export const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
