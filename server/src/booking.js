// @ts-check
/* Общая логика записи для API и бота: свободное время на день. Сами записи создаёт repo.js. */

import * as repo from './repo.js';
import { fmtMin } from '../../contracts/index.js';
import { localToUtc, weekdayOf, todayIn, utcToLocal } from './tz.js';
import { freeSlots, ceilToStep } from './slots.js';

export const addMin = (iso, min) => new Date(Date.parse(iso) + min * 60000).toISOString();
/** Минуты от локальной полуночи `dayFrom` (UTC-момент начала дня) до момента iso. */
export const minutesFrom = (dayFrom, iso) => Math.round((Date.parse(iso) - Date.parse(dayFrom)) / 60000);

/** Рабочие окна мастеров салона на дату: { staffId → { startMin, endMin } | null }. */
export async function workWindows(salonId, day, staffList) {
  const sched = await repo.schedulesForWeekday(salonId, weekdayOf(day));
  const off = await repo.daysOffForDay(salonId, day);
  const out = {};
  for (const s of staffList) out[s.id] = off.has(s.id) ? null : (sched[s.id] || null);
  return out;
}

/**
 * Свободные слоты на день для услуги у перечисленных мастеров.
 * Сегодня прошедшее время не предлагается. Прошедшие дни закрыты целиком — иначе клиент мог
 * записаться «на вчера» прямым запросом или кнопкой из старого сообщения бота. Журналу салона
 * прошедшие дни нужны (визит вносят задним числом) — он передаёт `pastDays: true`.
 * @param {{pastDays?: boolean}} [opts]
 * @returns {Promise<{staffId:string, staffName:string, slots:{min:number, time:string, startsAt:string}[]}[]>}
 */
export async function freeSlotsFor(salon, service, staffList, day, now = new Date(), opts = {}) {
  const dayFrom = localToUtc(day, 0, salon.tz);
  const dayTo = localToUtc(day, 1440, salon.tz);
  const windows = await workWindows(salon.id, day, staffList);
  const busy = await repo.listBusy(salon.id, dayFrom, dayTo);

  let notBeforeMin = -Infinity;
  const today = todayIn(salon.tz, now);
  if (day === today) {
    notBeforeMin = ceilToStep(utcToLocal(now.toISOString(), salon.tz).minutes, salon.slotStepMin);
  } else if (day < today && !opts.pastDays) {
    notBeforeMin = Infinity;
  }

  return staffList.map((s) => {
    // Занято у самого мастера или в его кабинете (другим врачом).
    const mine = busy.filter((b) => b.staffId === s.id || (s.roomId && b.roomId === s.roomId))
      .map((b) => ({ startMin: minutesFrom(dayFrom, b.startsAt), endMin: minutesFrom(dayFrom, b.endsAt) }));
    const mins = freeSlots({
      work: windows[s.id], durationMin: service.durationMin, stepMin: salon.slotStepMin, busy: mine, notBeforeMin,
    });
    return {
      staffId: s.id, staffName: s.name,
      slots: mins.map((min) => ({ min, time: fmtMin(min), startsAt: addMin(dayFrom, min) })),
    };
  });
}
