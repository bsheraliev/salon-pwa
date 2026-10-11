// @ts-check
/* Рассылки: владелец и администратор. Получатели фиксируются при создании, отправляет
   планировщик (mailings.js); статус и счётчики видны в списке. */

import { Router } from 'express';
import { validate, ok } from '../../../contracts/index.js';
import * as repo from '../repo.js';
import { requireAuth, requireRole, httpError } from '../auth.js';
import { normalizeSegment, clientsForSegment } from '../segments.js';
import { config } from '../config.js';

export const mailingsRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

mailingsRouter.use(requireAuth, requireRole('owner', 'admin'));

mailingsRouter.get('/mailings', wrap(async (req, res) => {
  res.json(ok({ gapDays: config.mailingGapDays, list: await repo.listMailings(req.user.salonId) }));
}));

/** Сколько клиентов получит рассылку по сегменту прямо сейчас. */
mailingsRouter.post('/mailings/preview', wrap(async (req, res) => {
  const { segment, error } = normalizeSegment(req.body?.segment);
  if (error) throw httpError(400, error);
  const salon = await repo.getSalon(req.user.salonId);
  const clients = await clientsForSegment(salon.id, segment, salon);
  res.json(ok({ count: clients.length, sample: clients.slice(0, 5).map((c) => c.name) }));
}));

mailingsRouter.post('/mailings', wrap(async (req, res) => {
  const problems = validate('mailing', req.body || {});
  if (problems.length) throw httpError(400, problems.join('; '));
  if ((await repo.getSalon(req.user.salonId)).plan === 'free') throw httpError(402, 'рассылки доступны на тарифе Про');
  const { segment, error } = normalizeSegment(req.body.segment);
  if (error) throw httpError(400, error);
  if (segment.type === 'service' && !(await repo.getService(req.user.salonId, segment.serviceId))) throw httpError(404, 'услуга не найдена');

  let scheduledAt = new Date().toISOString();
  if (req.body.scheduledAt) {
    const t = Date.parse(req.body.scheduledAt);
    if (!Number.isFinite(t)) throw httpError(400, 'scheduledAt: нужна дата-время ISO 8601');
    scheduledAt = new Date(Math.max(t, Date.now())).toISOString();
  }
  const salon = await repo.getSalon(req.user.salonId);
  const clients = await clientsForSegment(salon.id, segment, salon);
  if (!clients.length) throw httpError(400, 'в сегменте нет ни одного клиента с Telegram');
  const m = await repo.createMailing(salon.id, {
    title: req.body.title.trim(), text: req.body.text.trim(), segment, scheduledAt, createdBy: req.user.id,
  }, clients.map((c) => c.id));
  res.status(201).json(ok(m));
}));

mailingsRouter.get('/mailings/:id', wrap(async (req, res) => {
  const m = await repo.getMailing(req.user.salonId, req.params.id);
  if (!m) throw httpError(404, 'рассылка не найдена');
  res.json(ok({ ...m, items: await repo.listItems(m.id) }));
}));

/** Отменить можно, пока не ушло всё: оставшиеся получатели не получат ничего. */
mailingsRouter.post('/mailings/:id/cancel', wrap(async (req, res) => {
  const m = await repo.getMailing(req.user.salonId, req.params.id);
  if (!m) throw httpError(404, 'рассылка не найдена');
  if (m.status === 'done' || m.status === 'cancelled') throw httpError(400, 'рассылка уже завершена');
  await repo.setMailingStatus(m.id, 'cancelled', new Date().toISOString());
  res.json(ok(await repo.getMailing(req.user.salonId, m.id)));
}));
