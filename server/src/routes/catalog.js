// @ts-check
/* Справочники: мастера (с графиком и выходными) и услуги. Смотреть могут все роли,
   менять — владелец и администратор. */

import { Router } from 'express';
import { validate, ok } from '../../../contracts/index.js';
import * as repo from '../repo.js';
import { requireAuth, requireRole, httpError } from '../auth.js';
import { isValidDay, addDays, todayIn } from '../tz.js';
import { config } from '../config.js';

/** Бесплатный тариф: не больше config.freeMaxStaff работающих мастеров. */
async function assertStaffLimit(salonId, excludeId = null) {
  const salon = await repo.getSalon(salonId);
  if (salon.plan !== 'free') return;
  const n = await repo.countActiveStaff(salonId);
  const cur = excludeId ? await repo.getStaff(salonId, excludeId) : null;
  const active = n - (cur?.active ? 1 : 0);
  if (active >= config.freeMaxStaff) {
    throw httpError(402, `на бесплатном тарифе — ${config.freeMaxStaff} работающий мастер; для большего нужен тариф Про`);
  }
}

export const catalogRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const editors = requireRole('owner', 'admin');

function check(schema, body) {
  const problems = validate(schema, body || {});
  if (problems.length) throw httpError(400, problems.join('; '));
}

catalogRouter.use(requireAuth);

/** Кабинет из тела запроса: '' — без кабинета; иначе обязан быть в этом салоне. */
async function checkRoom(salonId, roomId) {
  if (roomId === undefined || roomId === '') return;
  const room = await repo.getRoom(salonId, roomId);
  if (!room || !room.active) throw httpError(404, 'кабинет не найден');
}

// ───────── Кабинеты

catalogRouter.get('/rooms', wrap(async (req, res) => {
  res.json(ok(await repo.listRooms(req.user.salonId, { includeInactive: req.query.all === '1' })));
}));

catalogRouter.post('/rooms', editors, wrap(async (req, res) => {
  check('room', req.body);
  res.status(201).json(ok(await repo.createRoom(req.user.salonId, { ...req.body, name: req.body.name.trim() })));
}));

catalogRouter.patch('/rooms/:id', editors, wrap(async (req, res) => {
  const body = { ...(req.body || {}) };
  if (body.name !== undefined) body.name = String(body.name).trim();
  const problems = validate('room', { name: 'x', ...body });
  if (problems.length) throw httpError(400, problems.join('; '));
  const r = await repo.updateRoom(req.user.salonId, req.params.id, body);
  if (!r) throw httpError(404, 'кабинет не найден');
  res.json(ok(r));
}));

// ───────── Мастера

catalogRouter.get('/staff', wrap(async (req, res) => {
  const includeInactive = req.query.all === '1';
  const list = await repo.listStaff(req.user.salonId, { includeInactive });
  // График сразу в списке: страница мастеров и форма записи обходятся одним запросом.
  for (const s of list) s.schedule = await repo.getSchedule(s.id);
  res.json(ok(list));
}));

catalogRouter.post('/staff', editors, wrap(async (req, res) => {
  check('staff', req.body);
  await checkRoom(req.user.salonId, req.body.roomId);
  if (req.body.active !== false) await assertStaffLimit(req.user.salonId);
  res.status(201).json(ok(await repo.createStaff(req.user.salonId, { ...req.body, name: req.body.name.trim() })));
}));

catalogRouter.get('/staff/:id', wrap(async (req, res) => {
  const s = await repo.getStaff(req.user.salonId, req.params.id);
  if (!s) throw httpError(404, 'мастер не найден');
  res.json(ok({ ...s, schedule: await repo.getSchedule(s.id) }));
}));

