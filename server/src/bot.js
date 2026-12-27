// @ts-check
/* Сценарий Telegram-бота записи: /start <slug> → меню → услуга → мастер → день → время →
   (имя → телефон, только в первый раз) → подтверждение. Плюс «Мои записи» с отменой и переносом,
   /stop и /resume для рассылок, /policy. Состояние диалога — в таблице bot_sessions.
   Язык — язык салона (ru | tg); таджикский текст — черновик до проверки носителем. */

import * as repo from './repo.js';
import * as tg from './telegram.js';
import { config } from './config.js';
import { newResetToken } from './auth.js';
import { freeSlotsFor, addMin } from './booking.js';
import { normPhone } from '../../contracts/index.js';
import { todayIn, addDays, weekdayOf, utcToLocal } from './tz.js';

const { inline, btn, esc } = tg;

export const TEXTS = {
  ru: {
    needLink: 'Чтобы записаться, откройте ссылку салона — её дают в самом салоне или в его соцсетях.',
    noSalon: 'Такого салона не нашли. Проверьте ссылку.',
    menu: (name) => `<b>${esc(name)}</b>\nЧто сделать?`,
    book: 'Записаться', my: 'Мои записи', again: 'Записаться ещё', toMenu: 'В меню',
    pickService: 'Выберите услугу:', noServices: 'В салоне пока нет услуг для записи.',
    pickStaff: 'К кому записать?', anyStaff: 'К любому мастеру', noStaff: 'Сейчас нет мастеров для записи.',
    pickDay: 'На какой день?', pickTime: (day) => `Свободное время на ${day}:`,
    noSlots: 'На этот день свободного времени нет. Выберите другой день.',
    consentAsk: 'Чтобы записать вас, салону нужны ваше имя и номер телефона. Они хранятся в сервисе записи на сервере в Германии и нужны только для записи, напоминаний и связи с вами; посторонним не передаются. Подробнее — /policy.\n\nВы согласны на обработку этих данных?',
    agree: 'Согласен',
    askName: 'Как вас зовут?', askPhone: 'Ваш номер телефона — чтобы салон мог связаться. Можно отправить кнопкой ниже.',
    badPhone: 'Не похоже на номер. Введите девять цифр без кода или с +992, либо нажмите кнопку.',
    sharePhone: 'Отправить мой номер',
    confirmTitle: 'Проверьте запись:', confirm: 'Подтвердить', cancelFlow: 'Отмена',
    lblStaff: 'Мастер', lblWhen: 'Когда', lblClient: 'Клиент', at: 'в', masterWord: 'мастер',
    taken: 'Это время только что заняли. Выберите другое.',
    tooMany: 'У вас уже много будущих записей. Отмените лишние или позвоните нам.',
    phoneUnverified: 'Номер введён вручную и не подтверждён: такой уже есть в другой карточке. Проверьте, тот ли это человек.',
    booked: 'Вы записаны!', cancelled: 'Запись отменена.', notYours: 'Эта запись не ваша.',
    consent: 'Напоминания о записи придут сюда. Как хранятся данные — /policy.',
    stopped: 'Новости салона вам больше не приходят. Напоминания о ваших записях остаются. Вернуть новости — /resume.',
    resumed: 'Новости салона снова будут приходить.',
    policy: 'Политика обработки данных', policyNoUrl: 'Политика обработки данных — в приложении салона (страница policy.html).',
    noAppts: 'Ближайших записей нет.', cancelBtn: 'Отменить', moveBtn: 'Перенести',
    moveDay: 'На какой день перенести?', moved: 'Запись перенесена.',
    stale: 'Начнём заново: нажмите «Записаться».', openApp: 'Открыть приложение',
    remind24: 'Напоминаем о вашей записи.', remind2: 'Скоро ваша запись.',
    bonusThis: '🎁 Этот визит — бонусный, бесплатно.', bonusLeft: (n) => `До бесплатного визита осталось: ${n}.`,
    unsubscribe: 'Отписаться от новостей салона: /stop',
    recall: (service, months) => `Пора на повторный визит: <b>${service}</b>. С прошлого раза прошло ${months} мес.`,
    staffApp: 'Приложение для сотрудников: журнал, пациенты и записи. Вход — по телефону и паролю, которые выдал владелец.',
    staffAppBtn: 'Открыть журнал', staffNoUrl: 'У сервера не задан публичный адрес — откройте приложение в браузере.',
    news: 'Получать новости', newsOn: 'Готово: новости будут приходить сюда. Отключить — /stop.',
    pwdAsk: 'Новый пароль для входа в журнал. Нажмите кнопку ниже и отправьте свой номер — тот, с которым вы входите.',
    pwdNotOwn: 'Нужен ваш собственный номер — нажмите кнопку «Отправить мой номер».',
    pwdNone: 'С этим номером входа в журнал нет. Если вы входите с другим номером, новый пароль задаст владелец салона: «Настройки» → «Пользователи».',
    pwdLink: 'Нажмите кнопку и придумайте новый пароль. Ссылка работает 30 минут и один раз. Никому её не пересылайте.',
    pwdBtn: 'Задать новый пароль', pwdPrivate: 'Напишите /password в личном чате со мной.',
    min: 'мин', som: 'сом.',
    wd: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'],
  },
  tg: {
    needLink: 'Барои қайд шудан пайванди салонро кушоед — онро дар худи салон ё дар шабакаҳои иҷтимоии он медиҳанд.',
    noSalon: 'Чунин салон ёфт нашуд. Пайвандро санҷед.',
    menu: (name) => `<b>${esc(name)}</b>\nЧӣ кор кунем?`,
    book: 'Қайд шудан', my: 'Қайдҳои ман', again: 'Боз қайд шудан', toMenu: 'Ба меню',
    pickService: 'Хизматро интихоб кунед:', noServices: 'Дар салон ҳоло хизмат барои қайд нест.',
    pickStaff: 'Ба кӣ қайд кунем?', anyStaff: 'Ба ҳар усто', noStaff: 'Ҳоло усто барои қайд нест.',
    pickDay: 'Ба кадом рӯз?', pickTime: (day) => `Вақти холӣ барои ${day}:`,
    noSlots: 'Дар ин рӯз вақти холӣ нест. Рӯзи дигарро интихоб кунед.',
    consentAsk: 'Барои қайд кардан ба салон ном ва рақами телефони шумо лозим аст. Онҳо дар хидмати қайд дар сервер дар Олмон нигоҳ дошта мешаванд ва танҳо барои қайд, хотиррасонӣ ва тамос бо шумо лозиманд; ба бегонагон дода намешаванд. Муфассал — /policy.\n\nШумо ба коркарди ин маълумот розӣ ҳастед?',
    agree: 'Розӣ ҳастам',
    askName: 'Номи шумо чист?', askPhone: 'Рақами телефони шумо — то салон тавонад тамос гирад. Бо тугмаи поён фиристодан мумкин.',
    badPhone: 'Ба рақам монанд нест. Нӯҳ рақам бе код ё бо +992 нависед, ё тугмаро пахш кунед.',
    sharePhone: 'Рақами маро фиристодан',
    confirmTitle: 'Қайдро санҷед:', confirm: 'Тасдиқ', cancelFlow: 'Бекор',
    lblStaff: 'Усто', lblWhen: 'Кай', lblClient: 'Мизоҷ', at: 'соати', masterWord: 'усто',
    taken: 'Ин вақтро ҳозир банд карданд. Дигареро интихоб кунед.',
    tooMany: 'Шумо аллакай қайдҳои зиёд доред. Қайдҳои нолозимро бекор кунед ё ба мо занг занед.',
    phoneUnverified: 'Рақам дастӣ навишта шудааст ва тасдиқ нашудааст: чунин рақам дар корти дигар ҳаст. Санҷед, ки ҳамон шахс аст ё не.',
    booked: 'Шумо қайд шудед!', cancelled: 'Қайд бекор шуд.', notYours: 'Ин қайд аз они шумо нест.',
    consent: 'Хотиррасониҳо дар бораи қайд ба ин ҷо меоянд. Чӣ тавр маълумот нигоҳ дошта мешавад — /policy.',
    stopped: 'Хабарҳои салон дигар ба шумо намеоянд. Хотиррасониҳо дар бораи қайдҳои шумо мемонанд. Баргардонидани хабарҳо — /resume.',
    resumed: 'Хабарҳои салон боз меоянд.',
    policy: 'Сиёсати коркарди маълумот', policyNoUrl: 'Сиёсати коркарди маълумот — дар барномаи салон (саҳифаи policy.html).',
    noAppts: 'Қайдҳои наздик нест.', cancelBtn: 'Бекор кардан', moveBtn: 'Гузаронидан',
    moveDay: 'Ба кадом рӯз гузаронем?', moved: 'Қайд гузаронида шуд.',
    stale: 'Аз нав сар мекунем: «Қайд шудан»-ро пахш кунед.', openApp: 'Кушодани барнома',
    remind24: 'Дар бораи қайди шумо хотиррасон мекунем.', remind2: 'Қайди шумо наздик аст.',
    bonusThis: '🎁 Ин ташриф — бонусӣ, ройгон.', bonusLeft: (n) => `То ташрифи ройгон монд: ${n}.`,
    unsubscribe: 'Аз хабарҳои салон даст кашидан: /stop',
    recall: (service, months) => `Вақти ташрифи такрорӣ расид: <b>${service}</b>. Аз дафъаи гузашта ${months} моҳ гузашт.`,
    staffApp: 'Барнома барои кормандон: ҷадвал, мизоҷон ва қайдҳо. Воридшавӣ — бо телефон ва рамзе, ки соҳиб додааст.',
    staffAppBtn: 'Кушодани ҷадвал', staffNoUrl: 'Суроғаи умумии сервер муайян нашудааст — барномаро дар браузер кушоед.',
    news: 'Гирифтани хабарҳо', newsOn: 'Тайёр: хабарҳо ба ин ҷо меоянд. Хомӯш кардан — /stop.',
    pwdAsk: 'Рамзи нав барои воридшавӣ ба ҷадвал. Тугмаи поёнро пахш карда, рақами худро фиристед — ҳамонеро, ки бо он ворид мешавед.',
    pwdNotOwn: 'Рақами худи шумо лозим аст — тугмаи «Рақами маро фиристодан»-ро пахш кунед.',
    pwdNone: 'Бо ин рақам воридшавӣ ба ҷадвал нест. Агар бо рақами дигар ворид шавед, рамзи навро соҳиби салон медиҳад: «Танзимот» → «Корбарон».',
    pwdLink: 'Тугмаро пахш карда, рамзи нав созед. Пайванд 30 дақиқа ва як бор кор мекунад. Онро ба касе нафиристед.',
    pwdBtn: 'Рамзи нав гузоштан', pwdPrivate: 'Ба ман дар чати шахсӣ /password нависед.',
    min: 'дақ.', som: 'сомонӣ',
    wd: ['яш', 'дш', 'сш', 'чш', 'пш', 'ҷм', 'шб'],
  },
};

