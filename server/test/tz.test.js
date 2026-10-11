// @ts-check
import { describe, it, expect } from 'vitest';
import { localToUtc, utcToLocal, weekdayOf, isValidDay, addDays, tzOffsetMin } from '../src/tz.js';

const TZ = 'Asia/Dushanbe';

describe('время салона', () => {
  it('Душанбе — UTC+5 круглый год', () => {
    expect(tzOffsetMin(TZ, new Date('2026-01-15T00:00:00Z'))).toBe(300);
    expect(tzOffsetMin(TZ, new Date('2026-07-15T00:00:00Z'))).toBe(300);
  });

  it('09:00 по Душанбе = 04:00 UTC', () => {
    expect(localToUtc('2026-10-12', 540, TZ)).toBe('2026-10-12T04:00:00.000Z');
  });

  it('границы суток: ранняя ночь по Душанбе — ещё вчера по UTC', () => {
    expect(localToUtc('2026-10-12', 120, TZ)).toBe('2026-10-11T21:00:00.000Z');
    expect(utcToLocal('2026-10-11T21:00:00.000Z', TZ)).toEqual({ day: '2026-10-12', minutes: 120 });
    expect(utcToLocal('2026-10-12T18:45:00.000Z', TZ)).toEqual({ day: '2026-10-12', minutes: 1425 });
  });

  it('полночь и конец дня — ровно сутки', () => {
    const from = Date.parse(localToUtc('2026-10-12', 0, TZ));
    const to = Date.parse(localToUtc('2026-10-12', 1440, TZ));
    expect(to - from).toBe(86400000);
  });

  it('зона с переводом часов считается верно (на будущее, если салон не в РТ)', () => {
    expect(localToUtc('2026-07-01', 600, 'Europe/Berlin')).toBe('2026-07-01T08:00:00.000Z');
    expect(localToUtc('2026-01-01', 600, 'Europe/Berlin')).toBe('2026-01-01T09:00:00.000Z');
  });

  it('день недели и проверка даты', () => {
    expect(weekdayOf('2026-10-12')).toBe(1);   // понедельник
    expect(weekdayOf('2026-10-11')).toBe(0);   // воскресенье
    expect(isValidDay('2026-02-30')).toBe(false);
    expect(isValidDay('2026-2-3')).toBe(false);
    expect(isValidDay('2026-02-28')).toBe(true);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});
