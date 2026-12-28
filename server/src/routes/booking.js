// @ts-check
/* Журнал: свободные слоты, записи, клиенты. Доступно всем ролям салона. */

import { Router } from 'express';
import { validate, normPhone, ok } from '../../../contracts/index.js';
import * as repo from '../repo.js';
import { requireAuth, requireRole, httpError } from '../auth.js';
import { isValidDay, localToUtc, todayIn, utcToLocal, addDays } from '../tz.js';
import { freeSlotsFor, workWindows, addMin, minutesFrom } from '../booking.js';

export const bookingRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function check(schema, body) {
  const problems = validate(schema, body || {});
  if (problems.length) throw httpError(400, problems.join('; '));
}

const parseIso = (s) => {
  const t = Date.parse(String(s || ''));
  if (!Number.isFinite(t) || Math.abs(new Date(t).getUTCFullYear() - 2050) > 50) throw httpError(400, 'startsAt: нужна дата-время ISO 8601');
  return new Date(t).toISOString();
};

bookingRouter.use(requireAuth);

/** Кабинет, выбранный вручную: '' — без кабинета; иначе — работающий кабинет этого салона. */
async function checkRoom(salonId, roomId) {
  if (roomId === undefined || roomId === '') return;
  const room = await repo.getRoom(salonId, roomId);
  if (!room || !room.active) throw httpError(404, 'кабинет не найден');
}

/**
 * Свободное время: ?date=ГГГГ-ММ-ДД&serviceId=…[&staffId=…].
 * Ответ: [{ staffId, staffName, slots: [{ min, time, startsAt }] }].
 */
bookingRouter.get('/slots', wrap(async (req, res) => {
  const day = String(req.query.date || '');
  if (!isValidDay(day)) throw httpError(400, 'date: нужна дата ГГГГ-ММ-ДД');
  const salon = await repo.getSalon(req.user.salonId);
  const service = await repo.getService(salon.id, String(req.query.serviceId || ''));
  if (!service || !service.active) throw httpError(404, 'услуга не найдена');

  let staffList = await repo.listStaff(salon.id);
  if (req.query.staffId) {
    staffList = staffList.filter((s) => s.id === req.query.staffId);
    if (!staffList.length) throw httpError(404, 'мастер не найден');
  }

  res.json(ok(await freeSlotsFor(salon, service, staffList, day, new Date(), { pastDays: true })));
}));

/**
 * Журнал дня: ?date=ГГГГ-ММ-ДД[&staffId=…]. Отдаёт мастеров с рабочими окнами и записи
 * с минутами от полуночи — журналу в браузере считать ничего не нужно.
 */
bookingRouter.get('/appointments', wrap(async (req, res) => {
  const salon = await repo.getSalon(req.user.salonId);
  const day = String(req.query.date || todayIn(salon.tz));
  if (!isValidDay(day)) throw httpError(400, 'date: нужна дата ГГГГ-ММ-ДД');
  const from = localToUtc(day, 0, salon.tz);
  const to = localToUtc(day, 1440, salon.tz);

  const staffList = await repo.listStaff(salon.id, { includeInactive: true });
  const windows = await workWindows(salon.id, day, staffList);
  const staffId = req.query.staffId ? String(req.query.staffId) : null;
  const list = await repo.listAppointments(salon.id, { from, to, staffId });

  res.json(ok({
    date: day, from, to, slotStepMin: salon.slotStepMin,
    staff: staffList.filter((s) => s.active || list.some((a) => a.staffId === s.id))
      .map((s) => ({ id: s.id, name: s.name, color: s.color, active: s.active, work: windows[s.id] })),
    appointments: list.map((a) => ({ ...a, startMin: minutesFrom(from, a.startsAt), endMin: minutesFrom(from, a.endsAt) })),
  }));
}));

/**
 * Неделя журнала: ?start=ГГГГ-ММ-ДД[&staffId=…] — семь дней с указанного. Для каждого дня —
 * рабочие окна мастеров; записи — с днём и минутами от полуночи этого дня.
 */
