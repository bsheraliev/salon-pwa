// @ts-check
/* Оплата тарифа «Про»: салон выбирает срок, уходит на страницу провайдера, провайдер сообщает
   об оплате вебхуком — тариф включается на оплаченный срок. Без провайдера или без цены раздел
   выключен, и тариф меняет владелец сервиса вручную (routes/admin.js). */

import { Router } from 'express';
import { ok, fail, PAY_MONTHS } from '../../../contracts/index.js';
import { config } from '../config.js';
import * as repo from '../repo.js';
import * as pay from '../payments.js';
import { requireAuth, requireRole, httpError } from '../auth.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ───────── Вебхуки провайдеров: без входа, подлинность — по подписи
export const webhooksRouter = Router();

webhooksRouter.post('/alif', wrap(async (req, res) => {
  const v = pay.verifyAlifWebhook(req);
  if (!v) return res.status(403).json(fail('подпись не принята'));
  const order = await repo.getOrder(v.orderRef);
  if (!order) return res.status(404).json(fail('заказ не найден'));
  if (v.amount !== null && v.amount !== order.amount) {
    console.warn(`[pay] alif: сумма ${v.amount} не совпала с заказом ${order.id} (${order.amount})`);
    return res.status(400).json(fail('сумма не совпадает с заказом'));
  }
  if (!v.paid) return res.json(ok({ status: order.status }));     // неуспех — принять к сведению, тариф не трогать
  const r = await repo.payOrder(order.id);
  if (r?.applied) console.log(`[pay] alif: заказ ${order.id} оплачен, салон ${order.salonId} на Про до ${r.until}`);
  res.json(ok({ status: 'paid' }));
}));

// ───────── Раздел салона
export const billingRouter = Router();
billingRouter.use(requireAuth);

billingRouter.get('/billing', requireRole('owner', 'admin'), wrap(async (req, res) => {
  const salon = await repo.getSalon(req.user.salonId);
  res.json(ok({
    enabled: pay.paymentsEnabled(), provider: pay.provider(), price: config.proPriceTjs, currency: 'TJS',
    months: PAY_MONTHS, plan: salon.plan, planUntil: salon.planUntil,
    orders: await repo.listOrders(salon.id, 5),
  }));
}));

billingRouter.post('/billing/checkout', requireRole('owner'), wrap(async (req, res) => {
  if (!pay.paymentsEnabled()) throw httpError(404, 'оплата не подключена');
  const months = Number(req.body?.months);
  if (!PAY_MONTHS.includes(months)) throw httpError(400, `months: ${PAY_MONTHS.join(' | ')}`);
  const order = await repo.createOrder(req.user.salonId, {
    months, amount: config.proPriceTjs * months, provider: pay.provider(), createdBy: req.user.id,
  });
  const c = await pay.createCheckout(order);
  if (c.ref) await repo.setOrderRef(order.id, c.ref);
  res.status(201).json(ok({ orderId: order.id, amount: order.amount, url: c.url, simulate: !!c.simulate }));
}));

/** Симуляция оплаты — только при PAYMENT_PROVIDER=dev на локальной SQLite. */
billingRouter.post('/billing/dev/pay/:id', requireRole('owner'), wrap(async (req, res) => {
  if (pay.provider() !== 'dev') throw httpError(404, 'нет такого маршрута');
  const order = await repo.getOrder(req.params.id);
  if (!order || order.salonId !== req.user.salonId) throw httpError(404, 'заказ не найден');
  await repo.payOrder(order.id);
  res.json(ok(await repo.getSalon(req.user.salonId)));
}));
