// @ts-check
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { boot, registerSalon } from './helpers.js';

let api, close, t;
beforeAll(async () => {
  ({ api, close } = await boot('catalog'));
  t = (await registerSalon(api)).token;
});
afterAll(async () => close());

describe('услуги', () => {
  let svc;

  it('создаёт услугу с длительностью и ценой', async () => {
    const { status, body } = await api('POST', '/api/services', { name: 'Маникюр', durationMin: 45, price: 80 }, t);
    expect(status).toBe(201);
    svc = body.data;
    expect(svc.durationMin).toBe(45);
    expect(svc.price).toBe(80);
    expect(svc.active).toBe(true);
  });

  it('без длительности — 400', async () => {
    const { status, body } = await api('POST', '/api/services', { name: 'Без времени' }, t);
    expect(status).toBe(400);
    expect(body.error).toContain('durationMin');
  });

  it('поле не из схемы — 400', async () => {
    expect((await api('POST', '/api/services', { name: 'X', durationMin: 30, цена: 5 }, t)).status).toBe(400);
  });

  it('меняет цену и прячет из списка', async () => {
    expect((await api('PATCH', `/api/services/${svc.id}`, { price: 90 }, t)).body.data.price).toBe(90);
    expect((await api('PATCH', `/api/services/${svc.id}`, { active: false }, t)).status).toBe(200);
    expect((await api('GET', '/api/services', undefined, t)).body.data.some((s) => s.id === svc.id)).toBe(false);
    expect((await api('GET', '/api/services?all=1', undefined, t)).body.data.some((s) => s.id === svc.id)).toBe(true);
  });

  it('несуществующая услуга — 404', async () => {
    expect((await api('PATCH', '/api/services/sv_nope', { price: 1 }, t)).status).toBe(404);
  });
});

describe('мастера и графики', () => {
  let staff;

  it('создаёт мастера', async () => {
    const { status, body } = await api('POST', '/api/staff', { name: 'Фируза', phone: '+992901112233', color: '#a3e635' }, t);
    expect(status).toBe(201);
    staff = body.data;
    expect(staff.active).toBe(true);
  });

  it('задаёт недельный график и отдаёт его в списке', async () => {
    const days = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startMin: 600, endMin: 1140 }));
    const { status, body } = await api('PUT', `/api/staff/${staff.id}/schedule`, { days }, t);
    expect(status).toBe(200);
    expect(body.data).toHaveLength(5);
    const list = (await api('GET', '/api/staff', undefined, t)).body.data;
    expect(list.find((s) => s.id === staff.id).schedule).toHaveLength(5);
  });

  it('начало позже конца — 400', async () => {
    const { status } = await api('PUT', `/api/staff/${staff.id}/schedule`,
      { days: [{ weekday: 1, startMin: 900, endMin: 600 }] }, t);
    expect(status).toBe(400);
  });

  it('повтор дня недели — 400', async () => {
    const { status } = await api('PUT', `/api/staff/${staff.id}/schedule`,
      { days: [{ weekday: 1, startMin: 540, endMin: 600 }, { weekday: 1, startMin: 700, endMin: 800 }] }, t);
    expect(status).toBe(400);
  });

  it('выходные: добавить, увидеть, убрать', async () => {
    expect((await api('POST', `/api/staff/${staff.id}/days-off`, { day: '2027-03-08', reason: 'праздник' }, t)).status).toBe(201);
    expect((await api('POST', `/api/staff/${staff.id}/days-off`, { day: '2027-13-01' }, t)).status).toBe(400);
    const list = (await api('GET', `/api/staff/${staff.id}/days-off?from=2027-03-01&to=2027-03-31`, undefined, t)).body.data;
    expect(list).toEqual([{ day: '2027-03-08', reason: 'праздник' }]);
    expect((await api('DELETE', `/api/staff/${staff.id}/days-off/2027-03-08`, undefined, t)).status).toBe(200);
    expect((await api('DELETE', `/api/staff/${staff.id}/days-off/2027-03-08`, undefined, t)).status).toBe(404);
  });

  it('уволенный мастер пропадает из списка, но остаётся с ?all=1', async () => {
    expect((await api('PATCH', `/api/staff/${staff.id}`, { active: false }, t)).status).toBe(200);
    expect((await api('GET', '/api/staff', undefined, t)).body.data.some((s) => s.id === staff.id)).toBe(false);
    expect((await api('GET', '/api/staff?all=1', undefined, t)).body.data.some((s) => s.id === staff.id)).toBe(true);
  });
});

describe('настройки салона', () => {
  it('меняет имя, шаг сетки и язык', async () => {
    const { status, body } = await api('PATCH', '/api/salon', { name: 'Нигина', slotStepMin: 30, lang: 'tg' }, t);
    expect(status).toBe(200);
    expect(body.data.slotStepMin).toBe(30);
    expect(body.data.lang).toBe('tg');
  });

  it('странный шаг или зона — 400', async () => {
    expect((await api('PATCH', '/api/salon', { slotStepMin: 7 }, t)).status).toBe(400);
    expect((await api('PATCH', '/api/salon', { tz: 'Mars/Olympus' }, t)).status).toBe(400);
  });
});
