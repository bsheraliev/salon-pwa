// @ts-check
/* Отправка рассылок: на каждой проверке (раз в TICK_MINUTES) берём рассылки, у которых пришло
   время, и отправляем их пачками до конца (с потолком на проход).
   Лимит частоты — не чаще одного письма клиенту в MAILING_GAP_DAYS; отписавшиеся пропускаются.
   Telegram разрешает ~30 сообщений в секунду, но пачка в 20 за минуту — спокойный темп,
   который не выглядит спамом и не упирается в лимиты при нескольких салонах. */

import * as repo from './repo.js';
import * as tg from './telegram.js';
import { config } from './config.js';
import { texts } from './bot.js';

export const BATCH = 20;
/** Потолок на один проход: 15 пачек = 300 сообщений на рассылку. Остальное уйдёт следующим проходом. */
const MAX_BATCHES = 15;

/** Подстановки в тексте: {name} — имя клиента, {salon} — название салона. */
export function renderText(text, { name, salon }) {
  return String(text).replace(/\{name\}/g, name || '').replace(/\{salon\}/g, salon || '');
}

/** Один проход. Возвращает число отправленных. send подменяется в тестах. */
export async function tickMailings(now = new Date(), send = tg.sendMessage) {
  const nowIso = now.toISOString();
  const gapMs = config.mailingGapDays * 86400000;
  let sentTotal = 0;
  for (const m of await repo.dueMailings(nowIso)) {
    if (m.status === 'scheduled') await repo.setMailingStatus(m.id, 'sending');
    const salon = await repo.getSalon(m.salonId);
    for (let batch = 0; batch < MAX_BATCHES; batch++) {
    const items = await repo.pendingItems(m.id, BATCH);
    if (!items.length) break;
    for (const it of items) {
      if (!it.tgChatId) { await repo.finishItem(m.id, it.id, 'skipped', 'нет Telegram'); continue; }
      if (!it.marketingOk) { await repo.finishItem(m.id, it.id, 'skipped', 'отписан'); continue; }
      if (it.lastMailingAt && now.getTime() - Date.parse(it.lastMailingAt) < gapMs) {
        await repo.finishItem(m.id, it.id, 'skipped', `уже получал за ${config.mailingGapDays} дн.`);
        continue;
      }
      const r = await send(it.tgChatId, `${tg.esc(renderText(m.text, { name: it.name, salon: salon.name }))}\n\n${texts(salon).unsubscribe}`);
      if (r?.ok) {
        await repo.finishItem(m.id, it.id, 'sent', '', nowIso);
        await repo.touchClientMailing(it.clientId, nowIso);
        sentTotal++;
      } else {
        await repo.finishItem(m.id, it.id, 'failed', String(r?.description || 'ошибка отправки').slice(0, 120));
      }
    }
    }
    if (await repo.countPending(m.id) === 0) await repo.setMailingStatus(m.id, 'done', nowIso);
  }
  return sentTotal;
}