catalogRouter.patch('/staff/:id', editors, wrap(async (req, res) => {
  const body = { ...(req.body || {}) };
  if (body.name !== undefined) body.name = String(body.name).trim();
  const problems = validate('staff', { name: 'x', ...body });   // name в patch необязателен
  if (problems.length) throw httpError(400, problems.join('; '));
  await checkRoom(req.user.salonId, body.roomId);
  if (body.active === true) await assertStaffLimit(req.user.salonId, req.params.id);
  const s = await repo.updateStaff(req.user.salonId, req.params.id, body);
  if (!s) throw httpError(404, 'мастер не найден');
  res.json(ok(s));
}));

/** Недельный график целиком: { days: [{ weekday 0–6, startMin, endMin }] }. */
catalogRouter.put('/staff/:id/schedule', editors, wrap(async (req, res) => {
  check('schedule', req.body);
  if (!(await repo.getStaff(req.user.salonId, req.params.id))) throw httpError(404, 'мастер не найден');
  const seen = new Set();
  const days = [];
  for (const d of req.body.days) {
    const wd = Number(d?.weekday), a = Number(d?.startMin), b = Number(d?.endMin);
    if (!Number.isInteger(wd) || wd < 0 || wd > 6) throw httpError(400, 'weekday: от 0 до 6');
    if (seen.has(wd)) throw httpError(400, `weekday ${wd} повторяется`);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b > 1440 || a >= b) {
      throw httpError(400, 'startMin/endMin: минуты от 0 до 1440, начало раньше конца');
    }
    seen.add(wd);
    days.push({ weekday: wd, startMin: a, endMin: b });
  }
  res.json(ok(await repo.setSchedule(req.params.id, days)));
}));

catalogRouter.get('/staff/:id/days-off', wrap(async (req, res) => {
  const staff = await repo.getStaff(req.user.salonId, req.params.id);
  if (!staff) throw httpError(404, 'мастер не найден');
  const salon = await repo.getSalon(req.user.salonId);
  const from = isValidDay(req.query.from) ? String(req.query.from) : todayIn(salon.tz);
  const to = isValidDay(req.query.to) ? String(req.query.to) : addDays(from, 90);
  res.json(ok(await repo.listDaysOff(staff.id, from, to)));
}));

catalogRouter.post('/staff/:id/days-off', editors, wrap(async (req, res) => {
  check('dayOff', req.body);
  if (!isValidDay(req.body.day)) throw httpError(400, 'day: нужна дата ГГГГ-ММ-ДД');
  if (!(await repo.getStaff(req.user.salonId, req.params.id))) throw httpError(404, 'мастер не найден');
  res.status(201).json(ok(await repo.setDayOff(req.params.id, req.body.day, req.body.reason || '')));
}));

catalogRouter.delete('/staff/:id/days-off/:day', editors, wrap(async (req, res) => {
  if (!(await repo.getStaff(req.user.salonId, req.params.id))) throw httpError(404, 'мастер не найден');
  if (!(await repo.removeDayOff(req.params.id, req.params.day))) throw httpError(404, 'выходной не найден');
  res.json(ok({ day: req.params.day }));
}));

// ───────── Услуги

catalogRouter.get('/services', wrap(async (req, res) => {
  res.json(ok(await repo.listServices(req.user.salonId, { includeInactive: req.query.all === '1' })));
}));

catalogRouter.post('/services', editors, wrap(async (req, res) => {
  check('service', req.body);
  res.status(201).json(ok(await repo.createService(req.user.salonId, { ...req.body, name: req.body.name.trim() })));
}));

catalogRouter.patch('/services/:id', editors, wrap(async (req, res) => {
  const body = { ...(req.body || {}) };
  if (body.name !== undefined) body.name = String(body.name).trim();
  const problems = validate('service', { name: 'x', durationMin: 30, ...body });
  if (problems.length) throw httpError(400, problems.join('; '));
  const s = await repo.updateService(req.user.salonId, req.params.id, body);
  if (!s) throw httpError(404, 'услуга не найдена');
  res.json(ok(s));
}));