bookingRouter.get('/journal/week', wrap(async (req, res) => {
  const salon = await repo.getSalon(req.user.salonId);
  const start = String(req.query.start || todayIn(salon.tz));
  if (!isValidDay(start)) throw httpError(400, 'start: нужна дата ГГГГ-ММ-ДД');
  const staffId = req.query.staffId ? String(req.query.staffId) : null;

  const staffList = await repo.listStaff(salon.id, { includeInactive: true });
  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i);
    days.push({ date, from: localToUtc(date, 0, salon.tz), work: await workWindows(salon.id, date, staffList) });
  }
  const from = days[0].from;
  const to = localToUtc(addDays(start, 7), 0, salon.tz);
  const list = await repo.listAppointments(salon.id, { from, to, staffId });

  const appointments = list.map((a) => {
    const day = utcToLocal(a.startsAt, salon.tz).day;
    const d = days.find((x) => x.date === day) || days[0];
    return { ...a, day, startMin: minutesFrom(d.from, a.startsAt), endMin: minutesFrom(d.from, a.endsAt) };
  });
  res.json(ok({
    start, end: addDays(start, 6), slotStepMin: salon.slotStepMin,
    staff: staffList.filter((s) => s.active || appointments.some((a) => a.staffId === s.id))
      .map((s) => ({ id: s.id, name: s.name, color: s.color, active: s.active })),
    days: days.map((d) => ({ date: d.date, work: d.work })),
    appointments,
  }));
}));

bookingRouter.get('/appointments/:id', wrap(async (req, res) => {
  const a = await repo.getAppointment(req.user.salonId, req.params.id);
  if (!a) throw httpError(404, 'запись не найдена');
  res.json(ok(a));
}));

bookingRouter.post('/appointments', wrap(async (req, res) => {
  check('appointment', req.body);
  const salonId = req.user.salonId;
  const staff = await repo.getStaff(salonId, req.body.staffId);
  if (!staff || !staff.active) throw httpError(404, 'мастер не найден');
  const service = await repo.getService(salonId, req.body.serviceId);
  if (!service || !service.active) throw httpError(404, 'услуга не найдена');

  const startsAt = parseIso(req.body.startsAt);
  const endsAt = addMin(startsAt, service.durationMin);

  let clientId = null;
  if (req.body.clientId) {
    if (!(await repo.getClient(salonId, req.body.clientId))) throw httpError(404, 'клиент не найден');
    clientId = req.body.clientId;
  } else if (!String(req.body.clientName || '').trim()) {
    throw httpError(400, 'clientName: укажите имя клиента или clientId');
  }

  await checkRoom(salonId, req.body.roomId);
  const a = await repo.createAppointment(salonId, {
    staffId: staff.id, serviceId: service.id, startsAt, endsAt, price: service.price, roomId: req.body.roomId,
    clientId, clientName: String(req.body.clientName || '').trim(), clientPhone: normPhone(req.body.clientPhone),
    note: req.body.note || '', source: 'app', createdBy: req.user.id,
  });
  res.status(201).json(ok(a));
}));