/** Клиника (salons.kind = 'clinic'): поверх обычных текстов — клиника и врач вместо салона и
    мастера. needLink и noSalon остаются общими: заведение ещё не известно. Таджикский — черновик. */
export const CLINIC_TEXTS = {
  ru: {
    noServices: 'В клинике пока нет услуг для записи.',
    anyStaff: 'К любому врачу', noStaff: 'Сейчас нет врачей для записи.',
    consentAsk: 'Чтобы записать вас, клинике нужны ваше имя и номер телефона. Врач может добавить в вашу карточку заметки и снимки. Всё это хранится в сервисе записи на сервере в Германии и нужно только для приёма, напоминаний и связи с вами; посторонним не передаётся. За ребёнка соглашается родитель. Подробнее — /policy.\n\nВы согласны на обработку этих данных?',
    askPhone: 'Ваш номер телефона — чтобы клиника могла связаться. Можно отправить кнопкой ниже.',
    lblStaff: 'Врач', lblClient: 'Пациент', masterWord: 'врач',
    consent: 'Напоминания о записи придут сюда. Как хранятся данные — /policy.',
    stopped: 'Новости клиники вам больше не приходят. Напоминания о ваших записях остаются. Вернуть новости — /resume.',
    resumed: 'Новости клиники снова будут приходить.',
    policyNoUrl: 'Политика обработки данных — в приложении клиники (страница policy.html).',
    unsubscribe: 'Отписаться от новостей клиники: /stop',
    recall: (service, months) => `Пора на профилактический осмотр: <b>${service}</b> — с прошлого визита прошло ${months} мес.`,
    staffApp: 'Приложение для сотрудников клиники: журнал, пациенты и записи. Вход — по телефону и паролю, которые выдал владелец.',
  },
  tg: {
    noServices: 'Дар клиника ҳоло хизмат барои қайд нест.',
    anyStaff: 'Ба ҳар духтур', noStaff: 'Ҳоло духтур барои қайд нест.',
    consentAsk: 'Барои қайд кардан ба клиника ном ва рақами телефони шумо лозим аст. Духтур метавонад ба варақаи шумо қайдҳо ва аксҳо илова кунад. Ҳамаи ин дар хидмати қайд дар сервер дар Олмон нигоҳ дошта мешавад ва танҳо барои қабул, хотиррасонӣ ва тамос бо шумо лозим аст; ба бегонагон дода намешавад. Барои кӯдак волидайн розигӣ медиҳад. Муфассал — /policy.\n\nШумо ба коркарди ин маълумот розӣ ҳастед?',
    askPhone: 'Рақами телефони шумо — то клиника тавонад тамос гирад. Бо тугмаи поён фиристодан мумкин.',
    lblStaff: 'Духтур', masterWord: 'духтур',
    consent: 'Хотиррасониҳо дар бораи қайд ба ин ҷо меоянд. Чӣ тавр маълумот нигоҳ дошта мешавад — /policy.',
    stopped: 'Хабарҳои клиника дигар ба шумо намеоянд. Хотиррасониҳо дар бораи қайдҳои шумо мемонанд. Баргардонидани хабарҳо — /resume.',
    resumed: 'Хабарҳои клиника боз меоянд.',
    policyNoUrl: 'Сиёсати коркарди маълумот — дар барномаи клиника (саҳифаи policy.html).',
    unsubscribe: 'Аз хабарҳои клиника даст кашидан: /stop',
    recall: (service, months) => `Вақти муоинаи профилактикӣ расид: <b>${service}</b> — аз ташрифи гузашта ${months} моҳ гузашт.`,
  },
};
const MERGED = {
  ru: { ...TEXTS.ru, ...CLINIC_TEXTS.ru },
  tg: { ...TEXTS.tg, ...CLINIC_TEXTS.tg },
};

