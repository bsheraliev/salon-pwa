// @ts-check
/* Время салона. В базе всё в UTC (ISO 8601), а график, слоты и журнал считаются в зоне
   салона (по умолчанию Asia/Dushanbe, UTC+5 без перевода часов). Без библиотек: Intl есть
   в Node и в браузере. */

/** Смещение зоны в минутах на момент `date`: для Asia/Dushanbe всегда 300. */
export function tzOffsetMin(tz, date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(date);
  const p = {};
  for (const x of parts) if (x.type !== 'literal') p[x.type] = Number(x.value);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** Проверка строки даты «ГГГГ-ММ-ДД». Годы после 2100 не принимаем: неделя от 9999-12-31 роняла журнал. */
export function isValidDay(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
  const [y, m, d] = s.split('-').map(Number);
  if (y > 2100) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Локальная дата + минуты от её полуночи → ISO UTC. */
export function localToUtc(day, minutes, tz) {
  const [y, m, d] = day.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, 0) + minutes * 60000;   // как если бы зона была UTC
  let off = tzOffsetMin(tz, new Date(guess));
  let t = guess - off * 60000;
  const off2 = tzOffsetMin(tz, new Date(t));   // на границе перевода часов смещение меняется
  if (off2 !== off) t = guess - off2 * 60000;
  return new Date(t).toISOString();
}

/** ISO UTC → { day: «ГГГГ-ММ-ДД», minutes } в зоне салона. */
export function utcToLocal(iso, tz) {
  const date = new Date(iso);
  const off = tzOffsetMin(tz, date);
  const l = new Date(date.getTime() + off * 60000);
  return { day: l.toISOString().slice(0, 10), minutes: l.getUTCHours() * 60 + l.getUTCMinutes() };
}

/** День недели локальной даты, как в Date.getDay(): 0 — воскресенье. */
export function weekdayOf(day) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Сегодняшняя дата в зоне салона. */
export function todayIn(tz, now = new Date()) {
  return utcToLocal(now.toISOString(), tz).day;
}

/** Сдвиг даты на n дней. */
export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
