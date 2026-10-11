// @ts-check
/* Telegram Mini App: проверка подписи initData. Telegram подписывает данные запуска токеном
   бота; сервер пересчитывает HMAC и только тогда верит, что запрос пришёл от этого пользователя.
   Алгоритм — из документации Telegram (Validating data received via the Mini App). */

import crypto from 'node:crypto';

/**
 * @param {string|undefined} initData строка вида «query_id=…&user=…&auth_date=…&hash=…»
 * @param {string} botToken
 * @param {{maxAgeSec?:number, now?:number}} [opts] подпись старше maxAgeSec не принимается
 * @returns {{user:{id:number, first_name?:string, last_name?:string, username?:string, language_code?:string}, startParam:string, authDate:number}|null}
 */
export function verifyInitData(initData, botToken, { maxAgeSec = 86400, now = Date.now() } = {}) {
  if (!initData || !botToken) return null;
  const params = new URLSearchParams(String(initData));
  const hash = params.get('hash');
  if (!hash) return null;
  params.delete('hash');

  const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const want = crypto.createHmac('sha256', secret).update(check).digest();
  const got = Buffer.from(hash, 'hex');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;

  const authDate = Number(params.get('auth_date') || 0);
  if (!authDate || now / 1000 - authDate > maxAgeSec) return null;

  let user = null;
  try { user = JSON.parse(params.get('user') || 'null'); } catch { /* не JSON — не верим */ }
  if (!user || !user.id) return null;
  return { user, startParam: params.get('start_param') || '', authDate };
}

/** Подписать данные так же, как это делает Telegram. Нужно тестам и локальной проверке. */
export function signInitData(fields, botToken) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) params.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  const check = [...params.entries()].map(([k, v]) => `${k}=${v}`).sort().join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  params.set('hash', crypto.createHmac('sha256', secret).update(check).digest('hex'));
  return params.toString();
}