/** Тексты на языке салона и под его тип; без салона — русский, салонный. */
export const texts = (salon) => {
  const lang = TEXTS[salon?.lang] ? salon.lang : 'ru';
  return salon?.kind === 'clinic' ? MERGED[lang] : TEXTS[lang];
};

const fmtDay = (day, L) => `${L.wd[weekdayOf(day)]} ${Number(day.slice(8))}.${day.slice(5, 7)}`;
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
  const session = await repo.getBotSession(chatId);
  const salon = session ? await repo.getSalon(session.salonId) : null;
  const L = texts(salon);

  const start = /^\/start(?:\s+(\S+))?/.exec(text);
  if (start) {
    if (start[1]) {
      const target = await repo.getSalonBySlug(start[1]);
      if (!target) return tg.sendMessage(chatId, L.noSalon);
      await repo.setBotSession(chatId, { salonId: target.id, tgUserId: userId, state: 'menu' });
      return menu(chatId, target);
    }
    return salon ? menu(chatId, salon) : tg.sendMessage(chatId, L.needLink);
  }

  // Согласие на рассылки: действует на все салоны, где клиент записывался через этот аккаунт.
  if (/^\/stop\b/.test(text)) { await repo.setMarketingByTg(userId, false); return tg.sendMessage(chatId, L.stopped); }
  if (/^\/resume\b/.test(text)) { await repo.setMarketingByTg(userId, true); return tg.sendMessage(chatId, L.resumed); }
  // Приложение для сотрудников (администратор, врач/мастер) — тот же журнал, внутри Telegram.
  if (/^\/staff\b/.test(text)) {
    if (!config.publicUrl) return tg.sendMessage(chatId, L.staffNoUrl);
    return tg.sendMessage(chatId, L.staffApp, inline([[{ text: L.staffAppBtn, web_app: { url: `${config.publicUrl.replace(/\/$/, '')}/` } }]]));
  }
  if (/^\/policy\b/.test(text)) {
    const url = config.publicUrl ? `${config.publicUrl.replace(/\/$/, '')}/policy.html` : '';
    return tg.sendMessage(chatId, url ? `${L.policy}: ${url}` : L.policyNoUrl);
  }

  // Забытый пароль сотрудника или владельца. Салон для этого не нужен: ищем по подтверждённому номеру.
  if (/^\/password\b/.test(text)) {
    if (chatId !== userId) return tg.sendMessage(chatId, L.pwdPrivate);
    if (!config.publicUrl) return tg.sendMessage(chatId, L.staffNoUrl);
    if (session) await repo.setBotSession(chatId, { ...session, state: 'password', data: {} });
    return tg.sendMessage(chatId, L.pwdAsk, shareKeyboard(L));
  }
  if (msg.contact && chatId === userId && (!session || session.state === 'password')) {
    return sendResetLink(chatId, userId, msg.contact, session, L);
  }

  if (!session || !salon) return tg.sendMessage(chatId, L.needLink);
  const s = session;

  if (s.state === 'name') {
    if (text.length < 2) return tg.sendMessage(chatId, L.askName);
    s.data.name = text.slice(0, 120);
    await repo.setBotSession(chatId, { ...s, state: 'phone' });
    return tg.sendMessage(chatId, L.askPhone, shareKeyboard(L));
  }
  if (s.state === 'phone') {
    const phone = normPhone(msg.contact?.phone_number || text);
    if (phone.length < 8) return tg.sendMessage(chatId, L.badPhone);
    s.data.phone = phone;
    // Подтверждён только свой контакт: чужой можно переслать, а номер текстом — набрать любой.
    s.data.phoneVerified = !!msg.contact && String(msg.contact.user_id || '') === userId;
    await repo.setBotSession(chatId, { ...s, state: 'confirm' });
    await tg.sendMessage(chatId, '✓', { reply_markup: { remove_keyboard: true } });
    return showConfirm(chatId, salon, s);
  }
  return menu(chatId, salon);
}

