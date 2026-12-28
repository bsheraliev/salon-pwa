// @ts-check
/* Ограничение частоты неудачных попыток — защита входа от перебора пароля.
   Счётчики в памяти процесса: для одного инстанса на Render этого достаточно; при нескольких
   инстансах переносить в таблицу. Считаются только неудачи; успешный вход сбрасывает счётчик.
   Попытку засчитывать ДО первого await: иначе пачка одновременных запросов проходит проверку вся сразу. */

import { config } from './config.js';

/**
 * Адрес посетителя. На Render настоящий адрес кладёт Cloudflare в CF-Connecting-IP; X-Forwarded-For
 * начинается с того, что прислал сам клиент, — по нему предел обходится. Вне Render заголовкам не верим.
 * IPv6 — по первым четырём группам: внутри своей сети адрес можно менять сколько угодно.
 */
export function clientIp(req, onRender = config.onRender) {
  const ip = String((onRender && req.headers['cf-connecting-ip']) || req.ip || '').trim();
  return ip.includes('.') || !ip.includes(':') ? ip : ip.split(':').slice(0, 4).join(':');
}

/**
 * @param {{max?:number, windowMs?:number, blockMs?:number}} [opts]
 *   max — сколько неудач подряд допустимо в окне; после этого ключ блокируется на blockMs.
 */
export function makeLimiter({ max = 5, windowMs = 15 * 60_000, blockMs = 15 * 60_000 } = {}) {
  /** @type {Map<string, {count:number, first:number, blockedUntil:number}>} */
  const hits = new Map();
  let lastSweep = Date.now();

  function sweep(now) {
    if (now - lastSweep < windowMs) return;
    lastSweep = now;
    for (const [k, b] of hits) if (now - b.first > windowMs && b.blockedUntil < now) hits.delete(k);
  }

  return {
    /** Сколько секунд ждать до следующей попытки; 0 — можно пробовать. */
    retryAfter(key, now = Date.now()) {
      const b = hits.get(key);
      return b && b.blockedUntil > now ? Math.ceil((b.blockedUntil - now) / 1000) : 0;
    },
    /** Зафиксировать неудачу. */
    fail(key, now = Date.now()) {
      sweep(now);
      let b = hits.get(key);
      if (!b || now - b.first > windowMs) b = { count: 0, first: now, blockedUntil: 0 };
      b.count++;
      if (b.count >= max) b.blockedUntil = now + blockMs;
      hits.set(key, b);
    },
    /** Попытка, засчитанная заранее, оказалась удачной: вернуть её. */
    undo(key) {
      const b = hits.get(key);
      if (b && --b.count < max) b.blockedUntil = 0;
    },
    /** Успех — счётчик обнуляется. */
    reset(key) { hits.delete(key); },
  };
}
