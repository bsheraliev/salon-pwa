// @ts-check
/* Настройки салона и пользователи (владелец заводит администраторов и мастеров). */

import { Router } from 'express';
import QRCode from 'qrcode';
import { validate, normPhone, ok } from '../../../contracts/index.js';
import * as repo from '../repo.js';
import * as tg from '../telegram.js';
import { isSlug } from '../slug.js';
import { hashPassword, requireAuth, requireRole, httpError } from '../auth.js';

/** Ссылка записи для клиентов, если бот подключён. */
const withBotLink = (salon) => ({
  ...salon,
  botLink: tg.botUsername() && salon.slug ? `https://t.me/${tg.botUsername()}?start=${salon.slug}` : '',
  botConfigured: tg.botConfigured(),
});

export const salonRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function check(schema, body) {
  const problems = validate(schema, body || {});
  if (problems.length) throw httpError(400, problems.join('; '));
}

salonRouter.use(requireAuth);

salonRouter.get('/salon', wrap(async (req, res) => {
  res.json(ok(withBotLink(await repo.getSalon(req.user.salonId))));
}));

/** QR-код ссылки записи (SVG): для визитки, стойки, витрины. Отдаём JSON — <img> не умеет Bearer. */
salonRouter.get('/salon/qr', wrap(async (req, res) => {
  const salon = withBotLink(await repo.getSalon(req.user.salonId));
  if (!salon.botLink) throw httpError(404, 'бот не подключён — ссылки для записи пока нет');
  const svg = await QRCode.toString(salon.botLink, { type: 'svg', margin: 2, errorCorrectionLevel: 'M' });
  res.json(ok({ link: salon.botLink, svg }));
}));

salonRouter.patch('/salon', requireRole('owner', 'admin'), wrap(async (req, res) => {
  check('salonPatch', req.body);
  if (req.body.tz) {
    try { new Intl.DateTimeFormat('en-US', { timeZone: req.body.tz }); }
    catch { throw httpError(400, 'tz: неизвестный часовой пояс'); }
  }
  if (req.body.bonusEvery !== undefined && (!Number.isInteger(req.body.bonusEvery) || req.body.bonusEvery === 1)) {
    throw httpError(400, 'bonusEvery: 0 (выключено) или целое от 2 до 20');
  }
  if (req.body.slug !== undefined) {
    if (!isSlug(req.body.slug)) throw httpError(400, 'slug: 3–40 символов, латиница, цифры и дефис');
    const other = await repo.getSalonBySlug(req.body.slug);
    if (other && other.id !== req.user.salonId) throw httpError(409, 'такое имя ссылки уже занято');
  }
  res.json(ok(withBotLink(await repo.updateSalon(req.user.salonId, req.body))));
}));

salonRouter.get('/users', requireRole('owner', 'admin'), wrap(async (req, res) => {
  res.json(ok(await repo.listUsers(req.user.salonId)));
}));

/** Только владелец заводит входы. Мастеру можно привязать карточку мастера (staffId). */
salonRouter.post('/users', requireRole('owner'), wrap(async (req, res) => {
  check('user', req.body);
  const phone = normPhone(req.body.phone);
  if (phone.length < 8) throw httpError(400, 'phone: похоже, это не номер телефона');
  if (await repo.findUserByPhone(phone)) throw httpError(409, 'пользователь с таким телефоном уже есть');
  let staffId = null;
  if (req.body.staffId) {
    if (!(await repo.getStaff(req.user.salonId, req.body.staffId))) throw httpError(404, 'мастер не найден');
    staffId = req.body.staffId;
  }
  const user = await repo.createUser({
    salonId: req.user.salonId, name: req.body.name.trim(), phone,
    passwordHash: hashPassword(req.body.password), role: req.body.role, staffId,
  });
  res.status(201).json(ok(user));
}));

/** Владелец задаёт новый пароль сотруднику; все входы сотрудника закрываются. Свой — через /auth/password. */
salonRouter.post('/users/:id/password', requireRole('owner'), wrap(async (req, res) => {
  check('passwordSet', req.body);
  const u = await repo.getUser(req.user.salonId, req.params.id);
  if (!u) throw httpError(404, 'пользователь не найден');
  if (u.role === 'owner') throw httpError(400, 'владелец меняет пароль сам');
  await repo.setPassword(u.id, hashPassword(req.body.newPassword));
  res.json(ok({}));
}));

salonRouter.patch('/users/:id', requireRole('owner'), wrap(async (req, res) => {
  check('userPatch', req.body);
  const { active, role, name } = req.body;
  if (req.params.id === req.user.id && active === false) throw httpError(400, 'нельзя отключить самого себя');
  if (req.params.id === req.user.id && role && role !== req.user.role) throw httpError(400, 'нельзя сменить роль самому себе');
  const u = await repo.updateUser(req.user.salonId, req.params.id, { active, role, name });
  if (!u) throw httpError(404, 'пользователь не найден');
  res.json(ok(u));
}));
