// @ts-check
/* Главный инвариант продукта: двойная запись невозможна. Плюс слоты, журнал, статусы, перенос. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { boot, seedSalon, futureDay } from './helpers.js';
import { localToUtc, addDays } from '../src/tz.js';

const TZ = 'Asia/Dushanbe';
let api, close, t, staff, service;
const monday = futureDay(1);
const sunday = futureDay(0);
const at = (min) => localToUtc(monday, min, TZ);

beforeAll(async () => {
  ({ api, close } = await boot('booking'));
  ({ token: t, staff, service } = await seedSalon(api));
});
afterAll(async () => close());

const slots = async (day = monday, extra = '') =>
  (await api('GET', `/api/slots?date=${day}&serviceId=${service.id}${extra}`, undefined, t)).body.data;
const book = (startsAt, extra = {}) =>
  api('POST', '/api/appointments', { staffId: staff.id, serviceId: service.id, startsAt, clientName: 'Нигора', ...extra }, t);

describe('свободные слоты', () => {
  it('понедельник 09:00–18:00, услуга 60 мин, шаг 15 → 33 слота', async () => {
    const [m] = await slots();
    expect(m.staffId).toBe(staff.id);
    expect(m.slots).toHaveLength(33);
    expect(m.slots[0]).toEqual({ min: 540, time: '09:00', startsAt: at(540) });
    expect(m.slots.at(-1).time).toBe('17:00');
  });

  it('воскресенье без графика — пусто', async () => {
    expect((await slots(sunday))[0].slots).toEqual([]);
  });

  it('прошедший рабочий день в журнале салона открыт — визит можно внести задним числом', async () => {
    let past = addDays(new Date().toISOString().slice(0, 10), -2);     // позавчера по UTC — прошлое в любой зоне
    while (new Date(past + 'T00:00:00Z').getUTCDay() !== 1) past = addDays(past, -1);   // ближайший прошедший понедельник
    expect((await slots(past))[0].slots.length).toBe(33);
  });

  it('выходной день убирает слоты, снятие выходного возвращает', async () => {
    await api('POST', `/api/staff/${staff.id}/days-off`, { day: monday }, t);
    expect((await slots())[0].slots).toEqual([]);
    await api('DELETE', `/api/staff/${staff.id}/days-off/${monday}`, undefined, t);
    expect((await slots())[0].slots).toHaveLength(33);
  });

  it('неизвестная дата или услуга — 400/404', async () => {
    expect((await api('GET', `/api/slots?date=12.10.2026&serviceId=${service.id}`, undefined, t)).status).toBe(400);
    expect((await api('GET', `/api/slots?date=${monday}&serviceId=sv_nope`, undefined, t)).status).toBe(404);
  });
});

describe('создание записи', () => {
  let first;

  it('запись на 10:00 — 201, конец через 60 минут, цена из услуги, клиент заведён', async () => {
    const { status, body } = await book(at(600), { clientPhone: '93 555 66 77', note: 'первый визит' });
    expect(status).toBe(201);
    first = body.data;
    expect(first.endsAt).toBe(at(660));
    expect(first.price).toBe(100);
    expect(first.status).toBe('booked');
    expect(first.clientName).toBe('Нигора');
    expect(first.clientPhone).toBe('+992935556677');
    const clients = (await api('GET', '/api/clients?q=ниго', undefined, t)).body.data;
    expect(clients).toHaveLength(1);
    expect(clients[0].id).toBe(first.clientId);
  });

  it('занятое время исчезает из слотов (пересечения по длительности тоже)', async () => {
    const times = (await slots())[0].slots.map((s) => s.time);
    expect(times).toHaveLength(26);
    expect(times).toContain('09:00');          // заканчивается ровно в 10:00 — можно
    expect(times).not.toContain('09:15');      // наехала бы на 10:00
    expect(times).not.toContain('10:00');
    expect(times).not.toContain('10:45');
    expect(times).toContain('11:00');          // начинается, когда первая закончилась
  });

  it('то же время второй раз — 409', async () => {
    expect((await book(at(600))).status).toBe(409);
  });

  it('пересечение по длительности — 409, стык — 201', async () => {
    expect((await book(at(630))).status).toBe(409);   // 10:30 внутри 10:00–11:00
    expect((await book(at(570))).status).toBe(409);   // 09:30–10:30 наезжает
    expect((await book(at(660))).status).toBe(201);   // 11:00 — сразу после
  });

  it('десять одновременных запросов на одно время — ровно одна запись', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => book(at(840), { clientName: `Клиент ${i}` })));
    const codes = results.map((r) => r.status).sort();
    expect(codes.filter((c) => c === 201)).toHaveLength(1);
    expect(codes.filter((c) => c === 409)).toHaveLength(9);
  });

  it('тот же клиент по телефону не дублируется', async () => {
    await book(at(960), { clientName: 'Нигора Н.', clientPhone: '+992 93 555-66-77' });
    expect((await api('GET', '/api/clients?q=', undefined, t)).body.data.filter((c) => c.phone === '+992935556677')).toHaveLength(1);
  });

  it('без клиента, с чужим мастером или кривым временем — 400/404', async () => {
    expect((await api('POST', '/api/appointments', { staffId: staff.id, serviceId: service.id, startsAt: at(1020) }, t)).status).toBe(400);
    expect((await book(at(1020), { staffId: 'st_nope' })).status).toBe(404);
    expect((await book('вчера')).status).toBe(400);
  });

  it('журнал дня: мастер с рабочим окном и записи в минутах от полуночи', async () => {
    const { status, body } = await api('GET', `/api/appointments?date=${monday}`, undefined, t);
    expect(status).toBe(200);
    expect(body.data.date).toBe(monday);
    expect(body.data.staff[0].work).toEqual({ startMin: 540, endMin: 1080 });
    const mine = body.data.appointments.find((a) => a.id === first.id);
    expect(mine.startMin).toBe(600);
    expect(mine.endMin).toBe(660);
    expect(body.data.appointments.map((a) => a.startMin)).toEqual([600, 660, 840, 960]);
  });

  it('статусы: пришёл, неявка; отмена освобождает время', async () => {
    expect((await api('PATCH', `/api/appointments/${first.id}`, { status: 'done' }, t)).body.data.status).toBe('done');
    expect((await api('PATCH', `/api/appointments/${first.id}`, { status: 'cancelled' }, t)).body.data.status).toBe('cancelled');
    expect((await slots())[0].slots.map((s) => s.time)).toContain('10:00');
    const again = await book(at(600), { clientName: 'Новый клиент' });
    expect(again.status).toBe(201);
    // вернуть отменённую на занятое время нельзя
    expect((await api('PATCH', `/api/appointments/${first.id}`, { status: 'booked' }, t)).status).toBe(409);
  });

  it('перенос: на занятое — 409, на свободное — 200 с пересчётом конца', async () => {
    const list = (await api('GET', `/api/appointments?date=${monday}`, undefined, t)).body.data.appointments;
    const eleven = list.find((a) => a.startMin === 660);
    expect((await api('PATCH', `/api/appointments/${eleven.id}`, { startsAt: at(840) }, t)).status).toBe(409);
    const moved = (await api('PATCH', `/api/appointments/${eleven.id}`, { startsAt: at(900) }, t)).body.data;
    expect(moved.startsAt).toBe(at(900));
    expect(moved.endsAt).toBe(at(960));
    // освободившиеся 11:00 снова в слотах
    expect((await slots())[0].slots.map((s) => s.time)).toContain('11:00');
  });

  it('история визитов клиента', async () => {
    const { body } = await api('GET', `/api/clients/${first.clientId}`, undefined, t);
    expect(body.data.name).toBe('Нигора');
    expect(body.data.visits.length).toBeGreaterThanOrEqual(2);
  });

  it('поиск клиентов отдаёт число визитов и последний визит (отменённые не считаются)', async () => {
    const list = (await api('GET', '/api/clients?q=ниго', undefined, t)).body.data;
    const nigora = list.find((c) => c.id === first.clientId);
    expect(nigora.visits).toBeGreaterThanOrEqual(1);
    expect(nigora.lastVisit).toBeTruthy();
    const detail = (await api('GET', `/api/clients/${first.clientId}`, undefined, t)).body.data;
    expect(nigora.visits).toBe(detail.visits.filter((v) => v.status !== 'cancelled').length);
    expect(nigora.lastVisit).toBe(detail.visits.filter((v) => v.status !== 'cancelled').map((v) => v.startsAt).sort().at(-1));
  });
});

describe('неделя журнала', () => {
  it('семь дней с понедельника: окна мастера по дням, записи с днём и минутами', async () => {
    const { status, body } = await api('GET', `/api/journal/week?start=${monday}`, undefined, t);
    expect(status).toBe(200);
    expect(body.data.days).toHaveLength(7);
    expect(body.data.days[0].date).toBe(monday);
    expect(body.data.days[6].date).toBe(addDays(monday, 6));
    expect(body.data.days[0].work[staff.id]).toEqual({ startMin: 540, endMin: 1080 });
    expect(body.data.days[6].work[staff.id]).toBeNull();
    const mondayAppts = body.data.appointments.filter((a) => a.day === monday);
    expect(mondayAppts.length).toBeGreaterThanOrEqual(3);
    expect(mondayAppts.every((a) => a.startMin >= 540 && a.endMin <= 1080)).toBe(true);
    expect(body.data.staff.some((s) => s.id === staff.id)).toBe(true);
  });

  it('неделя может начинаться с любого дня; кривая дата — 400', async () => {
    const wed = futureDay(3);
    const { body } = await api('GET', `/api/journal/week?start=${wed}`, undefined, t);
    expect(body.data.days[0].date).toBe(wed);
    expect(body.data.days).toHaveLength(7);
    expect((await api('GET', '/api/journal/week?start=2026-13-40', undefined, t)).status).toBe(400);
  });

  it('фильтр по мастеру отдаёт только его записи', async () => {
    const other = (await api('POST', '/api/staff', { name: 'Другой мастер' }, t)).body.data;
    const { body } = await api('GET', `/api/journal/week?start=${monday}&staffId=${other.id}`, undefined, t);
    expect(body.data.appointments).toEqual([]);
  });
});
