// @ts-check
/* Пачка одновременных запросов против предела попыток. База здесь отвечает с задержкой, как на проде:
   на мгновенной SQLite запросы выстраиваются в очередь сами, и ошибка не видна. */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';

vi.mock('../src/repo.js', async (original) => {
  const real = /** @type {any} */ (await original());
  const slow = (fn) => async (...a) => { await new Promise((r) => setTimeout(r, 20)); return fn(...a); };
  return { ...real, findUserByPhone: slow(real.findUserByPhone), findUserById: slow(real.findUserById) };
});
import { boot, registerSalon } from './helpers.js';

let api, close;
beforeAll(async () => { ({ api, close } = await boot('burst')); });
afterAll(async () => close());

const burst = (n, send) => Promise.all(Array.from({ length: n }, (_, i) => send(i)));
const count = (list, status) => list.filter((r) => r.status === status).length;

describe('пачка одновременных попыток', () => {
  it('вход: до проверки пароля доходят пять из сорока, потом закрыто и верному паролю', async () => {
    const { phone, password } = await registerSalon(api);
    const res = await burst(40, (i) => api('POST', '/api/auth/login', { phone, password: `wrong-${i}` }));
    expect([count(res, 401), count(res, 429)]).toEqual([5, 35]);
    expect((await api('POST', '/api/auth/login', { phone, password })).status).toBe(429);
  });

  it('смена пароля: старый пароль пачкой не подобрать', async () => {
    const { token } = await registerSalon(api);
    const res = await burst(20, (i) => api('POST', '/api/auth/password', { oldPassword: `wrong-${i}`, newPassword: 'secret456' }, token));
    expect([count(res, 400), count(res, 429)]).toEqual([5, 15]);
  });

  it('удачные входы предел не расходуют', async () => {
    const { phone, password } = await registerSalon(api);
    for (let i = 0; i < 8; i++) expect((await api('POST', '/api/auth/login', { phone, password })).status).toBe(200);
  });
});
