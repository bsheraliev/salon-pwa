// @ts-check
/* Регистрация салона, вход, выход, «кто я». */

import { Router } from 'express';
import { validate, normPhone, ok, fail } from '../../../contracts/index.js';
import { config } from '../config.js';
import * as db from '../db.js';
import * as repo from '../repo.js';
import { hashPassword, verifyPassword, newToken, tokenHash, requireAuth, httpError } from '../auth.js';
import { makeLimiter } from '../ratelimit.js';

export const authRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Два счётчика: по телефону (защита конкретного аккаунта) и по адресу (защита от перебора
// многих телефонов с одной машины — лимит выше, чтобы салон за общим Wi-Fi не страдал).
const byPhone = makeLimiter({ max: config.loginMaxAttempts, blockMs: config.loginBlockMin * 60_000 });
const byIp = makeLimiter({ max: config.loginMaxAttempts * 10, blockMs: config.loginBlockMin * 60_000 });
const clientIp = (req) => String(req.headers['x-forwarded-for'] || req.ip || '').split(',')[0].trim();

function tooMany(res, seconds) {
  res.set('Retry-After', String(seconds));
  const min = Math.max(1, Math.ceil(seconds / 60));
  return res.status(429).json(fail(`слишком много попыток входа — подождите ${min} мин`));
}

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
    const salon = await repo.createSalon({ name: req.body.salonName.trim(), lang: req.body.lang || 'ru', kind: req.body.kind || 'salon' }, t);
    return repo.createUser({ salonId: salon.id, name: req.body.name.trim(), phone, passwordHash, role: 'owner' }, t);
  });
  res.status(201).json(ok(await issue(user)));
}));

authRouter.post('/login', wrap(async (req, res) => {
  check('login', req.body);
  const phone = normPhone(req.body.phone);
  const ip = clientIp(req);
  const wait = Math.max(byPhone.retryAfter(phone), byIp.retryAfter(ip));
  if (wait) return tooMany(res, wait);

  const found = await repo.findUserByPhone(phone);
  if (!found || !verifyPassword(req.body.password, found.passwordHash)) {
    byPhone.fail(phone);
    byIp.fail(ip);
    return res.status(401).json(fail('неверный телефон или пароль'));
  }
  if (!found.user.active) return res.status(401).json(fail('доступ отключён'));
  byPhone.reset(phone);
  res.json(ok(await issue(found.user)));
}));

authRouter.get('/me', requireAuth, wrap(async (req, res) => {
  res.json(ok({ user: req.user, salon: await repo.getSalon(req.user.salonId) }));
}));

authRouter.post('/logout', requireAuth, wrap(async (req, res) => {
  await repo.deleteSession(req.tokenHash);
  res.json(ok({}));
}));
