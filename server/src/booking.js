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
 * Сегодня прошедшее время не предлагается.
 * @returns {Promise<{staffId:string, staffName:string, slots:{min:number, time:string, startsAt:string}[]}[]>}
 */
export async function freeSlotsFor(salon, service, staffList, day, now = new Date()) {
  const dayFrom = localToUtc(day, 0, salon.tz);
  const dayTo = localToUtc(day, 1440, salon.tz);
  const windows = await workWindows(salon.id, day, staffList);
  const busy = await repo.listBusy(salon.id, dayFrom, dayTo);

  let notBeforeMin = -Infinity;
  if (day === todayIn(salon.tz, now)) {
    notBeforeMin = ceilToStep(utcToLocal(now.toISOString(), salon.tz).minutes, salon.slotStepMin);
  }

  return staffList.map((s) => {
    const mine = busy.filter((b) => b.staffId === s.id)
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
