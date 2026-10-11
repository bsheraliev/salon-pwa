// @ts-check
/* Сценарий Telegram-бота записи: /start <slug> → меню → услуга → мастер → день → время →
   (имя → телефон, только в первый раз) → подтверждение. Плюс «Мои записи» с отменой.
   Состояние диалога — в таблице bot_sessions; тексты пока русские (таджикский — T-17). */

import * as repo from './repo.js';
import * as tg from './telegram.js';
import { config } from './config.js';
import { freeSlotsFor, addMin } from './booking.js';
import { normPhone } from '../../contracts/index.js';
import { todayIn, addDays, weekdayOf, utcToLocal } from './tz.js';

const { inline, btn, esc } = tg;

const T = {
  needLink: 'Чтобы записаться, откройте ссылку салона — её дают в самом салоне или в его соцсетях.',
  noSalon: 'Такого салона не нашли. Проверьте ссылку.',
  menu: (name) => `<b>${esc(name)}</b>\nЧто сделать?`,
  book: 'Записаться', my: 'Мои записи', again: 'Записаться ещё', toMenu: 'В меню',
  pickService: 'Выберите услугу:', noServices: 'В салоне пока нет услуг для записи.',
  pickStaff: 'К кому записать?', anyStaff: 'К любому мастеру', noStaff: 'Сейчас нет мастеров для записи.',
  pickDay: 'На какой день?', pickTime: (day) => `Свободное время на ${day}:`,
  noSlots: 'На этот день свободного времени нет. Выберите другой день.',
  askName: 'Как вас зовут?', askPhone: 'Ваш номер телефона — чтобы салон мог связаться. Можно отправить кнопкой ниже.',
  badPhone: 'Не похоже на номер. Введите девять цифр без кода или с +992, либо нажмите кнопку.',
  sharePhone: 'Отправить мой номер',
  confirmTitle: 'Проверьте запись:', confirm: 'Подтвердить', cancelFlow: 'Отмена',
  taken: 'Это время только что заняли. Выберите другое.',
  booked: 'Вы записаны!', cancelled: 'Запись отменена.', notYours: 'Эта запись не ваша.',
  consent: 'Напоминания о записи придут сюда. Салон может присылать и новости; отписаться от них — /stop. Как хранятся данные — /policy.',
  stopped: 'Новости салона вам больше не приходят. Напоминания о ваших записях остаются. Вернуть новости — /resume.',
  resumed: 'Новости салона снова будут приходить.',
  noAppts: 'Ближайших записей нет.', cancelBtn: 'Отменить', moveBtn: 'Перенести',
  moveDay: 'На какой день перенести?', moved: 'Запись перенесена.',
  stale: 'Начнём заново: нажмите «Записаться».',
};
const WD = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
const fmtDay = (day) => `${WD[weekdayOf(day)]} ${Number(day.slice(8))}.${day.slice(5, 7)}`;
const fmtTime = (iso, tz) => { const { minutes: m } = utcToLocal(iso, tz); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const chunk = (arr, n) => arr.reduce((rows, x, i) => { if (i % n === 0) rows.push([]); rows[rows.length - 1].push(x); return rows; }, []);

/** Точка входа: одно обновление от Telegram. */
export async function handleUpdate(update, now = new Date()) {
  if (update?.message) return onMessage(update.message, now);
  if (update?.callback_query) return onCallback(update.callback_query, now);
}

// ───────── Сообщения

async function onMessage(msg, now) {
  const chatId = String(msg.chat.id);
  const userId = String(msg.from?.id || chatId);
  const text = String(msg.text || '').trim();

  const start = /^\/start(?:\s+(\S+))?/.exec(text);
  if (start) {
    if (start[1]) {
      const salon = await repo.getSalonBySlug(start[1]);
      if (!salon) return tg.sendMessage(chatId, T.noSalon);
      await repo.setBotSession(chatId, { salonId: salon.id, tgUserId: userId, state: 'menu' });
      return menu(chatId, salon);
    }
    const s = await repo.getBotSession(chatId);
    return s ? menu(chatId, await repo.getSalon(s.salonId)) : tg.sendMessage(chatId, T.needLink);
  }

  // Согласие на рассылки: действует на все салоны, где клиент записывался через этот аккаунт.
  if (/^\/stop\b/.test(text)) { await repo.setMarketingByTg(userId, false); return tg.sendMessage(chatId, T.stopped); }
  if (/^\/resume\b/.test(text)) { await repo.setMarketingByTg(userId, true); return tg.sendMessage(chatId, T.resumed); }
  if (/^\/policy\b/.test(text)) {
    const url = config.publicUrl ? `${config.publicUrl.replace(/\/$/, '')}/policy.html` : '';
    return tg.sendMessage(chatId, url ? `Политика обработки данных: ${url}` : 'Политика обработки данных — в приложении салона (страница policy.html).');
  }

  const s = await repo.getBotSession(chatId);
  if (!s) return tg.sendMessage(chatId, T.needLink);
  const salon = await repo.getSalon(s.salonId);

  if (s.state === 'name') {
    if (text.length < 2) return tg.sendMessage(chatId, T.askName);
    s.data.name = text.slice(0, 120);
    await repo.setBotSession(chatId, { ...s, state: 'phone' });
    return tg.sendMessage(chatId, T.askPhone, {
      reply_markup: { keyboard: [[{ text: T.sharePhone, request_contact: true }]], one_time_keyboard: true, resize_keyboard: true },
    });
  }
  if (s.state === 'phone') {
    const phone = normPhone(msg.contact?.phone_number || text);
    if (phone.length < 8) return tg.sendMessage(chatId, T.badPhone);
    s.data.phone = phone;
    await repo.setBotSession(chatId, { ...s, state: 'confirm' });
    await tg.sendMessage(chatId, '✓', { reply_markup: { remove_keyboard: true } });
    return showConfirm(chatId, salon, s);
  }
  return menu(chatId, salon);
}

// ───────── Кнопки

async function onCallback(q, now) {
  const chatId = String(q.message?.chat?.id || q.from.id);
  const userId = String(q.from.id);
  const messageId = q.message?.message_id;
  const data = String(q.data || '');
  await tg.answerCallback(q.id);

  const s = await repo.getBotSession(chatId);
  if (!s) return tg.sendMessage(chatId, T.needLink);
  const salon = await repo.getSalon(s.salonId);
  const show = (text, extra) => (messageId ? tg.editMessage(chatId, messageId, text, extra) : tg.sendMessage(chatId, text, extra));
  const save = (state, patch = {}) => repo.setBotSession(chatId, { ...s, tgUserId: userId, state, data: { ...s.data, ...patch } });

  if (data === 'menu') { await save('menu', {}); return show(T.menu(salon.name), menuKeyboard()); }

  if (data === 'book') {
    const services = await repo.listServices(salon.id);
    if (!services.length) return show(T.noServices, menuKeyboard());
    await save('svc', { moveId: undefined, staffId: undefined, day: undefined });
    return show(T.pickService, inline([
      ...services.map((sv) => [btn(`${sv.name} · ${sv.durationMin} мин · ${sv.price} сом.`, `svc:${sv.id}`)]),
      [btn(T.toMenu, 'menu')],
    ]));
  }

  if (data.startsWith('svc:')) {
    const staff = await repo.listStaff(salon.id);
    if (!staff.length) return show(T.noStaff, menuKeyboard());
    await save('staff', { serviceId: data.slice(4) });
    return show(T.pickStaff, inline([
      [btn(T.anyStaff, 'staff:any')],
      ...chunk(staff.map((st) => btn(st.name, `staff:${st.id}`)), 2),
      [btn(T.toMenu, 'menu')],
    ]));
  }

  if (data.startsWith('staff:')) {
    await save('day', { staffId: data.slice(6) === 'any' ? '' : data.slice(6) });
    return show(T.pickDay, dayKeyboard(salon, now));
  }

  if (data.startsWith('day:')) {
    const day = data.slice(4);
    const groups = await slotsFor(salon, s.data, day, now);
    const buttons = groups.flatMap((g) => g.slots.map((sl) =>
      btn(s.data.staffId ? sl.time : `${sl.time} ${g.staffName}`, `slot:${g.staffId}:${sl.min}`)));
    if (!buttons.length) return show(T.noSlots, dayKeyboard(salon, now));
    await save('slot', { day });
    return show(T.pickTime(fmtDay(day)), inline([...chunk(buttons.slice(0, 40), s.data.staffId ? 4 : 2), [btn(T.toMenu, 'menu')]]));
  }

  if (data.startsWith('slot:')) {
    const [, staffId, minStr] = data.split(':');
    if (!s.data.day || !s.data.serviceId) return show(T.stale, menuKeyboard());
    const groups = await slotsFor(salon, { ...s.data, staffId }, s.data.day, now);
    const slot = groups[0]?.slots.find((x) => x.min === Number(minStr));
    if (!slot) return show(T.taken, dayKeyboard(salon, now));
    if (s.data.moveId) {
      // Перенос своей записи: тот же мастер и услуга, новое время.
      const cur = await repo.getAppointment(salon.id, s.data.moveId);
      if (!cur || cur.clientTgUser !== userId || cur.status !== 'booked') return show(T.stale, menuKeyboard());
      try {
        const moved = await repo.updateAppointment(salon.id, cur.id, { startsAt: slot.startsAt, endsAt: addMin(slot.startsAt, Math.round((Date.parse(cur.endsAt) - Date.parse(cur.startsAt)) / 60000)) });
        await save('menu', { moveId: undefined });
        return show(`${T.moved}\n\n${summary(moved, salon)}`, inline([[btn(T.my, 'my'), btn(T.toMenu, 'menu')]]));
      } catch (e) {
        if (e?.status === 409) return show(T.taken, dayKeyboard(salon, now));
        throw e;
      }
    }
    const patch = { slotStaffId: staffId, startsAt: slot.startsAt };
    const known = await repo.findClientByTg(salon.id, userId);
    if (known) {
      await save('confirm', { ...patch, name: known.name, phone: known.phone, clientId: known.id });
      return showConfirm(chatId, salon, { ...s, data: { ...s.data, ...patch, name: known.name, phone: known.phone } }, messageId);
    }
    await save('name', patch);
    return show(T.askName);
  }

  if (data === 'confirm') {
    if (s.state !== 'confirm' || !s.data.startsAt) return show(T.stale, menuKeyboard());
    const service = await repo.getService(salon.id, s.data.serviceId);
    const staff = await repo.getStaff(salon.id, s.data.slotStaffId);
    if (!service || !staff) return show(T.stale, menuKeyboard());
    let client = await repo.findClientByTg(salon.id, userId);
    if (!client) {
      client = await repo.findOrCreateClient(salon.id, { name: s.data.name, phone: s.data.phone });
      await repo.linkClientTg(client.id, userId, chatId);
    }
    try {
      const a = await repo.createAppointment(salon.id, {
        staffId: staff.id, serviceId: service.id, startsAt: s.data.startsAt,
        endsAt: addMin(s.data.startsAt, service.durationMin), price: service.price,
        clientId: client.id, source: 'bot',
      });
      await save('menu', {});
      return show(`${T.booked}\n\n${summary(a, salon)}\n\n<i>${T.consent}</i>`, inline([[btn(T.my, 'my'), btn(T.again, 'book')]]));
    } catch (e) {
      if (e?.status === 409) { await save('day', {}); return show(T.taken, dayKeyboard(salon, now)); }
      throw e;
    }
  }

  if (data === 'my') {
    const client = await repo.findClientByTg(salon.id, userId);
    const list = client ? await repo.listUpcomingForClient(salon.id, client.id, now.toISOString()) : [];
    if (!list.length) return show(T.noAppts, menuKeyboard());
    const label = (a) => `${fmtDay(utcToLocal(a.startsAt, salon.tz).day)} ${fmtTime(a.startsAt, salon.tz)}`;
    return show(list.map((a) => `• ${summary(a, salon)}`).join('\n\n'),
      inline([
        ...list.map((a) => [btn(`${T.moveBtn} ${label(a)}`, `move:${a.id}`), btn(`${T.cancelBtn} ${label(a)}`, `cancel:${a.id}`)]),
        [btn(T.toMenu, 'menu')],
      ]));
  }

  if (data.startsWith('move:')) {
    const a = await repo.getAppointment(salon.id, data.slice(5));
    if (!a || a.clientTgUser !== userId || a.status !== 'booked') return show(T.notYours, menuKeyboard());
    await save('day', { moveId: a.id, serviceId: a.serviceId, staffId: a.staffId });
    return show(T.moveDay, dayKeyboard(salon, now));
  }

  if (data.startsWith('cancel:')) {
    const a = await repo.getAppointment(salon.id, data.slice(7));
    if (!a || a.clientTgUser !== userId) return show(T.notYours, menuKeyboard());
    if (a.status === 'booked') await repo.updateAppointment(salon.id, a.id, { status: 'cancelled' });
    return show(T.cancelled, inline([[btn(T.again, 'book'), btn(T.my, 'my')]]));
  }

  return menu(chatId, salon);
}

// ───────── Помощники

const menuKeyboard = () => inline([[btn(T.book, 'book'), btn(T.my, 'my')]]);
const menu = (chatId, salon) => tg.sendMessage(chatId, T.menu(salon.name), menuKeyboard());

function dayKeyboard(salon, now) {
  const today = todayIn(salon.tz, now);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  return inline([...chunk(days.map((d) => btn(fmtDay(d), `day:${d}`)), 4), [btn(T.toMenu, 'menu')]]);
}

async function slotsFor(salon, data, day, now) {
  const service = await repo.getService(salon.id, data.serviceId);
  if (!service || !service.active) return [];
  let staff = await repo.listStaff(salon.id);
  if (data.staffId) staff = staff.filter((x) => x.id === data.staffId);
  return (await freeSlotsFor(salon, service, staff, day, now)).filter((g) => g.slots.length);
}

async function showConfirm(chatId, salon, s, messageId = null) {
  const service = await repo.getService(salon.id, s.data.serviceId);
  const staff = await repo.getStaff(salon.id, s.data.slotStaffId);
  const { day } = utcToLocal(s.data.startsAt, salon.tz);
  const text = `${T.confirmTitle}\n\n<b>${esc(service?.name)}</b> · ${service?.price} сом.\n`
    + `Мастер: ${esc(staff?.name)}\nКогда: ${fmtDay(day)} в ${fmtTime(s.data.startsAt, salon.tz)}\n`
    + `Клиент: ${esc(s.data.name)}, ${esc(s.data.phone)}`;
  const kb = inline([[btn(T.confirm, 'confirm'), btn(T.cancelFlow, 'menu')]]);
  return messageId ? tg.editMessage(chatId, messageId, text, kb) : tg.sendMessage(chatId, text, kb);
}

/** Одна строка о записи: день, время, услуга, мастер. */
export function summary(a, salon) {
  const { day } = utcToLocal(a.startsAt, salon.tz);
  return `${fmtDay(day)} в ${fmtTime(a.startsAt, salon.tz)} — ${esc(a.serviceName)}, мастер ${esc(a.staffName)} (${esc(salon.name)})`;
}
