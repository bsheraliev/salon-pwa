// @ts-check
/* Платёжный адаптер: создать оплату у провайдера и проверить его вебхук. Только про деньги —
   включение тарифа делает repo.payOrder. Рецепт — скил payments-tj-uz (эталон Raqam/payments.js).

   Провайдер задаётся PAYMENT_PROVIDER:
     (пусто) — оплата выключена. Это значение по умолчанию: в Рақам пустая переменная означала
               «dev», и симуляция оплаты оказалась открыта на проде — здесь так нельзя.
     alif    — Таджикистан, эквайринг Alif. Нужны ALIF_TOKEN и ALIF_SECRET.
     dev     — симуляция без денег, только на локальной SQLite (при DATABASE_URL не включается). */

import crypto from 'node:crypto';
import { config } from './config.js';

let fetchImpl = (url, init) => globalThis.fetch(url, init);
/** Подменить транспорт (тесты). */
export function useFetch(fn) { fetchImpl = fn; }

/** Действующий провайдер или '' — если не настроен до конца. */
export function provider() {
  const p = config.paymentProvider;
  if (p === 'alif') return config.alifToken && config.alifSecret && config.publicUrl ? 'alif' : '';
  if (p === 'dev') return config.databaseUrl ? '' : 'dev';
  return '';
}

/** Оплата доступна салонам: есть провайдер и владелец сервиса назначил цену. */
export const paymentsEnabled = () => !!provider() && config.proPriceTjs > 0;

/**
 * Создать оплату. Возвращает ссылку, куда отправить плательщика.
 * @param {{id:string, amount:number, currency:string, months:number}} order
 * @returns {Promise<{provider:string, url:string, simulate?:boolean, ref?:string}>}
 */
export async function createCheckout(order) {
  const base = config.publicUrl.replace(/\/$/, '');
  switch (provider()) {
    case 'alif': {
      // ⚠️ [сверить с docs.alifpay.uz]: путь создания оплаты, имена полей и единицы суммы.
      // База и путь переопределяются ALIF_API_BASE / ALIF_CHECKOUT_PATH без правки кода.
      const res = await fetchImpl(`${config.alifApiBase.replace(/\/$/, '')}${config.alifCheckoutPath}`, {
        method: 'POST',
        headers: { Token: config.alifToken, 'content-type': 'application/json' },
        body: JSON.stringify({
          order_id: order.id, amount: order.amount, currency: order.currency,
          return_url: `${base}/#settings`, callback_url: `${base}/api/webhooks/alif`,
        }),
      });
      const data = await res.json().catch(() => null);
      const url = data?.url || data?.payment_url;
      if (!res.ok || !url) throw Object.assign(new Error('платёжный сервис не ответил, попробуйте позже'), { status: 502, expose: true, detail: data });
      return { provider: 'alif', url, ref: String(data.id || data.payment_id || '') };
    }
    case 'dev':
      return { provider: 'dev', url: '', simulate: true };
    default:
      throw Object.assign(new Error('оплата не подключена'), { status: 404 });
  }
}

/**
 * Проверить вебхук Alif. Подпись обязательна: base64(HMAC-SHA256(ALIF_SECRET, сырое тело)) в
 * заголовке Signature. Запрос без подписи или с неверной подписью не принимается никогда.
 * @returns {{orderRef:string, paid:boolean, amount:number|null}|null}
 */
export function verifyAlifWebhook(req) {
  if (provider() !== 'alif') return null;
  const sig = String(req.headers?.signature || '');
  const raw = typeof req.rawBody === 'string' ? req.rawBody : '';
  if (!sig || !raw) return null;
  const want = crypto.createHmac('sha256', config.alifSecret).update(raw).digest();
  const got = Buffer.from(sig, 'base64');
  if (got.length !== want.length || !crypto.timingSafeEqual(got, want)) return null;

  const b = req.body || {};
  const orderRef = b.order_id || b.data?.order_id;
  // [сверить с docs.alifpay.uz] имя поля и значение успешного статуса.
  const paid = b.status === 'ok' || b.status === 'success' || b.paid === true || b.state === 'approved';
  const amount = b.amount ?? b.data?.amount;
  return orderRef ? { orderRef: String(orderRef), paid, amount: amount === undefined || amount === null ? null : Number(amount) } : null;
}
