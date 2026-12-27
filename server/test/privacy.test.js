// @ts-check
/* T-31: согласие на обработку данных и удаление данных клиента по требованию. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { boot, seedSalon, registerSalon, futureDay, nextPhone } from './helpers.js';
import { localToUtc, addDays } from '../src/tz.js';

const TZ = 'Asia/Dushanbe';
let api, close, base, t, staff, service;
const monday = futureDay(1);

beforeAll(async () => {
  ({ api, close, base } = await boot('privacy'));
  ({ token: t, staff, service } = await seedSalon(api));
});
afterAll(async () => close());

const book = (startsAt, extra) => api('POST', '/api/appointments', { staffId: staff.id, serviceId: service.id, startsAt, ...extra }, t);

describe('согласие, отмеченное салоном', () => {
  it('клиент, записанный по телефону, без отметки о согласии; салон её ставит один раз', async () => {
    const a = (await book(localToUtc(monday, 600, TZ), { clientName: 'Зебо', clientPhone: '93 010 20 30' })).body.data;
    let c = (await api('GET', `/api/clients/${a.clientId}`, undefined, t)).body.data;
    expect(c.consentAt).toBe('');
    c = (await api('PATCH', `/api/clients/${a.clientId}`, { consent: true }, t)).body.data;
    expect(c.consentSrc).toBe('salon');
    const first = c.consentAt;
    expect(first).toBeTruthy();
    // повторная отметка дату не меняет
    c = (await api('PATCH', `/api/clients/${a.clientId}`, { consent: true, note: 'любит чай' }, t)).body.data;
    expect(c.consentAt).toBe(first);
    expect(c.note).toBe('любит чай');
  });
});

describe('удаление данных клиента', () => {
  let clientId, pastId, futureId;

  beforeAll(async () => {
    const past = (await book(new Date(Date.now() - 3 * 86400000).toISOString(), { clientName: 'Мадина', clientPhone: '93 040 50 60', note: 'аллергия на краску' })).body.data;
    clientId = past.clientId; pastId = past.id;
    await api('PATCH', `/api/appointments/${pastId}`, { status: 'done' }, t);
    futureId = (await book(localToUtc(addDays(monday, 1), 600, TZ), { clientId })).body.data.id;
    await api('PATCH', `/api/clients/${clientId}`, { birthday: '1990-05-05', note: 'постоянная' }, t);
  });

  it('мастер удалить не может', async () => {
    const u = (await api('POST', '/api/users', { name: 'М', phone: nextPhone(), password: 'master1', role: 'master' }, t)).body.data;
    const login = (await api('POST', '/api/auth/login', { phone: u.phone, password: 'master1' })).body.data;
    expect((await api('DELETE', `/api/clients/${clientId}`, undefined, login.token)).status).toBe(403);
  });

  it('удаление стирает имя, телефон, день рождения и заметки, отменяет будущие записи', async () => {
    expect((await api('DELETE', `/api/clients/${clientId}`, undefined, t)).status).toBe(200);
    const c = (await api('GET', `/api/clients/${clientId}`, undefined, t)).body.data;
    expect(c).toMatchObject({ name: 'Данные удалены', phone: '', note: '', birthday: '', tgUserId: '', deleted: true, marketingOk: false });
    expect((await api('GET', `/api/appointments/${futureId}`, undefined, t)).body.data.status).toBe('cancelled');
    const past = (await api('GET', `/api/appointments/${pastId}`, undefined, t)).body.data;
    expect(past.status).toBe('done');                 // визит остаётся для отчётов
    expect(past.note).toBe('');
    expect(past.clientName).toBe('Данные удалены');
    expect(past.clientPhone).toBe('');
  });

  it('незаконченный диалог бота с именем и телефоном тоже стирается', async () => {
    const repo = await import('../src/repo.js');
    const salonId = (await api('GET', '/api/salon', undefined, t)).body.data.id;
    const c = await repo.createClient(salonId, { name: 'Из бота', phone: '+992930707070', tgUserId: '4242', tgChatId: '4242' });
    await repo.setBotSession('4242', { salonId, tgUserId: '4242', state: 'confirm', data: { name: 'Из бота', phone: '+992930707070' } });
    expect((await api('DELETE', `/api/clients/${c.id}`, undefined, t)).status).toBe(200);
    expect(await repo.getBotSession('4242')).toBeFalsy();
  });

  it('удалённого нет в поиске и в копии салона нет его имени и телефона', async () => {
    expect((await api('GET', '/api/clients?q=мадина', undefined, t)).body.data).toEqual([]);
    expect((await api('GET', '/api/clients?q=040', undefined, t)).body.data).toEqual([]);
    const dump = JSON.stringify((await api('GET', '/api/salon/export', undefined, t)).body.data);
    expect(dump).not.toContain('Мадина');
    expect(dump).not.toContain('+992930405060');
    expect(dump).not.toContain('аллергия');
  });

  it('тот же телефон потом — это новый клиент, старую карточку править нельзя', async () => {
    const again = (await book(localToUtc(addDays(monday, 2), 600, TZ), { clientName: 'Мадина', clientPhone: '93 040 50 60' })).body.data;
    expect(again.clientId).not.toBe(clientId);
    expect((await api('PATCH', `/api/clients/${clientId}`, { name: 'Вернули' }, t)).status).toBe(400);
  });

  it('чужой салон удалить не может; несуществующий клиент — 404', async () => {
    const other = await registerSalon(api, { salonName: 'Чужой' });
    const mine = (await api('GET', '/api/clients?q=зебо', undefined, t)).body.data[0];
    expect((await api('DELETE', `/api/clients/${mine.id}`, undefined, other.token)).status).toBe(404);
    expect((await api('DELETE', '/api/clients/cl_nope', undefined, t)).status).toBe(404);
    expect((await api('GET', '/api/clients?q=зебо', undefined, t)).body.data).toHaveLength(1);
  });
});

describe('политика', () => {
  it('страница политики называет место хранения, права и способ удаления', async () => {
    const html = await (await fetch(base + '/policy.html')).text();
    for (const s of ['Германи', 'согласи', 'удалить', '/stop', 'трансграничн', 'снимки', 'здоровье', 'Render', 'Neon', 'GitHub', 'родитель']) expect(html).toContain(s);
    expect(html).not.toContain('Данные о здоровье, документах и платёжных картах сервис не собирает');
  });
});