/** Кнопки под подтверждением записи; «Получать новости» — тем, кто ещё не соглашался. */
export const afterBooking = (L, client, row) => (client.marketingOk ? [row] : [row, [btn(L.news, 'news')]]);

const shareKeyboard = (L) => ({
  reply_markup: { keyboard: [[{ text: L.sharePhone, request_contact: true }]], one_time_keyboard: true, resize_keyboard: true },
});

/** Ссылка сброса — только на номер самого отправителя: чужой контакт можно переслать. */
async function sendResetLink(chatId, userId, contact, session, L) {
  if (String(contact.user_id || '') !== userId) return tg.sendMessage(chatId, L.pwdNotOwn, shareKeyboard(L));
  if (session) await repo.setBotSession(chatId, { ...session, state: 'menu', data: {} });
  await tg.sendMessage(chatId, '✓', { reply_markup: { remove_keyboard: true } });
  const found = await repo.findUserByPhone(normPhone(contact.phone_number));
  if (!found || !found.user.active || !config.publicUrl) return tg.sendMessage(chatId, L.pwdNone);
  const url = `${config.publicUrl.replace(/\/$/, '')}/#reset=${newResetToken(found)}`;
  return tg.sendMessage(chatId, L.pwdLink, inline([[{ text: L.pwdBtn, url }]]));
}

