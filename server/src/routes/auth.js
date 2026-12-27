// @ts-check
/* Регистрация салона, вход, выход, «кто я». */

import { Router } from 'express';
import { validate, normPhone, ok, fail } from '../../../contracts/index.js';
import { config } from '../config.js';
import * as db from '../db.js';
import * as repo from '../repo.js';
import * as tg from '../telegram.js';
import { hashPassword, verifyPassword, newToken, tokenHash, checkResetToken, requireAuth, httpError } from '../auth.js';
import { makeLimiter, clientIp } from '../ratelimit.js';

export const authRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Два счётчика: по телефону (защита конкретного аккаунта) и по адресу (защита от перебора
// многих телефонов с одной машины — лимит выше, чтобы салон за общим Wi-Fi не страдал).
const byPhone = makeLimiter({ max: config.loginMaxAttempts, blockMs: config.loginBlockMin * 60_000 });
const byIp = makeLimiter({ max: config.loginMaxAttempts * 10, blockMs: config.loginBlockMin * 60_000 });
const byUser = makeLimiter({ max: config.loginMaxAttempts, blockMs: config.loginBlockMin * 60_000 });
// Регистрация открыта всем: считаем каждую, а не только неудачные.
const byIpReg = makeLimiter({ max: config.registerMaxPerHour, windowMs: 3600_000, blockMs: 3600_000 });

function tooMany(res, seconds, what = 'попыток входа') {
  res.set('Retry-After', String(seconds));
  const min = Math.max(1, Math.ceil(seconds / 60));
  return res.status(429).json(fail(`слишком много ${what} — подождите ${min} мин`));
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
  const ip = clientIp(req);
  const wait = byIpReg.retryAfter(ip);
  if (wait) return tooMany(res, wait, 'регистраций с одного адреса');
  byIpReg.fail(ip);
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
  byPhone.fail(phone);
  byIp.fail(ip);

  const found = await repo.findUserByPhone(phone);
  if (!found || !verifyPassword(req.body.password, found.passwordHash)) {
    return res.status(401).json(fail('неверный телефон или пароль'));
  }
  byPhone.reset(phone);
  byIp.undo(ip);
  if (!found.user.active) return res.status(401).json(fail('доступ отключён'));
  res.json(ok(await issue(found.user)));
}));

authRouter.get('/me', requireAuth, wrap(async (req, res) => {
  res.json(ok({ user: req.user, salon: await repo.getSalon(req.user.salonId) }));
}));

/** Сменить свой пароль. Этот вход остаётся, остальные закрываются. */
authRouter.post('/password', requireAuth, wrap(async (req, res) => {
  check('passwordChange', req.body);
  const wait = byUser.retryAfter(req.user.id);
  if (wait) return tooMany(res, wait, 'попыток');
  byUser.fail(req.user.id);
  const found = await repo.findUserById(req.user.id);
  // 400, а не 401: на 401 приложение считает сеанс закрытым и выходит.
  if (!found || !verifyPassword(req.body.oldPassword, found.passwordHash)) {
    throw httpError(400, 'текущий пароль не подошёл');
  }
  byUser.reset(req.user.id);
  const done = await repo.setPassword(req.user.id, hashPassword(req.body.newPassword), { oldHash: found.passwordHash, keepTokenHash: req.tokenHash });
  if (!done) throw httpError(409, 'пароль уже сменили — войдите снова');
  res.json(ok({}));
}));

/** Куда идти, если пароль забыт: имя бота для экрана входа. */
authRouter.get('/recover', (_req, res) => res.json(ok({ bot: tg.botUsername() })));

/** Новый пароль по одноразовой ссылке из бота. Все прежние входы закрываются. */
authRouter.post('/reset', wrap(async (req, res) => {
  check('passwordReset', req.body);
  const ip = clientIp(req);
  const wait = byIp.retryAfter(ip);
  if (wait) return tooMany(res, wait, 'попыток');
  byIp.fail(ip);
  const found = await checkResetToken(req.body.token);
  const done = found && await repo.setPassword(found.user.id, hashPassword(req.body.newPassword), { oldHash: found.passwordHash });
  if (!done) throw httpError(400, 'ссылка устарела или уже использована — получите новую в боте: /password');
  byIp.undo(ip);
  byPhone.reset(found.user.phone);
  res.json(ok(await issue(found.user)));
}));

authRouter.post('/logout', requireAuth, wrap(async (req, res) => {
  await repo.deleteSession(req.tokenHash);
  res.json(ok({}));
}));
