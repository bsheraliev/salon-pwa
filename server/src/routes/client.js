// @ts-check
/* API приложения клиента внутри Telegram (Mini App). Входа по паролю нет: пользователь
   удостоверяется подписью Telegram (заголовок x-telegram-init-data, см. tma.js), салон — по
   имени в ссылке. Клиент видит только свои записи и только открытые данные салона. */

import { Router } from 'express';
import { validate, normPhone, fmtMin, ok, fail } from '../../../contracts/index.js';
import { config } from '../config.js';
import * as repo from '../repo.js';
import * as tg from '../telegram.js';
import { verifyInitData } from '../tma.js';
import { httpError } from '../auth.js';
import { freeSlotsFor, addMin } from '../booking.js';
import { summary, texts, afterBooking } from '../bot.js';
import { isValidDay, todayIn, addDays, weekdayOf, utcToLocal } from '../tz.js';

export const clientRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const DAYS_AHEAD = 14;

clientRouter.use((req, res, next) => {
  if (!tg.botConfigured()) return res.status(404).json(fail('бот не настроен'));
  const v = verifyInitData(String(req.headers['x-telegram-init-data'] || ''), config.botToken);
  if (!v) return res.status(401).json(fail('откройте приложение из Telegram'));
  req.tgUser = v.user;
  next();
});

clientRouter.param('slug', (req, res, next, slug) => {
  repo.getSalonBySlug(String(slug)).then((salon) => {
    if (!salon) return res.status(404).json(fail('салон не найден'));
    req.salon = salon;
    next();
  }).catch(next);
});

/** Запись глазами клиента: без служебных полей, время — уже в зоне салона. */
function publicAppt(a, salon) {
  const { day, minutes } = utcToLocal(a.startsAt, salon.tz);
  return { id: a.id, startsAt: a.startsAt, day, time: fmtMin(minutes), weekday: weekdayOf(day),
    serviceName: a.serviceName, staffName: a.staffName, price: a.price, isBonus: a.isBonus, status: a.status };
}

/** Всё для первого экрана: салон, услуги, мастера, дни, мои записи. */
clientRouter.get('/:slug', wrap(async (req, res) => {
  const salon = req.salon;
  const userId = String(req.tgUser.id);
  // Бот должен знать салон этого чата: напоминания и «Мои записи» в боте работают и после Mini App.
  if (!(await repo.getBotSession(userId))) await repo.setBotSession(userId, { salonId: salon.id, tgUserId: userId, state: 'menu' });

  const client = await repo.findClientByTg(salon.id, userId);
  const bonus = client ? await repo.bonusPreview(salon.id, client.id, salon.bonusEvery) : null;
  const upcoming = client ? await repo.listUpcomingForClient(salon.id, client.id, new Date().toISOString()) : [];
  const today = todayIn(salon.tz);
  res.json(ok({
    salon: { name: salon.name, address: salon.address, phone: salon.phone, lang: salon.lang, kind: salon.kind, slug: salon.slug, bonusEvery: salon.bonusEvery },
    services: (await repo.listServices(salon.id)).map((s) => ({ id: s.id, name: s.name, durationMin: s.durationMin, price: s.price })),
    staff: (await repo.listStaff(salon.id)).map((s) => ({ id: s.id, name: s.name })),
    days: Array.from({ length: DAYS_AHEAD }, (_, i) => { const date = addDays(today, i); return { date, weekday: weekdayOf(date) }; }),
    me: {
      known: !!client,
      name: client?.name || [req.tgUser.first_name, req.tgUser.last_name].filter(Boolean).join(' '),
      phone: client?.phone || '',
      toBonus: bonus ? bonus.left : null, bonusNext: !!bonus?.next,
    },
    appointments: upcoming.map((a) => publicAppt(a, salon)),
  }));
}));