// ───────── Кнопки

async function onCallback(q, now) {
  const chatId = String(q.message?.chat?.id || q.from.id);
  const userId = String(q.from.id);
  const messageId = q.message?.message_id;
  let data = String(q.data || '');
  await tg.answerCallback(q.id);

  // «Записаться» из напоминания о повторном визите: бот общий, поэтому салон — в самой кнопке.
  if (data.startsWith('rb:')) {
    const target = await repo.getSalon(data.slice(3));
    if (!target) return tg.sendMessage(chatId, TEXTS.ru.needLink);
    await repo.setBotSession(chatId, { salonId: target.id, tgUserId: userId, state: 'menu' });
    data = 'book';
  }

  const s = await repo.getBotSession(chatId);
  if (!s) return tg.sendMessage(chatId, TEXTS.ru.needLink);
  const salon = await repo.getSalon(s.salonId);
  const L = texts(salon);
  const show = (text, extra) => (messageId ? tg.editMessage(chatId, messageId, text, extra) : tg.sendMessage(chatId, text, extra));
  const save = (state, patch = {}) => repo.setBotSession(chatId, { ...s, tgUserId: userId, state, data: { ...s.data, ...patch } });

  if (data === 'menu') { await save('menu', {}); return show(L.menu(salon.name), mainKeyboard(L, salon)); }

  /* Где выбора нет — выбор не предлагаем. Шаг «мастер»: один мастер подставляется сам, и бот сразу
     спрашивает день. `head` — строка об услуге, если её шаг тоже был пропущен: клиент должен видеть,
     на что записывается. */
  const stepStaff = async (service, patch = {}, head = '') => {
    const staff = await repo.listStaff(salon.id);
    if (!staff.length) return show(L.noStaff, menuKeyboard(L));
    if (staff.length === 1) {
      await save('day', { ...patch, serviceId: service.id, staffId: staff[0].id });
      const line = `${head || `<b>${esc(service.name)}</b>`}, ${L.masterWord} ${esc(staff[0].name)}`;
      return show(`${line}\n\n${L.pickDay}`, dayKeyboard(salon, now, L));
    }
    await save('staff', { ...patch, serviceId: service.id });
    return show(`${head ? `${head}\n\n` : ''}${L.pickStaff}`, inline([
      [btn(L.anyStaff, 'staff:any')],
      ...chunk(staff.map((st) => btn(st.name, `staff:${st.id}`)), 2),
      [btn(L.toMenu, 'menu')],
    ]));
  };

  if (data === 'book') {
    const services = await repo.listServices(salon.id);
    if (!services.length) return show(L.noServices, menuKeyboard(L));
    const reset = { moveId: undefined, staffId: undefined, day: undefined };
    if (services.length === 1) {
      const sv = services[0];
      return stepStaff(sv, reset, `<b>${esc(sv.name)}</b> · ${sv.durationMin} ${L.min} · ${sv.price} ${L.som}`);
    }
    await save('svc', reset);
    return show(L.pickService, inline([
      ...services.map((sv) => [btn(`${sv.name} · ${sv.durationMin} ${L.min} · ${sv.price} ${L.som}`, `svc:${sv.id}`)]),
      [btn(L.toMenu, 'menu')],
    ]));
  }

  if (data.startsWith('svc:')) {
    const service = await repo.getService(salon.id, data.slice(4));
    if (!service || !service.active) return show(L.stale, menuKeyboard(L));
    return stepStaff(service);
  }

  if (data.startsWith('staff:')) {
    await save('day', { staffId: data.slice(6) === 'any' ? '' : data.slice(6) });
    return show(L.pickDay, dayKeyboard(salon, now, L));
  }

  if (data.startsWith('day:')) {
    const day = data.slice(4);
    const groups = await slotsFor(salon, s.data, day, now);
    const buttons = groups.flatMap((g) => g.slots.map((sl) =>
      btn(s.data.staffId ? sl.time : `${sl.time} ${g.staffName}`, `slot:${g.staffId}:${sl.min}`)));
    if (!buttons.length) return show(L.noSlots, dayKeyboard(salon, now, L));
    await save('slot', { day });
    return show(L.pickTime(fmtDay(day, L)), inline([...chunk(buttons.slice(0, 40), s.data.staffId ? 4 : 2), [btn(L.toMenu, 'menu')]]));
  }

  if (data.startsWith('slot:')) {
    const [, staffId, minStr] = data.split(':');
    if (!s.data.day || !s.data.serviceId) return show(L.stale, menuKeyboard(L));
    const groups = await slotsFor(salon, { ...s.data, staffId }, s.data.day, now);
    const slot = groups[0]?.slots.find((x) => x.min === Number(minStr));
    if (!slot) return show(L.taken, dayKeyboard(salon, now, L));
    if (s.data.moveId) {
      // Перенос своей записи: тот же мастер и услуга, новое время.
      const cur = await repo.getAppointment(salon.id, s.data.moveId);
      if (!cur || cur.clientTgUser !== userId || cur.status !== 'booked') return show(L.stale, menuKeyboard(L));
      try {
        const moved = await repo.updateAppointment(salon.id, cur.id, { startsAt: slot.startsAt, endsAt: addMin(slot.startsAt, Math.round((Date.parse(cur.endsAt) - Date.parse(cur.startsAt)) / 60000)) });
        await save('menu', { moveId: undefined });
        return show(`${L.moved}\n\n${summary(moved, salon)}`, inline([[btn(L.my, 'my'), btn(L.toMenu, 'menu')]]));
      } catch (e) {
        if (e?.status === 409) return show(L.taken, dayKeyboard(salon, now, L));
        throw e;
      }
    }
    const patch = { slotStaffId: staffId, startsAt: slot.startsAt };
    const known = await repo.findClientByTg(salon.id, userId);
    if (known) {
      await save('confirm', { ...patch, name: known.name, phone: known.phone, clientId: known.id });
      return showConfirm(chatId, salon, { ...s, data: { ...s.data, ...patch, name: known.name, phone: known.phone } }, messageId);
    }
    // Новый клиент: сначала согласие на обработку данных, потом имя и телефон.
    await save('consent', patch);
    return show(L.consentAsk, inline([[btn(L.agree, 'agree'), btn(L.cancelFlow, 'menu')]]));
  }

  if (data === 'agree') {
    if (s.state !== 'consent' || !s.data.startsAt) return show(L.stale, menuKeyboard(L));
    await save('name', { consent: true });
    return show(L.askName);
  }

  if (data === 'confirm') {
    if (s.state !== 'confirm' || !s.data.startsAt) return show(L.stale, menuKeyboard(L));
    const service = await repo.getService(salon.id, s.data.serviceId);
    const staff = await repo.getStaff(salon.id, s.data.slotStaffId);
    if (!service || !staff) return show(L.stale, menuKeyboard(L));
    let client = await repo.findClientByTg(salon.id, userId);
    if (!client) {
      client = await repo.claimClient(salon.id, {
        name: s.data.name, phone: s.data.phone, tgUserId: userId, tgChatId: chatId,
        verified: s.data.phoneVerified === true, note: L.phoneUnverified,
      });
      if (s.data.consent) await repo.setClientConsent(client.id, 'bot');
    }
    if (await repo.tooManyUpcoming(salon.id, client.id)) { await save('menu', {}); return show(L.tooMany, inline([[btn(L.my, 'my')]])); }
    try {
      const a = await repo.createAppointment(salon.id, {
        staffId: staff.id, serviceId: service.id, startsAt: s.data.startsAt,
        endsAt: addMin(s.data.startsAt, service.durationMin), price: service.price,
        clientId: client.id, source: 'bot',
      });
      await save('menu', {});
      const bonus = await repo.bonusPreview(salon.id, client.id, salon.bonusEvery);
      const bonusLine = a.isBonus ? `\n${L.bonusThis}` : (bonus && bonus.left > 0 ? `\n${L.bonusLeft(bonus.left)}` : '');
      return show(`${L.booked}\n\n${summary(a, salon)}${bonusLine}\n\n<i>${L.consent}</i>`, inline(afterBooking(L, client, [btn(L.my, 'my'), btn(L.again, 'book')])));
    } catch (e) {
      if (e?.status === 409) { await save('day', {}); return show(L.taken, dayKeyboard(salon, now, L)); }
      throw e;
    }
  }

  // Новости — отдельное согласие, только на этот салон.
  if (data === 'news') {
    const client = await repo.findClientByTg(salon.id, userId);
    if (!client) return show(L.stale, menuKeyboard(L));
    await repo.updateClient(salon.id, client.id, { marketingOk: true });
    return tg.sendMessage(chatId, L.newsOn);
  }

  if (data === 'my') {
    const client = await repo.findClientByTg(salon.id, userId);
    const list = client ? await repo.listUpcomingForClient(salon.id, client.id, now.toISOString()) : [];
    if (!list.length) return show(L.noAppts, menuKeyboard(L));
    const label = (a) => `${fmtDay(utcToLocal(a.startsAt, salon.tz).day, L)} ${fmtTime(a.startsAt, salon.tz)}`;
    return show(list.map((a) => `• ${summary(a, salon)}`).join('\n\n'),
      inline([
        ...list.map((a) => [btn(`${L.moveBtn} ${label(a)}`, `move:${a.id}`), btn(`${L.cancelBtn} ${label(a)}`, `cancel:${a.id}`)]),
        [btn(L.toMenu, 'menu')],
      ]));
  }

  if (data.startsWith('move:')) {
    const a = await repo.getAppointment(salon.id, data.slice(5));
    if (!a || a.clientTgUser !== userId || a.status !== 'booked') return show(L.notYours, menuKeyboard(L));
    await save('day', { moveId: a.id, serviceId: a.serviceId, staffId: a.staffId });
    return show(L.moveDay, dayKeyboard(salon, now, L));
  }

  if (data.startsWith('cancel:')) {
    const a = await repo.getAppointment(salon.id, data.slice(7));
    if (!a || a.clientTgUser !== userId) return show(L.notYours, menuKeyboard(L));
    if (a.status === 'booked') await repo.updateAppointment(salon.id, a.id, { status: 'cancelled' });
    return show(L.cancelled, inline([[btn(L.again, 'book'), btn(L.my, 'my')]]));
  }

  return menu(chatId, salon);
}

