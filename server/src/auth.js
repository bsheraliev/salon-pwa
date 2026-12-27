// @ts-check
/* Пароли и сеансы. Без внешних зависимостей: scrypt из node:crypto для хэша пароля,
   случайный токен в заголовке Authorization: Bearer, в базе — только его SHA-256.
   Сеанс можно отозвать (выход), секрета на сервере не требуется. */

import crypto from 'node:crypto';
import { fail } from '../../contracts/index.js';
import { config } from './config.js';
import * as repo from './repo.js';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  const [alg, salt, hash] = String(stored || '').split('$');
  if (alg !== 'scrypt' || !salt || !hash) return false;
  const got = crypto.scryptSync(String(password), salt, 32);
  const want = Buffer.from(hash, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}

export const newToken = () => crypto.randomBytes(32).toString('base64url');
export const tokenHash = (token) => crypto.createHash('sha256').update(token).digest('hex');

/* Ссылка сброса пароля. В базе не хранится: подпись считается от секрета сервера, срока и текущего хэша
   пароля. Пароль сменили — подпись не сходится, поэтому ссылка одноразовая. */
const RESET_MS = 30 * 60_000;
const resetSign = (userId, exp, passwordHash) =>
  crypto.createHmac('sha256', config.botToken).update(`reset|${userId}|${exp}|${passwordHash}`).digest('base64url');

/** @param {{user:{id:string}, passwordHash:string}} found */
export function newResetToken(found, now = Date.now()) {
  const exp = now + RESET_MS;
  return `${found.user.id}.${exp}.${resetSign(found.user.id, exp, found.passwordHash)}`;
}

/** Пользователь, которому принадлежит действующая ссылка, или null. */
export async function checkResetToken(token, now = Date.now()) {
  const [id, exp, sign] = String(token || '').split('.');
  if (!config.botToken || !id || !sign || !(Number(exp) > now)) return null;
  const found = await repo.findUserById(id);
  if (!found || !found.user.active) return null;
  const want = Buffer.from(resetSign(id, exp, found.passwordHash));
  const got = Buffer.from(sign);
  return got.length === want.length && crypto.timingSafeEqual(got, want) ? found : null;
}

/** Ошибка с HTTP-статусом — обработчик в server.js превращает её в ответ. */
export const httpError = (status, message) => Object.assign(new Error(message), { status });

/** Проверяет Bearer-токен, кладёт в req.user владельца сеанса. */
export function requireAuth(req, res, next) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  if (!m) return res.status(401).json(fail('нужен вход'));
  const th = tokenHash(m[1]);
  repo.findSession(th).then((s) => {
    if (!s || s.expiresAt < new Date().toISOString() || !s.user.active) {
      return res.status(401).json(fail('сеанс истёк, войдите снова'));
    }
    req.user = s.user;
    req.tokenHash = th;
    next();
  }).catch(next);
}

/** Пускает только перечисленные роли. Ставить после requireAuth. */
export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user?.role) ? next() : res.status(403).json(fail('недостаточно прав'));
