// @ts-check
/* Раздел владельца сервиса (не салона): список салонов и смена тарифа. Доступ — по ADMIN_TOKEN
   из окружения Render; без токена раздел выключен. Интерфейса нет — curl или браузер. */

import { Router } from 'express';
import { ok, fail, PLANS } from '../../../contracts/index.js';
import { config } from '../config.js';
import * as repo from '../repo.js';
import { httpError } from '../auth.js';

export const adminRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

adminRouter.use((req, res, next) => {
  if (!config.adminToken) return res.status(404).json(fail('раздел выключен'));
  const given = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || req.query.token;
  if (given !== config.adminToken) return res.status(403).json(fail('нет доступа'));
  next();
});

adminRouter.get('/salons', wrap(async (_req, res) => {
  res.json(ok(await repo.listSalonsAdmin()));
}));

adminRouter.post('/salons/:id/plan', wrap(async (req, res) => {
  const plan = String(req.body?.plan || '');
  if (!PLANS.includes(plan)) throw httpError(400, `plan: ${PLANS.join(' | ')}`);
  if (!(await repo.getSalon(req.params.id))) throw httpError(404, 'салон не найден');
  await repo.setSalonPlan(req.params.id, plan);
  res.json(ok(await repo.getSalon(req.params.id)));
}));
