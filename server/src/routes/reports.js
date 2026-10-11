// @ts-check
/* Отчёты салона (владелец и администратор) и резервная копия (владелец). */

import { Router } from 'express';
import { ok } from '../../../contracts/index.js';
import * as repo from '../repo.js';
import { requireAuth, requireRole, httpError } from '../auth.js';
import { isValidDay, todayIn, addDays } from '../tz.js';
import { buildReport } from '../reports.js';

export const reportsRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

reportsRouter.use(requireAuth);

/** ?from=ГГГГ-ММ-ДД&to=ГГГГ-ММ-ДД (включительно); без параметров — последние 30 дней. */
reportsRouter.get('/reports', requireRole('owner', 'admin'), wrap(async (req, res) => {
  const salon = await repo.getSalon(req.user.salonId);
  const to = isValidDay(req.query.to) ? String(req.query.to) : todayIn(salon.tz);
  const from = isValidDay(req.query.from) ? String(req.query.from) : addDays(to, -29);
  if (from > to) throw httpError(400, 'from позже to');
  if (addDays(from, 366) < to) throw httpError(400, 'период не длиннее года');
  res.json(ok(await buildReport(salon, from, to)));
}));

/** Резервная копия: всё содержимое салона одним JSON. Только владелец — там телефоны клиентов. */
reportsRouter.get('/salon/export', requireRole('owner'), wrap(async (req, res) => {
  const data = await repo.exportSalon(req.user.salonId);
  res.set('Content-Disposition', `attachment; filename="salon-${data.salon.slug || 'export'}-${data.exportedAt.slice(0, 10)}.json"`);
  res.json(ok(data));
}));