/** Свободное время на день: ?date=ГГГГ-ММ-ДД&serviceId=…[&staffId=…]. */
clientRouter.get('/:slug/slots', wrap(async (req, res) => {
  const salon = req.salon;
  const day = String(req.query.date || '');
  const today = todayIn(salon.tz);
  if (!isValidDay(day) || day < today || day > addDays(today, DAYS_AHEAD)) throw httpError(400, 'date: день вне доступного окна');
  const service = await repo.getService(salon.id, String(req.query.serviceId || ''));
  if (!service || !service.active) throw httpError(404, 'услуга не найдена');
  let staff = await repo.listStaff(salon.id);
  if (req.query.staffId) staff = staff.filter((s) => s.id === req.query.staffId);
  res.json(ok((await freeSlotsFor(salon, service, staff, day)).filter((g) => g.slots.length)));
}));

/** Записаться. Имя и телефон нужны только в первый раз. Время обязано быть свободным слотом. */
clientRouter.post('/:slug/appointments', wrap(async (req, res) => {
  const problems = validate('clientBooking', req.body || {});
  if (problems.length) throw httpError(400, problems.join('; '));
  const salon = req.salon;
  const userId = String(req.tgUser.id);
  const service = await repo.getService(salon.id, req.body.serviceId);
  if (!service || !service.active) throw httpError(404, 'услуга не найдена');
  const staff = await repo.getStaff(salon.id, req.body.staffId);
  if (!staff || !staff.active) throw httpError(404, 'мастер не найден');

  const t = Date.parse(req.body.startsAt);
  if (!Number.isFinite(t)) throw httpError(400, 'startsAt: нужна дата-время ISO 8601');
  const startsAt = new Date(t).toISOString();
  // Клиент не может записаться «мимо графика»: время должно быть среди свободных слотов мастера.
  const { day } = utcToLocal(startsAt, salon.tz);
  const free = (await freeSlotsFor(salon, service, [staff], day))[0]?.slots || [];
  if (!free.some((s) => s.startsAt === startsAt)) throw httpError(409, 'это время недоступно — выберите другое');

  let client = await repo.findClientByTg(salon.id, userId);
  if (!client) {
    const name = String(req.body.name || '').trim();
    const phone = normPhone(req.body.phone);
    if (name.length < 2) throw httpError(400, 'name: укажите имя');
    if (phone.length < 8) throw httpError(400, 'phone: укажите номер телефона');
    if (req.body.consent !== true) throw httpError(400, 'consent: нужно согласие на обработку данных');
    // Здесь номер набран руками, Telegram его не подтверждал: чужую карточку по нему не открываем.
    client = await repo.claimClient(salon.id, { name, phone, tgUserId: userId, tgChatId: userId,   // в личном чате id чата равен id пользователя
      note: texts(salon).phoneUnverified });
    await repo.setClientConsent(client.id, 'miniapp');
  }
  if (await repo.tooManyUpcoming(salon.id, client.id)) throw httpError(429, texts(salon).tooMany);
  const a = await repo.createAppointment(salon.id, {
    staffId: staff.id, serviceId: service.id, startsAt, endsAt: addMin(startsAt, service.durationMin),
    price: service.price, clientId: client.id, source: 'miniapp',
  });
  // Подтверждение в чат с ботом: у клиента остаётся запись о визите, оттуда же её можно отменить.
  const L = texts(salon);
  await tg.sendMessage(userId, `${L.booked}\n\n${summary(a, salon)}${a.isBonus ? `\n${L.bonusThis}` : ''}`,
    tg.inline(afterBooking(L, client, [tg.btn(L.my, 'my')])));
  res.status(201).json(ok(publicAppt(a, salon)));
}));

/** Отменить свою запись. */
clientRouter.post('/:slug/appointments/:id/cancel', wrap(async (req, res) => {
  const a = await repo.getAppointment(req.salon.id, req.params.id);
  if (!a || a.clientTgUser !== String(req.tgUser.id)) throw httpError(404, 'запись не найдена');
  if (a.status !== 'booked') throw httpError(400, 'запись уже неактивна');
  const done = await repo.updateAppointment(req.salon.id, a.id, { status: 'cancelled' });
  res.json(ok(publicAppt(done, req.salon)));
}));
