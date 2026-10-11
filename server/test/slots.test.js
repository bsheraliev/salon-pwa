// @ts-check
import { describe, it, expect } from 'vitest';
import { freeSlots, overlaps, ceilToStep } from '../src/slots.js';

const work = { startMin: 540, endMin: 1080 };   // 09:00–18:00

describe('расчёт свободных слотов', () => {
  it('выходной — пусто', () => {
    expect(freeSlots({ work: null, durationMin: 30, stepMin: 15, busy: [] })).toEqual([]);
  });

  it('услуга длиннее смены — пусто', () => {
    expect(freeSlots({ work, durationMin: 600, stepMin: 15, busy: [] })).toEqual([]);
  });

  it('последний слот заканчивается ровно в конец смены', () => {
    const s = freeSlots({ work, durationMin: 60, stepMin: 30, busy: [] });
    expect(s[0]).toBe(540);
    expect(s.at(-1)).toBe(1020);
    expect(s).toHaveLength(17);
  });

  it('занятый интервал вырезает все пересекающиеся старты', () => {
    const s = freeSlots({ work, durationMin: 60, stepMin: 15, busy: [{ startMin: 600, endMin: 660 }] });
    expect(s).toContain(540);
    expect(s).not.toContain(555);
    expect(s).not.toContain(600);
    expect(s).not.toContain(645);
    expect(s).toContain(660);
  });

  it('сегодня — не раньше текущего времени', () => {
    const s = freeSlots({ work, durationMin: 30, stepMin: 15, busy: [], notBeforeMin: 900 });
    expect(s[0]).toBe(900);
  });

  it('пересечение полуинтервалов и округление к шагу', () => {
    expect(overlaps(600, 660, 660, 720)).toBe(false);
    expect(overlaps(600, 660, 659, 720)).toBe(true);
    expect(ceilToStep(547, 15)).toBe(555);
    expect(ceilToStep(555, 15)).toBe(555);
  });
});
