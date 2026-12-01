// @ts-check
/* Напоминания клиентам в Telegram: за сутки и ближе к визиту.

   Сервер на бесплатном хостинге засыпает без запросов, а база (Neon) — через пять минут простоя,
   поэтому проверка идёт редко (раз в TICK_MINUTES и при старте), а окна широкие — чтобы после сна
   догнать пропущенное:
     «за сутки»  — запись начнётся через 6–24 часа и сделана не позже чем за сутки до начала;
     «скоро»     — запись начнётся через 15 минут – 2 часа и сделана не позже чем за 2 часа до начала.
   Условие «сделана заранее» не даёт напоминать о том, что человек записал минуту назад. */

import * as repo from './repo.js';
import * as tg from './telegram.js';
import { summary, texts } from './bot.js';
import { utcToLocal } from './tz.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const KINDS = [
  { kind: '24', fromMs: 6 * HOUR, toMs: 24 * HOUR, leadMs: 24 * HOUR, key: 'remind24' },
  { kind: '2', fromMs: 15 * MIN, toMs: 2 * HOUR, leadMs: 2 * HOUR, key: 'remind2' },
];

/** Разослать всё, что пора. Возвращает число отправленных. send подменяется в тестах. */
export async function tickReminders(now = new Date(), send = tg.sendMessage) {
  let sent = 0;
  for (const { kind, fromMs, toMs, leadMs, key } of KINDS) {
    const from = new Date(now.getTime() + fromMs).toISOString();
    const to = new Date(now.getTime() + toMs).toISOString();
    for (const a of await repo.dueReminders(kind, from, to)) {
      if (Date.parse(a.startsAt) - Date.parse(a.createdAt) < leadMs) continue;   // записался только что
      const salon = await repo.getSalon(a.salonId);
      const L = texts(salon);
      const r = await send(a.clientTgChat, `${L[key]}\n\n${summary(a, salon)}`,
        tg.inline([[tg.btn(L.my, 'my')]]));
      // Отмечаем даже при ошибке отправки (чат заблокировал бота): повторять на каждой проверке незачем.
      await repo.markReminded(a.id, kind);
      if (r?.ok) sent++;
    }
  }
  return sent;
}

// ───────── Повторный визит («пора на осмотр», «пора на чистку»)

const DAY = 24 * HOUR;
/** Дата через n месяцев (31 января + 1 мес. → 28/29 февраля, а не 3 марта). */
export function addMonths(iso, n) {
  const d = new Date(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString();
}

/**
 * Зовём на повторный визит, когда после услуги прошло services.recall_months месяцев.
 * Не зовём (и больше не рассматриваем), если: после визита был такой же, у клиента уже есть запись,
 * срок прошёл больше месяца назад (не рассылаем «долги» при первом включении), данные удалены,
 * нет Telegram. Пишем только днём по времени салона — 9:00–20:00.
 * Возвращает число отправленных.
 */
export async function tickRecalls(now = new Date(), send = tg.sendMessage) {
  let sent = 0;
  const nowIso = now.toISOString();
  const salons = new Map();
  for (const c of await repo.recallCandidates(new Date(now.getTime() - 27 * DAY).toISOString(), nowIso)) {
    const due = addMonths(c.startsAt, c.recallMonths);
    if (due > nowIso) continue;                                      // ещё рано
    const stale = Date.parse(due) < now.getTime() - 31 * DAY;
    if (c.later || c.upcoming || c.deleted || !c.tgChatId || stale) { await repo.markRecalled(c.id); continue; }
    if (!c.reminders) continue;                                       // салон выключил — вдруг включит
    if (!salons.has(c.salonId)) salons.set(c.salonId, await repo.getSalon(c.salonId));
    const salon = salons.get(c.salonId);
    const { minutes } = utcToLocal(nowIso, salon.tz);
    if (minutes < 9 * 60 || minutes >= 20 * 60) continue;             // ночью не пишем — дождёмся утра
    const L = texts(salon);
    const r = await send(c.tgChatId, `${L.recall(tg.esc(c.serviceName), c.recallMonths)}\n\n${tg.esc(salon.name)}`,
      tg.inline([[tg.btn(L.book, `rb:${salon.id}`)]]));
    await repo.markRecalled(c.id);
    if (r?.ok) sent++;
  }
  return sent;
}
