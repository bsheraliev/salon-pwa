// @ts-check
/* Отчёт за период: загрузка мастеров, неявки, выручка, возвратность. Чистый расчёт по данным
   из repo — чтобы считалось одинаково в API и в тестах. Период — локальные даты салона. */

import * as repo from './repo.js';
import { localToUtc, addDays, weekdayOf } from './tz.js';

const minutes = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 60000);

/**
 * @param {{id:string, tz:string}} salon
 * @param {string} fromDay ГГГГ-ММ-ДД включительно
 * @param {string} toDay ГГГГ-ММ-ДД включительно
 */
export async function buildReport(salon, fromDay, toDay) {
  const fromIso = localToUtc(fromDay, 0, salon.tz);
  const toIso = localToUtc(addDays(toDay, 1), 0, salon.tz);
  const [appts, staffList, schedules, daysOff, firstVisits] = await Promise.all([
    repo.appointmentsBetween(salon.id, fromIso, toIso),
    repo.listStaff(salon.id, { includeInactive: true }),
    repo.schedulesAll(salon.id),
    repo.daysOffBetween(salon.id, fromDay, toDay),
    repo.firstDoneVisits(salon.id),
  ]);

  // Доступные минуты каждого мастера: сумма окон графика по дням периода минус выходные.
  const available = {};
  for (const s of staffList) {
    let sum = 0;
    for (let d = fromDay; d <= toDay; d = addDays(d, 1)) {
      if (daysOff.has(`${s.id}|${d}`)) continue;
      const w = (schedules[s.id] || []).find((x) => x.weekday === weekdayOf(d));
      if (w) sum += w.endMin - w.startMin;
    }
    available[s.id] = sum;
  }

  const perStaff = staffList.map((s) => {
    const mine = appts.filter((a) => a.staffId === s.id);
    const done = mine.filter((a) => a.status === 'done');
    const noShow = mine.filter((a) => a.status === 'no_show');
    const booked = mine.filter((a) => a.status === 'booked');
    const cancelled = mine.filter((a) => a.status === 'cancelled');
    const busyMin = [...done, ...booked].reduce((sum, a) => sum + minutes(a.startsAt, a.endsAt), 0);
    return {
      staffId: s.id, name: s.name, active: s.active,
      appointments: mine.length, done: done.length, noShow: noShow.length, booked: booked.length, cancelled: cancelled.length,
      revenue: done.reduce((sum, a) => sum + a.price, 0),
      busyMin, availableMin: available[s.id],
      load: available[s.id] ? Math.round((busyMin / available[s.id]) * 100) : null,
      noShowRate: done.length + noShow.length ? Math.round((noShow.length / (done.length + noShow.length)) * 100) : null,
    };
  }).filter((r) => r.appointments > 0 || r.active);

  // Возвратность: среди клиентов, пришедших в период, доля тех, чей первый визит был раньше периода.
  const doneClients = new Set(appts.filter((a) => a.status === 'done').map((a) => a.clientId));
  let returning = 0, newClients = 0;
  for (const cid of doneClients) {
    if (firstVisits[cid] && firstVisits[cid] < fromIso) returning++; else newClients++;
  }

  const total = (key) => perStaff.reduce((sum, r) => sum + (r[key] || 0), 0);
  // «бот» — всё, что клиент сделал сам в Telegram: диалог с ботом и приложение клиента (miniapp).
  const bySource = { app: appts.filter((a) => a.source === 'app').length, bot: appts.filter((a) => a.source !== 'app').length };

  return {
    from: fromDay, to: toDay,
    totals: {
      appointments: appts.length, done: total('done'), noShow: total('noShow'), booked: total('booked'), cancelled: total('cancelled'),
      revenue: total('revenue'), busyMin: total('busyMin'), availableMin: total('availableMin'),
      load: total('availableMin') ? Math.round((total('busyMin') / total('availableMin')) * 100) : null,
      noShowRate: total('done') + total('noShow') ? Math.round((total('noShow') / (total('done') + total('noShow'))) * 100) : null,
      clients: doneClients.size, returning, newClients,
      returnRate: doneClients.size ? Math.round((returning / doneClients.size) * 100) : null,
      bySource,
    },
    staff: perStaff,
  };
}
