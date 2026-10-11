// @ts-check
/* Расчёт свободного времени — чистая функция без базы, чтобы её было просто проверить тестами.
   Все минуты — от полуночи дня по времени салона. */

/**
 * @param {object} p
 * @param {{startMin:number, endMin:number}|null} p.work рабочее окно мастера в этот день; null — выходной
 * @param {number} p.durationMin длительность услуги
 * @param {number} p.stepMin шаг сетки
 * @param {{startMin:number, endMin:number}[]} p.busy занятые интервалы
 * @param {number} [p.notBeforeMin] не предлагать раньше этой минуты (сегодня — текущее время)
 * @returns {number[]} минуты начала свободных слотов
 */
export function freeSlots({ work, durationMin, stepMin, busy, notBeforeMin = -Infinity }) {
  if (!work || durationMin <= 0 || stepMin <= 0) return [];
  const out = [];
  for (let t = work.startMin; t + durationMin <= work.endMin; t += stepMin) {
    if (t < notBeforeMin) continue;
    const end = t + durationMin;
    if (busy.some((b) => overlaps(t, end, b.startMin, b.endMin))) continue;
    out.push(t);
  }
  return out;
}

/** Два полуинтервала [aS, aE) и [bS, bE) пересекаются. */
export const overlaps = (aS, aE, bS, bE) => aS < bE && bS < aE;

/** Округление вверх к шагу сетки: 9:07 при шаге 15 → 9:15. */
export const ceilToStep = (min, step) => Math.ceil(min / step) * step;
