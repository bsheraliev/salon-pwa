// @ts-check
/* Напоминания клиентам в Telegram: за сутки и за два часа до записи. Раз в минуту смотрим
   записи, начало которых попадает в окно (now+23ч, now+24ч] и (now+1ч, now+2ч], без отметки.
   Запись, сделанная позже начала окна, напоминание за этот интервал не получает — и правильно. */

import * as repo from './repo.js';
import * as tg from './telegram.js';
import { summary, texts } from './bot.js';

const HOUR = 3600_000;
const KINDS = [
  { kind: '24', hours: 24, key: 'remind24' },
  { kind: '2', hours: 2, key: 'remind2' },
];

/** Разослать всё, что пора. Возвращает число отправленных. send подменяется в тестах. */
export async function tickReminders(now = new Date(), send = tg.sendMessage) {
  let sent = 0;
  for (const { kind, hours, key } of KINDS) {
    const from = new Date(now.getTime() + (hours - 1) * HOUR).toISOString();
    const to = new Date(now.getTime() + hours * HOUR).toISOString();
    for (const a of await repo.dueReminders(kind, from, to)) {
      const salon = await repo.getSalon(a.salonId);
      const L = texts(salon);
      const r = await send(a.clientTgChat, `${L[key]}\n\n${summary(a, salon)}`,
        tg.inline([[tg.btn(L.my, 'my')]]));
      // Отмечаем даже при ошибке отправки (чат заблокировал бота): повторять каждую минуту незачем.
      await repo.markReminded(a.id, kind);
      if (r?.ok) sent++;
    }
  }
  return sent;
}
