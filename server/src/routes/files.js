// @ts-check
/* Снимки и фото клиента (#30): рентген, фото до и после. Хранятся в базе (base64 в TEXT) —
   без отдельного хранилища. Браузер заранее уменьшает картинку, сервер проверяет тип и размер.
   Смотреть могут все роли салона, добавлять — все (врач делает снимок у кресла), удалять —
   владелец и администратор. */

import { Router } from 'express';
import { validate, ok, FILE_MAX_BYTES } from '../../../contracts/index.js';
import * as repo from '../repo.js';
import { requireAuth, requireRole, httpError } from '../auth.js';

export const filesRouter = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Сигнатуры форматов: тип из запроса должен совпадать с содержимым. */
const MAGIC = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP',
};

filesRouter.use(requireAuth);

filesRouter.get('/clients/:id/files', wrap(async (req, res) => {
  if (!(await repo.getClient(req.user.salonId, req.params.id))) throw httpError(404, 'клиент не найден');
  res.json(ok(await repo.listClientFiles(req.user.salonId, req.params.id)));
}));

filesRouter.post('/clients/:id/files', wrap(async (req, res) => {
  const problems = validate('clientFile', req.body || {});
  if (problems.length) throw httpError(400, problems.join('; '));
  const client = await repo.getClient(req.user.salonId, req.params.id);
  if (!client) throw httpError(404, 'клиент не найден');
  // Снимок — сведения о здоровье: без согласия в карточке не храним. consent — отметка сотрудника.
  if (!client.consentAt && req.body.consent !== true) throw httpError(400, 'сначала отметьте согласие на хранение данных');
  const data = String(req.body.data).replace(/\s/g, '');
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw httpError(400, 'data: нужен base64');
  const buf = Buffer.from(data, 'base64');
  if (!buf.length || buf.length > FILE_MAX_BYTES) throw httpError(413, `файл больше ${Math.round(FILE_MAX_BYTES / 1048576)} МБ`);
  if (!MAGIC[req.body.mime](buf)) throw httpError(400, 'содержимое не похоже на картинку этого типа');
  const f = await repo.addClientFile(req.user.salonId, client.id, {
    kind: req.body.kind, note: String(req.body.note || '').trim(), mime: req.body.mime, size: buf.length, data,
    createdBy: req.user.id,
  });
  if (req.body.consent === true) await repo.setClientConsent(client.id, 'salon');
  res.status(201).json(ok(f));
}));

/** Сам файл. JSON, а не картинка: <img> не умеет заголовок Authorization — браузер собирает data: URL. */
filesRouter.get('/files/:id', wrap(async (req, res) => {
  const f = await repo.getClientFile(req.user.salonId, req.params.id);
  if (!f) throw httpError(404, 'файл не найден');
  res.json(ok(f));
}));

filesRouter.delete('/files/:id', requireRole('owner', 'admin'), wrap(async (req, res) => {
  if (!(await repo.deleteClientFile(req.user.salonId, req.params.id))) throw httpError(404, 'файл не найден');
  res.json(ok({ id: req.params.id }));
}));
