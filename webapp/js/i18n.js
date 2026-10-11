// @ts-check
/* Тексты интерфейса. Ключ → строка; {name} — подстановка. Русский — полный словарь,
   таджикский (T-17, спринт S3) заполняет носитель языка: пока пустые ключи откатываются на русский. */

const RU = {
  'app.name': 'Запись в салон',
  'nav.journal': 'Журнал', 'nav.clients': 'Клиенты', 'nav.staff': 'Мастера', 'nav.services': 'Услуги',
  'nav.mailings': 'Рассылки', 'nav.reports': 'Отчёты', 'nav.settings': 'Настройки',

  'rep.title': 'Отчёты', 'rep.week': 'Неделя', 'rep.month': 'Месяц', 'rep.prevMonth': 'Прошлый месяц',
  'rep.load': 'Загрузка', 'rep.revenue': 'Выручка', 'rep.noShow': 'Неявки', 'rep.return': 'Возвратность',
  'rep.appointments': 'Записей', 'rep.done': 'Пришли', 'rep.cancelled': 'Отмены', 'rep.bookedShort': 'ждут', 'rep.h': 'ч',
  'rep.doneN': 'состоялось визитов: {n}', 'rep.noShowN': 'не пришли: {n}',
  'rep.clientsN': 'клиентов {all}: вернулись {back}, новых {fresh}', 'rep.sources': 'через приложение {app}, через бота {bot}',
  'rep.hint': 'Загрузка — занятые часы (пришли + записаны) к рабочим часам по графику за период. Выручка — по состоявшимся визитам, по цене услуги на момент записи. Возвратность — доля клиентов периода, чей первый визит был раньше.',

  'settings.plan': 'Тариф', 'settings.planFree': 'Бесплатный — один работающий мастер, без рассылок',
  'settings.planPro': 'Про — без ограничений', 'settings.planHint': 'Тариф меняет владелец сервиса.',
  'settings.backup': 'Резервная копия', 'settings.backupHint': 'Все данные салона одним файлом: мастера, услуги, клиенты, записи. Только владелец.',
  'settings.download': 'Скачать копию (JSON)', 'settings.policy': 'Политика обработки данных',

  'mail.title': 'Рассылки', 'mail.new': 'Новая рассылка', 'mail.empty': 'Рассылок ещё не было.',
  'mail.gapHint': 'Уходят только клиентам с Telegram и с согласием; одному клиенту — не чаще раза в {n} дн.',
  'mail.name': 'Название (для себя)', 'mail.segment': 'Кому', 'mail.text': 'Текст сообщения',
  'mail.textHint': 'Подстановки: {name} — имя клиента, {salon} — название салона. Внизу сообщения сам добавится «Отписаться: /stop».',
  'mail.seg.all': 'Все клиенты с Telegram', 'mail.seg.inactive': 'Давно не были', 'mail.seg.inactiveN': 'не были {n}+ дней',
  'mail.seg.birthday': 'Именинники', 'mail.seg.birthdayN': 'именинники в ближайшие {n} дн.', 'mail.seg.service': 'Делали услугу',
  'mail.days': 'Не были, дней', 'mail.within': 'ДР в ближайшие, дней', 'mail.count': 'Посчитать получателей',
  'mail.countOut': 'Получат {n}', 'mail.later': 'Отправить позже', 'mail.when': 'Когда', 'mail.send': 'Отправить',
  'mail.confirm': 'Отправить рассылку? Отменить можно, пока она не ушла целиком.',
  'mail.created': 'Рассылка поставлена в очередь: получателей {n}', 'mail.cancel': 'Остановить рассылку',
  'mail.cancelConfirm': 'Остановить? Кто ещё не получил — не получит.', 'mail.recipients': 'Получатели',
  'mail.counts': 'отправлено {sent} · пропущено {skipped} · ошибок {failed} · всего {total}',
  'mail.status.scheduled': 'В очереди', 'mail.status.sending': 'Отправляется', 'mail.status.done': 'Отправлена', 'mail.status.cancelled': 'Остановлена',
  'mail.item.pending': 'ждёт', 'mail.item.sent': 'отправлено', 'mail.item.skipped': 'пропущен', 'mail.item.failed': 'ошибка',
  'net.online': 'сеть есть', 'net.offline': 'офлайн',
  'api.timeout': 'сервер не ответил', 'api.offline': 'нет связи с сервером',
  'offline.cached': 'Без связи — показаны данные на {time}', 'offline.pending': 'в очереди: {n}',
  'offline.queued': 'Связи нет — изменение сохранится, когда она появится',
  'offline.synced': 'Отложенные изменения отправлены: {n}',
  'offline.failed': 'Отложенное изменение не принято: {error}',
  'offline.noBooking': 'Новая запись без связи невозможна: время проверяет сервер',

  'common.save': 'Сохранить', 'common.cancel': 'Отмена', 'common.close': 'Закрыть', 'common.add': 'Добавить',
  'common.edit': 'Изменить', 'common.delete': 'Удалить', 'common.loading': 'загружаю…', 'common.saved': 'Сохранено',
  'common.empty': 'Пока пусто.', 'common.active': 'работает', 'common.inactive': 'не работает',
  'common.minutes': 'мин', 'common.currency': 'сом.', 'common.required': 'обязательное поле',
  'common.name': 'Имя', 'common.phone': 'Телефон', 'common.note': 'Заметка', 'common.yes': 'Да', 'common.no': 'Нет',

  'login.title': 'Вход', 'login.register': 'Новый салон', 'login.phone': 'Телефон', 'login.password': 'Пароль',
  'login.submit': 'Войти', 'login.salonName': 'Название салона', 'login.yourName': 'Ваше имя',
  'login.create': 'Создать салон', 'login.hint': 'Телефон — ваш логин: девять цифр без кода или с +992.',
  'login.regHint': 'Вы станете владельцем салона и сможете добавить администраторов и мастеров.',

  'journal.today': 'Сегодня', 'journal.new': 'Запись', 'journal.dayOff': 'выходной', 'journal.noSchedule': 'нет графика',
  'journal.day': 'День', 'journal.week': 'Неделя', 'journal.allStaff': 'Все мастера',

  'clients.title': 'Клиенты', 'clients.search': 'Имя или телефон', 'clients.new': 'Новый клиент', 'clients.edit': 'Клиент',
  'clients.visits': 'визитов', 'clients.lastVisit': 'последний', 'clients.history': 'История визитов',
  'clients.noVisits': 'Визитов пока не было.', 'clients.book': 'Записать', 'clients.notFound': 'Никого не нашли.',
  'clients.empty': 'Клиенты появляются здесь сами после первой записи. Можно добавить и вручную.',
  'clients.birthday': 'День рождения', 'clients.marketing': 'Согласен на новости салона в Telegram',
  'clients.tg': 'Telegram подключён', 'clients.noTg': 'Telegram не подключён — рассылки и напоминания не дойдут',
  'journal.noStaff': 'Добавьте мастеров и услуги — журнал появится здесь.',
  'journal.hint': 'Нажмите на свободное место в колонке мастера, чтобы записать клиента.',

  'appt.new': 'Новая запись', 'appt.service': 'Услуга', 'appt.staff': 'Мастер', 'appt.anyStaff': '— любой мастер —',
  'appt.date': 'Дата', 'appt.time': 'Время', 'appt.client': 'Клиент', 'appt.clientName': 'Имя клиента',
  'appt.clientPhone': 'Телефон клиента', 'appt.noSlots': 'На этот день свободного времени нет.',
  'appt.noServices': 'Сначала добавьте хотя бы одну услугу.', 'appt.pickSlot': 'Выберите время',
  'appt.slotTaken': 'Это время недоступно — выберите другое.', 'appt.created': 'Запись создана',
  'appt.busy': 'Это время уже занято — выберите другое.', 'appt.details': 'Запись', 'appt.price': 'Цена',
  'appt.status': 'Статус', 'appt.markDone': 'Пришёл', 'appt.markNoShow': 'Не пришёл', 'appt.cancel': 'Отменить запись',
  'appt.restore': 'Вернуть в запись', 'appt.cancelConfirm': 'Отменить эту запись?', 'appt.move': 'Перенести',
  'appt.moved': 'Запись перенесена', 'appt.saveNote': 'Сохранить заметку',

  'status.booked': 'Записан', 'status.done': 'Пришёл', 'status.no_show': 'Не пришёл', 'status.cancelled': 'Отменена',

  'staff.title': 'Мастера', 'staff.new': 'Новый мастер', 'staff.edit': 'Мастер', 'staff.color': 'Цвет в журнале',
  'staff.schedule': 'График', 'staff.scheduleOf': 'График: {name}', 'staff.works': 'работает',
  'staff.daysOff': 'Выходные дни (ближайшие 90 дней)', 'staff.addDayOff': 'Добавить выходной',
  'staff.noSchedule': 'график не задан', 'staff.showInactive': 'показать уволенных',
  'staff.activeHint': 'Снимите галочку, если мастер больше не работает: он пропадёт из журнала и из записи.',
  'staff.reason': 'Причина', 'staff.noDaysOff': 'Выходных не отмечено.',

  'wd.1': 'Пн', 'wd.2': 'Вт', 'wd.3': 'Ср', 'wd.4': 'Чт', 'wd.5': 'Пт', 'wd.6': 'Сб', 'wd.0': 'Вс',

  'services.title': 'Услуги', 'services.new': 'Новая услуга', 'services.edit': 'Услуга',
  'services.duration': 'Длительность, мин', 'services.price': 'Цена, сом.', 'services.showInactive': 'показать скрытые',
  'services.activeHint': 'Скрытая услуга не предлагается при записи, но остаётся в старых записях.',

  'settings.title': 'Настройки', 'settings.salon': 'Салон', 'settings.salonName': 'Название', 'settings.address': 'Адрес',
  'settings.tz': 'Часовой пояс', 'settings.slotStep': 'Шаг сетки записи, мин', 'settings.lang': 'Язык',
  'settings.users': 'Пользователи', 'settings.newUser': 'Новый пользователь', 'settings.role': 'Роль',
  'settings.linkStaff': 'Карточка мастера', 'settings.noLink': '— не привязывать —',
  'settings.usersHint': 'Администратор ведёт журнал и справочники, мастер видит журнал.',
  'settings.server': 'Сервер', 'settings.serverHint': 'Пусто — тот же адрес, с которого открыто приложение.',
  'settings.check': 'Проверить связь', 'settings.account': 'Вы вошли как', 'settings.logout': 'Выйти',
  'settings.version': 'Версия приложения', 'settings.disabled': 'отключён',
  'settings.telegram': 'Запись через Telegram', 'settings.botLink': 'Ссылка для клиентов',
  'settings.copy': 'Скопировать', 'settings.copied': 'Скопировано',
  'settings.slug': 'Имя салона в ссылке', 'settings.slugHint': 'Латиница, цифры и дефис. Смените — старые ссылки перестанут работать.',
  'settings.reminders': 'Напоминать клиентам в Telegram за сутки и за два часа',
  'settings.botHint': 'Дайте эту ссылку клиентам: в соцсетях, на визитке, в QR-коде. Открыв её, клиент сразу попадает в запись вашего салона.',
  'settings.botOff': 'Бот не подключён. Чтобы клиенты записывались через Telegram, владелец сервиса задаёт токен бота на сервере.',
  'settings.qr': 'QR-код для печати', 'settings.qrDownload': 'Скачать QR (SVG)',

  'role.owner': 'Владелец', 'role.admin': 'Администратор', 'role.master': 'Мастер',
  'lang.ru': 'Русский', 'lang.tg': 'Тоҷикӣ',
};

/** Таджикский — T-17 (спринт S3). Пока только то, в чём нет сомнений; остальное — русский. */
const TG = {
  'lang.ru': 'Русӣ', 'lang.tg': 'Тоҷикӣ',
  'common.yes': 'Ҳа', 'common.no': 'Не',
  'wd.1': 'Дш', 'wd.2': 'Сш', 'wd.3': 'Чш', 'wd.4': 'Пш', 'wd.5': 'Ҷм', 'wd.6': 'Шб', 'wd.0': 'Яш',
};

const DICT = { ru: RU, tg: TG };
let lang = 'ru';

export function setLang(l) {
  lang = DICT[l] ? l : 'ru';
  document.documentElement.lang = lang;
}
export const getLang = () => lang;

/**
 * @param {string} key
 * @param {Record<string, string|number>} [vars]
 */
export function t(key, vars) {
  let s = DICT[lang]?.[key] ?? RU[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
