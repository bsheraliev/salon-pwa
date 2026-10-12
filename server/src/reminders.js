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
