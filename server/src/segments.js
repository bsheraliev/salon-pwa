// @ts-check
/* Сегменты клиентов для рассылок. Считаются по клиентам, до которых можно дотянуться
   (есть Telegram и согласие); остальных рассылка не касается — другого канала в MVP нет. */

import * as repo from './repo.js';
import { utcToLocal } from './tz.js';

/**
 * @typedef {{type:'all'} | {type:'inactive', days:number} | {type:'birthday', within:number}
 *   | {type:'service', serviceId:string}} Segment
 */

/** Проверка и нормализация сегмента из запроса. Возвращает ошибку текстом или null. */
export function normalizeSegment(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  switch (s.type) {
    case 'all': return { segment: { type: 'all' }, error: null };
    case 'inactive': {
      const days = Number(s.days);
      if (!Number.isInteger(days) || days < 1 || days > 730) return { segment: null, error: 'segment.days: от 1 до 730' };
      return { segment: { type: 'inactive', days }, error: null };
    }
    case 'birthday': {
      const within = Number(s.within ?? 7);
      if (!Number.isInteger(within) || within < 0 || within > 60) return { segment: null, error: 'segment.within: от 0 до 60' };
      return { segment: { type: 'birthday', within }, error: null };
    }
    case 'service': {
      if (!s.serviceId || typeof s.serviceId !== 'string') return { segment: null, error: 'segment.serviceId: укажите услугу' };
      return { segment: { type: 'service', serviceId: s.serviceId }, error: null };
    }
    default: return { segment: null, error: 'segment.type: all | inactive | birthday | service' };
  }
}

/** «ММ-ДД» дня рождения из «ГГГГ-ММ-ДД» или «ММ-ДД». */
const monthDay = (b) => { const m = /(\d{2})-(\d{2})$/.exec(String(b || '')); return m ? `${m[1]}-${m[2]}` : ''; };

/** Дни от сегодняшней даты (в зоне салона) до ближайшего дня рождения, 0..365. */
function daysToBirthday(md, today) {
  const [y, m, d] = today.split('-').map(Number);
  const [bm, bd] = md.split('-').map(Number);
  const t0 = Date.UTC(y, m - 1, d);
  let next = Date.UTC(y, bm - 1, bd);
  if (next < t0) next = Date.UTC(y + 1, bm - 1, bd);
  return Math.round((next - t0) / 86400000);
}

/**
 * Клиенты салона, попадающие в сегмент.
 * @param {string} salonId @param {Segment} segment @param {{tz:string}} salon @param {Date} [now]
 */
export async function clientsForSegment(salonId, segment, salon, now = new Date()) {
  const clients = await repo.reachableClients(salonId);
  const nowIso = now.toISOString();
  if (segment.type === 'all') return clients;
  if (segment.type === 'inactive') {
    const activity = await repo.clientActivity(salonId, nowIso);
    const edge = new Date(now.getTime() - segment.days * 86400000).toISOString();
    return clients.filter((c) => {
      const a = activity[c.id];
      return a && a.lastVisit && a.lastVisit < edge && !a.hasUpcoming;
    });
  }
  if (segment.type === 'birthday') {
    const today = utcToLocal(nowIso, salon.tz).day;
    return clients.filter((c) => {
      const md = monthDay(c.birthday);
      return md && daysToBirthday(md, today) <= segment.within;
    });
  }
  if (segment.type === 'service') {
    const had = await repo.clientsWithService(salonId, segment.serviceId);
    return clients.filter((c) => had.has(c.id));
  }
  return [];
}