// ───────── Помощники

const menuKeyboard = (L) => inline([[btn(L.book, 'book'), btn(L.my, 'my')]]);

/** Главное меню. Если у сервера есть публичный адрес — ещё и кнопка приложения клиента (Mini App). */
function mainKeyboard(L, salon) {
  const rows = [[btn(L.book, 'book'), btn(L.my, 'my')]];
  if (config.publicUrl && salon?.slug) {
    const url = `${config.publicUrl.replace(/\/$/, '')}/client/?salon=${encodeURIComponent(salon.slug)}`;
    rows.push([{ text: L.openApp, web_app: { url } }]);
  }
  return inline(rows);
}
const menu = (chatId, salon) => { const L = texts(salon); return tg.sendMessage(chatId, L.menu(salon.name), mainKeyboard(L, salon)); };

function dayKeyboard(salon, now, L) {
  const today = todayIn(salon.tz, now);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  return inline([...chunk(days.map((d) => btn(fmtDay(d, L), `day:${d}`)), 4), [btn(L.toMenu, 'menu')]]);
}

async function slotsFor(salon, data, day, now) {
  const service = await repo.getService(salon.id, data.serviceId);
  if (!service || !service.active) return [];
  let staff = await repo.listStaff(salon.id);
  if (data.staffId) staff = staff.filter((x) => x.id === data.staffId);
  return (await freeSlotsFor(salon, service, staff, day, now)).filter((g) => g.slots.length);
}

