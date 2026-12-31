// @ts-check
/* Бонусные визиты на случайных данных: проверяются правила, а не один пример.
 * Генератор с постоянным зерном: упало — упадёт снова на том же месте. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { boot, seedSalon, futureDay } from './helpers.js';
import { localToUtc, addDays } from '../src/tz.js';

let api, close, t, staff, service;
const monday = futureDay(1);
let n = 0;
const nextAt = () => { const i = n++; return localToUtc(addDays(monday, Math.floor(i / 48) * 7 + Math.floor((i % 48) / 8)), 540 + (i % 8) * 60, 'Asia/Dushanbe'); };

beforeAll(async () => {
  ({ api, close } = await boot('bonus-random'));
  ({ token: t, staff, service } = await seedSalon(api));
});
afterAll(async () => close());

const every = async (k) => expect((await api('PATCH', '/api/salon', { bonusEvery: k }, t)).status).toBe(200);
const book = async (extra) => {
  const r = await api('POST', '/api/appointments', { staffId: staff.id, serviceId: service.id, startsAt: nextAt(), ...extra }, t);
  expect(r.status).toBe(201);
  return r.body.data;
};
const set = async (a, status) => {
  const r = await api('PATCH', `/api/appointments/${a.id}`, { status }, t);
  expect(r.status).toBe(200);
  return r.body.data;
};
let phone = 0;
const newcomer = (name) => book({ clientName: name, clientPhone: '93 ' + String(1000000 + phone++) });
/** Все визиты клиента — из журнала, как их видит салон. */
const visits = async (list) => Promise.all(list.map(async (a) => {
  const { appointments } = (await api('GET', `/api/appointments?date=${a.startsAt.slice(0, 10)}`, undefined, t)).body.data;
  return appointments.find((x) => x.id === a.id);
}));
const free = (list) => list.filter((a) => a.isBonus && a.status === 'done').length;
/** @param {number} seed */
const random = (seed) => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

describe('найденные случаи', () => {
  it('клиент записан на шесть визитов вперёд — третий и шестой бесплатные', async () => {
    await every(3);
    const all = [await newcomer('Вперёд')];
    for (let i = 0; i < 5; i++) all.push(await book({ clientId: all[0].clientId }));
    for (const a of all) await set(a, 'done');
    expect((await visits(all)).map((a) => a.price)).toEqual([100, 100, 0, 100, 100, 0]);
  });

  it('бонусный отменили, выдали новый, старый вернули — бесплатный остаётся один', async () => {
    await every(3);
    const a = await newcomer('Возврат'), c = { clientId: a.clientId };
    await set(a, 'done'); await set(await book(c), 'done');
    const first = await book(c);
    await set(first, 'cancelled');
    const second = await book(c);
    expect([first.isBonus, second.isBonus]).toEqual([true, true]);
    await set(second, 'done');
    const back = await set(first, 'done');
    expect(back.isBonus).toBe(false);
    expect(back.price).toBe(100);
  });

  it('состоявшийся бонусный отметили неявкой по ошибке и вернули — он снова бесплатный', async () => {
    await every(3);
    const a = await newcomer('Ошибка'), c = { clientId: a.clientId };
    await set(a, 'done'); await set(await book(c), 'done');
    const bonus = await book(c); await set(bonus, 'done');
    const later = await book(c);
    await set(bonus, 'no_show');
    expect((await visits([later]))[0].isBonus).toBe(true);
    const back = await set(bonus, 'done');
    expect([back.isBonus, back.price]).toEqual([true, 0]);
    const after = (await visits([later]))[0];
    expect([after.isBonus, after.price]).toEqual([false, 100]);
  });
});

describe('случайная жизнь клиента', () => {
  it('визиты по порядку, отмены и неявки: бесплатен ровно каждый N-й состоявшийся', async () => {
    const r = random(20261231);
    for (let k = 0; k < 12; k++) {
      const N = 2 + Math.floor(r() * 4);
      await every(N);
      const all = [await newcomer('Случай ' + k)], queue = [...all];
      for (let step = 0; step < 24; step++) {
        if (!queue.length || (queue.length < 6 && r() < 0.5)) {
          const a = await book({ clientId: all[0].clientId }); all.push(a); queue.push(a);
        } else {
          const x = r();
          await set(/** @type {any} */ (queue.shift()), x < 0.7 ? 'done' : x < 0.85 ? 'cancelled' : 'no_show');
        }
      }
      const now = await visits(all), done = now.filter((a) => a.status === 'done');
      expect(done.map((a) => a.isBonus), `клиент ${k}, каждый ${N}-й`).toEqual(done.map((_, i) => (i + 1) % N === 0));
      for (const a of now) expect(a.price, `клиент ${k}`).toBe(a.isBonus ? 0 : 100);
    }
  }, 60_000);

  it('с возвратом отменённых: бесплатных не больше, чем заработано', async () => {
    const r = random(5);
    for (let k = 0; k < 12; k++) {
      const N = 2 + Math.floor(r() * 3);
      await every(N);
      const all = [await newcomer('Возвраты ' + k)], status = new Map([[all[0].id, 'booked']]);
      for (let step = 0; step < 26; step++) {
        const a = all[Math.floor(r() * all.length)], was = status.get(a.id);
        let next = '';
        if (r() < 0.4) { const b = await book({ clientId: all[0].clientId }); all.push(b); status.set(b.id, 'booked'); }
        else if (was === 'booked') next = r() < 0.6 ? 'done' : r() < 0.5 ? 'cancelled' : 'no_show';
        else if (was !== 'done') next = r() < 0.5 ? 'done' : 'booked';
        if (next) { await set(a, next); status.set(a.id, next); }
      }
      const now = await visits(all), done = now.filter((a) => a.status === 'done').length;
      expect(free(now), `клиент ${k}, каждый ${N}-й, состоялось ${done}`).toBeLessThanOrEqual(Math.floor(done / N));
      for (const a of now) expect(a.price, `клиент ${k}`).toBe(a.isBonus ? 0 : 100);
    }
  }, 60_000);
});
