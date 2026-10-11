// @ts-check
/* Регистрация салона, вход, выход, «кто я». */

import { Router } from 'express';
import { validate, normPhone, ok, fail } from '../../../contracts/index.js';
import { config } from '../config.js';
import * as db from '../db.js';
import * as repo from '../repo.js';
import { hashPassword, verifyPassword, newToken, tokenHash, requireAuth, httpError } from '../auth.js';

export const authRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function check(schema, body) {
  const problems = validate(schema, body || {});
  if (problems.length) throw httpError(400, problems.join('; '));
}

async function issue(user) {
  const token = newToken();
  await repo.createSession(user.id, tokenHash(token), config.sessionDays);
  const salon = await repo.getSalon(user.salonId);
  return { token, user, salon };
}

/** Новый салон + его владелец. */
authRouter.post('/register', wrap(async (req, res) => {
  check('register', req.body);
  const phone = normPhone(req.body.phone);
  if (phone.length < 8) throw httpError(400, 'phone: похоже, это не номер телефона');
  if (await repo.findUserByPhone(phone)) throw httpError(409, 'пользователь с таким телефоном уже есть');

  const passwordHash = hashPassword(req.body.password);
  const user = await db.tx(async (t) => {
    const salon = await repo.createSalon({ name: req.body.salonName.trim(), lang: req.body.lang || 'ru' }, t);
    return repo.createUser({ salonId: salon.id, name: req.body.name.trim(), phone, passwordHash, role: 'owner' }, t);
  });
  res.status(201).json(ok(await issue(user)));
}));

authRouter.post('/login', wrap(async (req, res) => {
  check('login', req.body);
  const found = await repo.findUserByPhone(normPhone(req.body.phone));
  if (!found || !verifyPassword(req.body.password, found.passwordHash)) {
    return res.status(401).json(fail('неверный телефон или пароль'));
  }
  if (!found.user.active) return res.status(401).json(fail('доступ отключён'));
  res.json(ok(await issue(found.user)));
}));

authRouter.get('/me', requireAuth, wrap(async (req, res) => {
  res.json(ok({ user: req.user, salon: await repo.getSalon(req.user.salonId) }));
}));

authRouter.post('/logout', requireAuth, wrap(async (req, res) => {
  await repo.deleteSession(req.tokenHash);
  res.json(ok({}));
}));
