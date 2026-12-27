// @ts-check
/* #30, клиника: кабинеты как ресурс, снимки и фото пациента, напоминание о повторном визите, /staff в боте. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { boot, seedSalon, futureDay } from './helpers.js';

let api, close;
beforeAll(async () => ({ api, close } = await boot('clinic')));
afterAll(async () => close());

const at = (day, hhmm) => new Date(`${day}T${hhmm}:00+05:00`).toISOString();   // Душанбе

describe('кабинеты', () => {
  let s, doc2, room, day;
  beforeAll(async () => {
    s = await seedSalon(api);
    day = futureDay(2);   // вторник
    room = (await api('POST', '/api/rooms', { name: 'Кабинет 1' }, s.token)).body.data;
    doc2 = (await api('POST', '/api/staff', { name: 'Врач 2', roomId: room.id }, s.token)).body.data;
    await api('PUT', `/api/staff/${doc2.id}/schedule`, { days: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMin: 540, endMin: 1080 })) }, s.token);
    await api('PATCH', `/api/staff/${s.staff.id}`, { roomId: room.id }, s.token);
  });

  it('кабинет создаётся и виден в списке, мастеру назначается', async () => {
    const list = (await api('GET', '/api/rooms', undefined, s.token)).body.data;
    expect(list.map((r) => r.name)).toContain('Кабинет 1');
    const st = (await api('GET', `/api/staff/${doc2.id}`, undefined, s.token)).body.data;
    expect(st.roomId).toBe(room.id);
  });

  it('чужой или несуществующий кабинет мастеру не назначить', async () => {
    const r = await api('PATCH', `/api/staff/${doc2.id}`, { roomId: 'rm_nope' }, s.token);
    expect(r.status).toBe(404);
  });

  it('два врача не попадут в один кабинет в одно время', async () => {
    const a = await api('POST', '/api/appointments', { staffId: s.staff.id, serviceId: s.service.id, startsAt: at(day, '10:00'), clientName: 'Пациент А' }, s.token);
    expect(a.status).toBe(201);
    expect(a.body.data.roomId).toBe(room.id);
    expect(a.body.data.roomName).toBe('Кабинет 1');
    // Другой врач, тот же кабинет, пересечение на полчаса
    const b = await api('POST', '/api/appointments', { staffId: doc2.id, serviceId: s.service.id, startsAt: at(day, '10:30'), clientName: 'Пациент Б' }, s.token);
    expect(b.status).toBe(409);
    expect(b.body.error).toMatch(/кабинет/);
  });

  it('свободное время врача учитывает занятость его кабинета', async () => {
    const r = await api('GET', `/api/slots?date=${day}&serviceId=${s.service.id}&staffId=${doc2.id}`, undefined, s.token);
    const times = r.body.data[0].slots.map((x) => x.time);
    expect(times).not.toContain('10:00');
    expect(times).not.toContain('10:30');
    expect(times).toContain('11:00');
  });

  it('запись без кабинета (кабинет снят) не мешает', async () => {
    const c = await api('POST', '/api/appointments', { staffId: doc2.id, serviceId: s.service.id, startsAt: at(day, '10:00'), clientName: 'Пациент В', roomId: '' }, s.token);
    expect(c.status).toBe(201);
    expect(c.body.data.roomId).toBe('');
  });

  it('перенос в занятый кабинет — 409, в свободное время — можно', async () => {
    const d = (await api('POST', '/api/appointments', { staffId: doc2.id, serviceId: s.service.id, startsAt: at(day, '14:00'), clientName: 'Пациент Г' }, s.token)).body.data;
    const bad = await api('PATCH', `/api/appointments/${d.id}`, { startsAt: at(day, '10:00') }, s.token);
    expect(bad.status).toBe(409);
    const good = await api('PATCH', `/api/appointments/${d.id}`, { startsAt: at(day, '15:00') }, s.token);
    expect(good.status).toBe(200);
  });

  it('десять одновременных записей разных врачей в один кабинет — проходит одна', async () => {
    const day2 = futureDay(3);
    const docs = [s.staff.id, doc2.id];
    const res = await Promise.all(Array.from({ length: 10 }, (_, i) => api('POST', '/api/appointments', {
      staffId: docs[i % 2], serviceId: s.service.id, startsAt: at(day2, '12:00'), clientName: `Гонка ${i}`,
    }, s.token)));
    expect(res.filter((r) => r.status === 201)).toHaveLength(1);
    expect(res.filter((r) => r.status === 409)).toHaveLength(9);
  });
});

describe('снимки и фото пациента', () => {
  let s, client;
  // Минимальный настоящий PNG 1×1
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
  beforeAll(async () => {
    s = await seedSalon(api);
    client = (await api('POST', '/api/clients', { name: 'Пациент Файлов' }, s.token)).body.data;
  });

  it('без согласия в карточке снимок не принимается', async () => {
    expect((await api('POST', `/api/clients/${client.id}/files`, { kind: 'xray', mime: 'image/png', data: PNG }, s.token)).status).toBe(400);
    expect((await api('GET', `/api/clients/${client.id}/files`, undefined, s.token)).body.data).toHaveLength(0);
  });

  it('загружается, виден в списке без данных, отдаётся целиком', async () => {
    const up = await api('POST', `/api/clients/${client.id}/files`, { kind: 'xray', mime: 'image/png', data: PNG, note: 'зуб 36', consent: true }, s.token);
    expect(up.status).toBe(201);
    const card = (await api('GET', `/api/clients/${client.id}`, undefined, s.token)).body.data;
    expect(card.consentAt).toBeTruthy();
    expect(card.consentSrc).toBe('salon');
    const list = (await api('GET', `/api/clients/${client.id}/files`, undefined, s.token)).body.data;
    expect(list).toHaveLength(1);
    expect(list[0].data).toBeUndefined();
    expect(list[0].note).toBe('зуб 36');
    const one = (await api('GET', `/api/files/${up.body.data.id}`, undefined, s.token)).body.data;
    expect(one.data).toBe(PNG);
  });

  it('тип не совпадает с содержимым — 400; не картинка — 400', async () => {
    expect((await api('POST', `/api/clients/${client.id}/files`, { kind: 'xray', mime: 'image/jpeg', data: PNG }, s.token)).status).toBe(400);
    expect((await api('POST', `/api/clients/${client.id}/files`, { kind: 'xray', mime: 'image/png', data: 'aGVsbG8=' }, s.token)).status).toBe(400);
    expect((await api('POST', `/api/clients/${client.id}/files`, { kind: 'pdf', mime: 'image/png', data: PNG }, s.token)).status).toBe(400);
  });

  it('чужой салон файл не видит', async () => {
    const other = await seedSalon(api);
    const list = (await api('GET', `/api/clients/${client.id}/files`, undefined, s.token)).body.data;
    expect((await api('GET', `/api/files/${list[0].id}`, undefined, other.token)).status).toBe(404);
    expect((await api('GET', `/api/clients/${client.id}/files`, undefined, other.token)).status).toBe(404);
  });

  it('удаление данных клиента удаляет и снимки', async () => {
    await api('DELETE', `/api/clients/${client.id}`, undefined, s.token);
    const list = (await api('GET', `/api/clients/${client.id}/files`, undefined, s.token)).body.data;
    expect(list).toHaveLength(0);
  });
});

describe('повторный визит', () => {
  it('зовёт через N месяцев после услуги, один раз; не зовёт, если уже записан', async () => {
    const repo = await import('../src/repo.js');
    const { tickRecalls, addMonths } = await import('../src/reminders.js');
    const s = await seedSalon(api);
    await api('PATCH', `/api/services/${s.service.id}`, { recallMonths: 6 }, s.token);
    const past = '2026-03-10T05:00:00.000Z';   // визит 10 марта, 10:00 Душанбе
    const mk = async (name, chat, h = 5) => {
      const c = (await api('POST', '/api/clients', { name }, s.token)).body.data;
      if (chat) await repo.linkClientTg(c.id, chat, chat);
      const a = await repo.createAppointment(s.salon.id, { staffId: s.staff.id, serviceId: s.service.id, clientId: c.id,
        startsAt: past.replace('T05', `T0${h}`), endsAt: past.replace('T05', `T0${h + 1}`), price: 100 });
      await repo.updateAppointment(s.salon.id, a.id, { status: 'done' });
      return c;
    };
    await mk('Позовём', '7001');
    const booked = await mk('Уже записан', '7002', 7);
    await repo.createAppointment(s.salon.id, { staffId: s.staff.id, serviceId: s.service.id, clientId: booked.id,
      startsAt: '2026-12-20T05:00:00.000Z', endsAt: '2026-12-20T06:00:00.000Z', price: 100 });

    const sent = [];
    const send = async (chat, text, extra) => { sent.push({ chat, text, extra }); return { ok: true }; };
    // 9 сентября — ещё рано (срок 10 сентября)
    expect(await tickRecalls(new Date('2026-09-09T07:00:00Z'), send)).toBe(0);
    // 10 сентября, 12:00 Душанбе — пора
    const now = new Date(addMonths(past, 6).replace('05:00', '07:00'));
    expect(await tickRecalls(now, send)).toBe(1);
    expect(sent[0].chat).toBe('7001');
    expect(sent[0].text).toMatch(/повторный визит/);
    expect(JSON.stringify(sent[0].extra)).toContain(`rb:${s.salon.id}`);
    // Второй раз — уже не зовём
    expect(await tickRecalls(now, send)).toBe(0);
  });

  it('ночью не пишет; у клиники — «профилактический осмотр»', async () => {
    const repo = await import('../src/repo.js');
    const { tickRecalls } = await import('../src/reminders.js');
    const s = await seedSalon(api);
    await api('PATCH', '/api/salon', { kind: 'clinic' }, s.token);
    await api('PATCH', `/api/services/${s.service.id}`, { recallMonths: 1 }, s.token);
    const c = (await api('POST', '/api/clients', { name: 'Ночной' }, s.token)).body.data;
    await repo.linkClientTg(c.id, '7100', '7100');
    const a = await repo.createAppointment(s.salon.id, { staffId: s.staff.id, serviceId: s.service.id, clientId: c.id,
      startsAt: '2026-05-04T05:00:00.000Z', endsAt: '2026-05-04T06:00:00.000Z', price: 100 });
    await repo.updateAppointment(s.salon.id, a.id, { status: 'done' });
    const sent = [];
    const send = async (chat, text) => { sent.push(text); return { ok: true }; };
    expect(await tickRecalls(new Date('2026-06-04T20:00:00Z'), send)).toBe(0);   // 01:00 Душанбе
    expect(await tickRecalls(new Date('2026-06-05T06:00:00Z'), send)).toBe(1);   // 11:00
    expect(sent[0]).toMatch(/профилактический осмотр/);
  });

  it('старые «долги» при первом включении не рассылаются', async () => {
    const repo = await import('../src/repo.js');
    const { tickRecalls } = await import('../src/reminders.js');
    const s = await seedSalon(api);
    await api('PATCH', `/api/services/${s.service.id}`, { recallMonths: 1 }, s.token);
    const c = (await api('POST', '/api/clients', { name: 'Давний' }, s.token)).body.data;
    await repo.linkClientTg(c.id, '7200', '7200');
    const a = await repo.createAppointment(s.salon.id, { staffId: s.staff.id, serviceId: s.service.id, clientId: c.id,
      startsAt: '2025-01-10T05:00:00.000Z', endsAt: '2025-01-10T06:00:00.000Z', price: 100 });
    await repo.updateAppointment(s.salon.id, a.id, { status: 'done' });
    const send = async () => ({ ok: true });
    expect(await tickRecalls(new Date('2026-06-05T06:00:00Z'), send)).toBe(0);
  });
});

describe('бот: приложение для сотрудников', () => {
  it('/staff без публичного адреса честно говорит, что открыть в браузере', async () => {
    const { texts } = await import('../src/bot.js');
    expect(texts({ lang: 'ru' }).staffNoUrl).toMatch(/браузере/);
    expect(texts({ lang: 'ru', kind: 'clinic' }).staffApp).toMatch(/клиники/);
  });
});
