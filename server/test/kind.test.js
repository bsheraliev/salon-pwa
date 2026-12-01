// @ts-check
/* Тип заведения: салон или клиника. Логика одна, меняются только слова. */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { boot, registerSalon, nextPhone } from './helpers.js';

let api, close;
beforeAll(async () => ({ api, close } = await boot('kind')));
afterAll(async () => close());

describe('тип заведения', () => {
  it('по умолчанию — салон', async () => {
    const reg = await registerSalon(api);
    expect(reg.salon.kind).toBe('salon');
  });

  it('регистрация клиники сохраняет тип, «кто я» его возвращает', async () => {
    const { status, body } = await api('POST', '/api/auth/register', {
      salonName: 'Клиника Vita', name: 'Владелец', phone: nextPhone(), password: 'secret123', kind: 'clinic',
    });
    expect(status).toBe(201);
    expect(body.data.salon.kind).toBe('clinic');
    const me = await api('GET', '/api/auth/me', undefined, body.data.token);
    expect(me.body.data.salon.kind).toBe('clinic');
  });

  it('неизвестный тип — 400', async () => {
    const { status } = await api('POST', '/api/auth/register', {
      salonName: 'Х', name: 'Х', phone: nextPhone(), password: 'secret123', kind: 'garage',
    });
    expect(status).toBe(400);
  });

  it('владелец меняет тип в настройках, остальное не трогается', async () => {
    const reg = await registerSalon(api, { salonName: 'Ситора' });
    const r = await api('PATCH', '/api/salon', { kind: 'clinic' }, reg.token);
    expect(r.status).toBe(200);
    expect(r.body.data.kind).toBe('clinic');
    expect(r.body.data.name).toBe('Ситора');
    const back = await api('PATCH', '/api/salon', { name: 'Ситора 2' }, reg.token);
    expect(back.body.data.kind).toBe('clinic');
  });

  it('бот у клиники говорит «врач» и «клиника», у салона — как раньше', async () => {
    const { texts } = await import('../src/bot.js');
    expect(texts({ lang: 'ru', kind: 'clinic' }).anyStaff).toBe('К любому врачу');
    expect(texts({ lang: 'ru', kind: 'clinic' }).unsubscribe).toContain('клиники');
    expect(texts({ lang: 'tg', kind: 'clinic' }).lblStaff).toBe('Духтур');
    expect(texts({ lang: 'ru', kind: 'salon' }).anyStaff).toBe('К любому мастеру');
    expect(texts({ lang: 'ru' }).lblStaff).toBe('Мастер');
    // Тексты без отличий у клиники те же, что у салона
    expect(texts({ lang: 'ru', kind: 'clinic' }).book).toBe('Записаться');
  });
});