/** Перенос, смена мастера/услуги, статус, заметка. */
bookingRouter.patch('/appointments/:id', wrap(async (req, res) => {
  check('appointmentPatch', req.body);
  const salonId = req.user.salonId;
  const cur = await repo.getAppointment(salonId, req.params.id);
  if (!cur) throw httpError(404, 'запись не найдена');

  const patch = { status: req.body.status, note: req.body.note };
  if (req.body.roomId !== undefined) { await checkRoom(salonId, req.body.roomId); patch.roomId = req.body.roomId; }
  let service = null;
  if (req.body.serviceId && req.body.serviceId !== cur.serviceId) {
    service = await repo.getService(salonId, req.body.serviceId);
    if (!service) throw httpError(404, 'услуга не найдена');
    patch.serviceId = service.id;
    patch.price = cur.isBonus ? 0 : service.price;   // бонусный визит остаётся бесплатным
  }
  if (req.body.staffId && req.body.staffId !== cur.staffId) {
    const staff = await repo.getStaff(salonId, req.body.staffId);
    if (!staff || !staff.active) throw httpError(404, 'мастер не найден');
    patch.staffId = staff.id;
  }
  if (req.body.startsAt || service) {
    const startsAt = req.body.startsAt ? parseIso(req.body.startsAt) : cur.startsAt;
    const duration = service ? service.durationMin : minutesBetween(cur.startsAt, cur.endsAt);
    patch.startsAt = startsAt;
    patch.endsAt = addMin(startsAt, duration);
  }
  res.json(ok(await repo.updateAppointment(salonId, req.params.id, patch)));
}));

const minutesBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 60000);

// ───────── Клиенты (минимум для журнала; полная база — спринт S3)

bookingRouter.get('/clients', wrap(async (req, res) => {
  const salon = await repo.getSalon(req.user.salonId);
  const list = await repo.searchClients(salon.id, String(req.query.q || ''));
  res.json(ok(list.map((c) => ({ ...c, toBonus: repo.bonusLeft(c.doneVisits, salon.bonusEvery) }))));
}));

bookingRouter.post('/clients', wrap(async (req, res) => {
  check('client', req.body);
  const c = await repo.createClient(req.user.salonId, {
    name: req.body.name.trim(), phone: normPhone(req.body.phone), note: req.body.note || '',
  });
  res.status(201).json(ok(c));
}));

bookingRouter.get('/clients/:id', wrap(async (req, res) => {
  const c = await repo.getClient(req.user.salonId, req.params.id);
  if (!c) throw httpError(404, 'клиент не найден');
  const visits = await repo.listAppointments(req.user.salonId,
    { from: '2000-01-01T00:00:00.000Z', to: '2100-01-01T00:00:00.000Z', clientId: c.id });
  const salon = await repo.getSalon(req.user.salonId);
  const bonus = await repo.bonusPreview(salon.id, c.id, salon.bonusEvery);
  // toBonus: сколько визитов до бесплатного (0 — следующий бесплатный); null — программа выключена.
  res.json(ok({ ...c, visits, doneVisits: bonus ? bonus.done : visits.filter((v) => v.status === 'done').length,
    toBonus: bonus ? bonus.left : null, bonusNext: !!bonus?.next }));
}));

bookingRouter.patch('/clients/:id', wrap(async (req, res) => {
  const body = { ...(req.body || {}) };
  if (body.phone !== undefined) body.phone = normPhone(body.phone);
  const problems = validate('client', { name: 'x', ...body });
  if (problems.length) throw httpError(400, problems.join('; '));
  if (body.birthday && !/^(\d{4}-)?\d{2}-\d{2}$/.test(body.birthday)) throw httpError(400, 'birthday: ГГГГ-ММ-ДД или ММ-ДД');
  const cur = await repo.getClient(req.user.salonId, req.params.id);
  if (!cur) throw httpError(404, 'клиент не найден');
  if (cur.deleted) throw httpError(400, 'данные этого клиента удалены');
  const c = await repo.updateClient(req.user.salonId, req.params.id, body);
  // Салон отмечает согласие, полученное устно или на бумаге (клиент записался по телефону).
  if (body.consent === true) await repo.setClientConsent(c.id, 'salon');
  res.json(ok(await repo.getClient(req.user.salonId, c.id)));
}));

/** Удаление данных клиента по его требованию (право субъекта). Владелец и администратор. */
bookingRouter.delete('/clients/:id', requireRole('owner', 'admin'), wrap(async (req, res) => {
  if (!(await repo.eraseClient(req.user.salonId, req.params.id))) throw httpError(404, 'клиент не найден');
  res.json(ok({ id: req.params.id, deleted: true }));
}));