async function showConfirm(chatId, salon, s, messageId = null) {
  const L = texts(salon);
  const service = await repo.getService(salon.id, s.data.serviceId);
  const staff = await repo.getStaff(salon.id, s.data.slotStaffId);
  const { day } = utcToLocal(s.data.startsAt, salon.tz);
  const bonus = s.data.clientId ? await repo.bonusPreview(salon.id, s.data.clientId, salon.bonusEvery) : null;
  const text = `${L.confirmTitle}\n\n<b>${esc(service?.name)}</b> · ${bonus?.next ? 0 : service?.price} ${L.som}\n`
    + `${L.lblStaff}: ${esc(staff?.name)}\n${L.lblWhen}: ${fmtDay(day, L)} ${L.at} ${fmtTime(s.data.startsAt, salon.tz)}\n`
    + `${L.lblClient}: ${esc(s.data.name)}, ${esc(s.data.phone)}`
    + (bonus?.next ? `\n\n${L.bonusThis}` : '');
  const kb = inline([[btn(L.confirm, 'confirm'), btn(L.cancelFlow, 'menu')]]);
  return messageId ? tg.editMessage(chatId, messageId, text, kb) : tg.sendMessage(chatId, text, kb);
}

/** Одна строка о записи: день, время, услуга, мастер — на языке салона. */
export function summary(a, salon) {
  const L = texts(salon);
  const { day } = utcToLocal(a.startsAt, salon.tz);
  return `${fmtDay(day, L)} ${L.at} ${fmtTime(a.startsAt, salon.tz)} — ${esc(a.serviceName)}, ${L.masterWord} ${esc(a.staffName)} (${esc(salon.name)})`;
}
