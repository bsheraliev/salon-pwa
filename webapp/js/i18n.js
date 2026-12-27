// @ts-check
/* Тексты интерфейса. Ключ → строка; {name} — подстановка. Русский — полный словарь,
   таджикский (T-17, спринт S3) заполняет носитель языка: пока пустые ключи откатываются на русский. */

const RU = {
  'app.name': 'Запись в салон',
  'nav.journal': 'Журнал', 'nav.clients': 'Клиенты', 'nav.staff': 'Мастера', 'nav.services': 'Услуги',
  'nav.mailings': 'Рассылки', 'nav.reports': 'Отчёты', 'nav.settings': 'Настройки', 'nav.guide': '📖 Как пользоваться',

  'rep.title': 'Отчёты', 'rep.week': 'Неделя', 'rep.month': 'Месяц', 'rep.prevMonth': 'Прошлый месяц',
  'rep.load': 'Загрузка', 'rep.revenue': 'Выручка', 'rep.noShow': 'Неявки', 'rep.return': 'Возвратность',
  'rep.appointments': 'Записей', 'rep.done': 'Пришли', 'rep.cancelled': 'Отмены', 'rep.bookedShort': 'ждут', 'rep.h': 'ч',
  'rep.doneN': 'состоялось визитов: {n}', 'rep.noShowN': 'не пришли: {n}',
  'rep.clientsN': 'клиентов {all}: вернулись {back}, новых {fresh}', 'rep.sources': 'через приложение {app}, через бота {bot}',
  'rep.hint': 'Загрузка — занятые часы (пришли + записаны) к рабочим часам по графику за период. Выручка — по состоявшимся визитам, по цене услуги на момент записи. Возвратность — доля клиентов периода, чей первый визит был раньше.',

  'settings.plan': 'Тариф', 'settings.planFree': 'Бесплатный — один работающий мастер, без рассылок',
  'settings.planPro': 'Про — без ограничений', 'settings.planHint': 'Тариф меняет владелец сервиса.',
  'settings.planUntil': 'оплачен до {date}', 'settings.payTitle': 'Оплатить тариф Про:',
  'settings.payMonths': '{n} мес. — {sum}', 'settings.payGo': 'Переходим к оплате…',
  'settings.payDone': 'Оплата прошла, тариф Про включён', 'settings.orders': 'Платежи',
  'settings.order.pending': 'ожидает оплаты', 'settings.order.paid': 'оплачен',
  'settings.backup': 'Резервная копия', 'settings.backupHint': 'Все данные салона одним файлом: мастера, услуги, клиенты, записи. Только владелец.',
  'settings.download': 'Скачать копию (JSON)', 'settings.policy': 'Политика обработки данных',
  'settings.bonus': 'Бонус: каждый N-й визит бесплатно',
  'settings.bonusHint': '0 — выключено. Например, 5: четыре визита оплачены, пятый бесплатный. Считаются состоявшиеся визиты.',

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
  'pwd.change': 'Сменить пароль', 'pwd.old': 'Текущий пароль', 'pwd.new': 'Новый пароль', 'pwd.min': 'Не короче 6 знаков.',
  'pwd.changed': 'Пароль сменён. На других устройствах нужно войти заново.',
  'pwd.setFor': 'Новый пароль: {name}', 'pwd.set': 'Новый пароль', 'pwd.setHint': 'Передайте пароль сотруднику сами. Его прежние входы закроются.',
  'pwd.setDone': 'Пароль задан, прежние входы сотрудника закрыты',
  'pwd.forgot': 'Забыли пароль?', 'pwd.forgotStaff': 'Сотруднику новый пароль задаёт владелец: «Настройки» → «Пользователи».',
  'pwd.forgotBot': 'Владельцу и всем, чей Telegram на том же номере: отправьте боту команду /password.', 'pwd.openBot': 'Открыть бота',
  'pwd.resetTitle': 'Новый пароль', 'pwd.resetHint': 'Придумайте новый пароль. Все прежние входы закроются.', 'pwd.save': 'Сохранить и войти',

  'journal.today': 'Сегодня', 'journal.new': 'Запись', 'journal.dayOff': 'выходной', 'journal.noSchedule': 'нет графика',
  'journal.day': 'День', 'journal.week': 'Неделя', 'journal.allStaff': 'Все мастера',

  'clients.title': 'Клиенты', 'clients.search': 'Имя или телефон', 'clients.new': 'Новый клиент', 'clients.edit': 'Клиент',
  'clients.visits': 'визитов', 'clients.lastVisit': 'последний', 'clients.history': 'История визитов',
  'clients.noVisits': 'Визитов пока не было.', 'clients.book': 'Записать', 'clients.notFound': 'Никого не нашли.',
  'clients.empty': 'Клиенты появляются здесь сами после первой записи. Можно добавить и вручную.',
  'clients.birthday': 'День рождения', 'clients.marketing': 'Согласен на новости салона в Telegram',
  'clients.tg': 'Telegram подключён', 'clients.noTg': 'Telegram не подключён — рассылки и напоминания не дойдут',
  'clients.bonusNext': 'следующий визит бесплатный', 'clients.bonusLeft': 'До бесплатного визита: {n}',
  'clients.bonusPending': 'Бесплатный визит уже записан',
  'clients.consentAt': 'Согласие на обработку данных: {date}, {src}', 'clients.consentAsk': 'Клиент дал согласие на обработку данных (устно или на бумаге)',
  'clients.consentSrc.bot': 'в боте', 'clients.consentSrc.miniapp': 'в приложении Telegram', 'clients.consentSrc.salon': 'отмечено салоном',
  'clients.erase': 'Удалить данные клиента', 'clients.erased': 'Данные клиента удалены',
  'clients.eraseConfirm': 'Удалить имя, телефон и Telegram этого клиента и отменить его будущие записи? Вернуть будет нельзя.',
  'login.regPolicy': 'Создавая салон, вы принимаете документ',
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
  'appt.bonus': 'бонусный визит, бесплатно', 'appt.createdBonus': 'Запись создана — бонусный визит, бесплатно',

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
  'settings.tz': 'Часовой пояс', 'settings.slotStep': 'Шаг сетки записи, мин', 'settings.lang': 'Язык салона: бот и напоминания',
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

  'rooms.title': 'Кабинеты', 'rooms.new': 'Новый кабинет', 'rooms.edit': 'Кабинет', 'rooms.none': '— без кабинета —',
  'rooms.hint': 'Укажите мастеру его кабинет — и в одном кабинете не окажется двух записей в одно время, даже к разным мастерам.',
  'rooms.empty': 'Кабинетов нет — пересечения проверяются только у мастера.',
  'staff.room': 'Кабинет', 'appt.room': 'Кабинет',
  'services.recall': 'Позвать на повторный визит через, мес.',
  'services.recallHint': 'Через столько месяцев после визита бот сам напишет клиенту «пора на повторный визит» — если тот ещё не записался. 0 — не звать.',
  'services.recallShort': 'повтор через {n} мес.',
  'files.title': 'Снимки и фото', 'files.add': '+ Снимок или фото', 'files.empty': 'Снимков пока нет.',
  'files.kind.xray': 'Рентген', 'files.kind.before': 'До', 'files.kind.after': 'После', 'files.kind.other': 'Другое',
  'files.kind': 'Что это', 'files.note': 'Подпись', 'files.pick': 'Выберите файл', 'files.uploading': 'Загружаю…',
  'files.added': 'Снимок добавлен', 'files.deleted': 'Снимок удалён', 'files.deleteConfirm': 'Удалить снимок? Вернуть будет нельзя.',
  'files.bad': 'Это не картинка (нужен JPEG, PNG или WebP)',
  'files.consent': 'Клиент согласен, что его данные и снимки хранятся в сервисе. За ребёнка — родитель.', 'files.needConsent': 'Без согласия снимок хранить нельзя',
  'settings.staffTg': 'Сотрудникам — в Telegram: команда /staff в боте открывает этот журнал прямо в Telegram. Вход — по телефону и паролю.',

  'kind.label': 'Тип заведения', 'kind.salon': 'Салон красоты', 'kind.clinic': 'Клиника',
  'kind.hint': 'Меняет слова в приложении, боте и приложении клиента: «клиника», «врач», «пациент».',
};

/** Таджикский (T-17) — ЧЕРНОВИК перевода разработчика, до проверки носителем языка.
    Ключа нет здесь — показывается русский. */
const TG = {
  'app.name': 'Қайд ба салон',
  'nav.journal': 'Ҷадвал', 'nav.clients': 'Мизоҷон', 'nav.staff': 'Устоҳо', 'nav.services': 'Хизматҳо',
  'nav.mailings': 'Хабарномаҳо', 'nav.reports': 'Ҳисоботҳо', 'nav.settings': 'Танзимот', 'nav.guide': '📖 Дастур (бо русӣ)',
  'net.online': 'шабака ҳаст', 'net.offline': 'офлайн',
  'api.timeout': 'сервер ҷавоб надод', 'api.offline': 'бо сервер пайвастшавӣ нест',
  'offline.cached': 'Бе пайвастшавӣ — маълумот аз соати {time}', 'offline.pending': 'дар навбат: {n}',
  'offline.queued': 'Пайвастшавӣ нест — тағйирот ҳангоми пайдо шуданаш нигоҳ дошта мешавад',
  'offline.synced': 'Тағйироти мавқуф фиристода шуд: {n}', 'offline.failed': 'Тағйироти мавқуф қабул нашуд: {error}',
  'offline.noBooking': 'Қайди нав бе пайвастшавӣ ғайриимкон аст: вақтро сервер месанҷад',

  'common.save': 'Нигоҳ доштан', 'common.cancel': 'Бекор кардан', 'common.close': 'Пӯшидан', 'common.add': 'Илова кардан',
  'common.edit': 'Тағйир додан', 'common.delete': 'Нест кардан', 'common.loading': 'бор мешавад…', 'common.saved': 'Нигоҳ дошта шуд',
  'common.empty': 'Ҳоло холӣ аст.', 'common.active': 'кор мекунад', 'common.inactive': 'кор намекунад',
  'common.minutes': 'дақ.', 'common.currency': 'сомонӣ', 'common.required': 'майдони ҳатмӣ',
  'common.name': 'Ном', 'common.phone': 'Телефон', 'common.note': 'Эзоҳ', 'common.yes': 'Ҳа', 'common.no': 'Не',

  'login.title': 'Воридшавӣ', 'login.register': 'Салони нав', 'login.phone': 'Телефон', 'login.password': 'Рамз',
  'login.submit': 'Ворид шудан', 'login.salonName': 'Номи салон', 'login.yourName': 'Номи шумо',
  'login.create': 'Салон сохтан', 'login.hint': 'Телефон — логини шумо: нӯҳ рақам бе код ё бо +992.',
  'login.regHint': 'Шумо соҳиби салон мешавед ва метавонед маъмурон ва устоҳоро илова кунед.',
  'pwd.change': 'Иваз кардани рамз', 'pwd.old': 'Рамзи ҳозира', 'pwd.new': 'Рамзи нав', 'pwd.min': 'На кам аз 6 аломат.',
  'pwd.changed': 'Рамз иваз шуд. Дар дастгоҳҳои дигар аз нав ворид шудан лозим аст.',
  'pwd.setFor': 'Рамзи нав: {name}', 'pwd.set': 'Рамзи нав', 'pwd.setHint': 'Рамзро ба корманд худатон диҳед. Воридшавиҳои пештараи ӯ баста мешаванд.',
  'pwd.setDone': 'Рамз гузошта шуд, воридшавиҳои пештараи корманд баста шуданд',
  'pwd.forgot': 'Рамзро фаромӯш кардед?', 'pwd.forgotStaff': 'Ба корманд рамзи навро соҳиб медиҳад: «Танзимот» → «Корбарон».',
  'pwd.forgotBot': 'Ба соҳиб ва ҳар касе, ки Telegram-аш бо ҳамон рақам аст: ба бот фармони /password фиристед.', 'pwd.openBot': 'Кушодани бот',
  'pwd.resetTitle': 'Рамзи нав', 'pwd.resetHint': 'Рамзи нав созед. Ҳамаи воридшавиҳои пештара баста мешаванд.', 'pwd.save': 'Нигоҳ доштан ва ворид шудан',

  'journal.today': 'Имрӯз', 'journal.new': 'Қайд', 'journal.dayOff': 'рӯзи истироҳат', 'journal.noSchedule': 'ҷадвал нест',
  'journal.noStaff': 'Устоҳо ва хизматҳоро илова кунед — ҷадвал дар ин ҷо пайдо мешавад.',
  'journal.hint': 'Барои қайд кардани мизоҷ ба ҷои холӣ дар сутуни усто пахш кунед.',
  'journal.day': 'Рӯз', 'journal.week': 'Ҳафта', 'journal.allStaff': 'Ҳамаи устоҳо',

  'clients.title': 'Мизоҷон', 'clients.search': 'Ном ё телефон', 'clients.new': 'Мизоҷи нав', 'clients.edit': 'Мизоҷ',
  'clients.visits': 'ташрифҳо', 'clients.lastVisit': 'охирин', 'clients.history': 'Таърихи ташрифҳо',
  'clients.noVisits': 'Ҳоло ташриф набуд.', 'clients.book': 'Қайд кардан', 'clients.notFound': 'Касе ёфт нашуд.',
  'clients.empty': 'Мизоҷон пас аз қайди аввал худашон дар ин ҷо пайдо мешаванд. Дастӣ ҳам илова кардан мумкин.',
  'clients.birthday': 'Рӯзи таваллуд', 'clients.marketing': 'Ба гирифтани хабарҳои салон дар Telegram розӣ аст',
  'clients.tg': 'Telegram пайваст аст', 'clients.noTg': 'Telegram пайваст нест — хабарномаҳо ва хотиррасониҳо намерасанд',
  'clients.bonusNext': 'ташрифи навбатӣ ройгон', 'clients.bonusLeft': 'То ташрифи ройгон: {n}',
  'clients.bonusPending': 'Ташрифи ройгон аллакай қайд шудааст',
  'clients.consentAt': 'Розигӣ ба коркарди маълумот: {date}, {src}', 'clients.consentAsk': 'Мизоҷ ба коркарди маълумот розигӣ дод (шифоҳӣ ё дар коғаз)',
  'clients.consentSrc.bot': 'дар бот', 'clients.consentSrc.miniapp': 'дар барномаи Telegram', 'clients.consentSrc.salon': 'аз ҷониби салон қайд шуд',
  'clients.erase': 'Нест кардани маълумоти мизоҷ', 'clients.erased': 'Маълумоти мизоҷ нест карда шуд',
  'clients.eraseConfirm': 'Ном, телефон ва Telegram-и ин мизоҷро нест карда, қайдҳои ояндаашро бекор кунем? Баргардонидан ғайриимкон аст.',
  'login.regPolicy': 'Бо сохтани салон шумо ҳуҷҷатро қабул мекунед:',

  'appt.new': 'Қайди нав', 'appt.service': 'Хизмат', 'appt.staff': 'Усто', 'appt.anyStaff': '— ҳар усто —',
  'appt.date': 'Сана', 'appt.time': 'Вақт', 'appt.client': 'Мизоҷ', 'appt.clientName': 'Номи мизоҷ',
  'appt.clientPhone': 'Телефони мизоҷ', 'appt.noSlots': 'Дар ин рӯз вақти холӣ нест.',
  'appt.noServices': 'Аввал ҳадди ақал як хизмат илова кунед.', 'appt.pickSlot': 'Вақтро интихоб кунед',
  'appt.slotTaken': 'Ин вақт дастнорас аст — дигареро интихоб кунед.', 'appt.created': 'Қайд сохта шуд',
  'appt.busy': 'Ин вақт аллакай банд аст — дигареро интихоб кунед.', 'appt.details': 'Қайд', 'appt.price': 'Нарх',
  'appt.status': 'Ҳолат', 'appt.markDone': 'Омад', 'appt.markNoShow': 'Наомад', 'appt.cancel': 'Қайдро бекор кардан',
  'appt.restore': 'Ба қайд баргардонидан', 'appt.cancelConfirm': 'Ин қайдро бекор кунем?', 'appt.move': 'Гузаронидан',
  'appt.moved': 'Қайд гузаронида шуд', 'appt.saveNote': 'Эзоҳро нигоҳ доштан',
  'appt.bonus': 'ташрифи бонусӣ, ройгон', 'appt.createdBonus': 'Қайд сохта шуд — ташрифи бонусӣ, ройгон',

  'status.booked': 'Қайд шуда', 'status.done': 'Омад', 'status.no_show': 'Наомад', 'status.cancelled': 'Бекор шуда',

  'staff.title': 'Устоҳо', 'staff.new': 'Устои нав', 'staff.edit': 'Усто', 'staff.color': 'Ранг дар ҷадвал',
  'staff.schedule': 'Ҷадвали кор', 'staff.scheduleOf': 'Ҷадвали кор: {name}', 'staff.works': 'кор мекунад',
  'staff.daysOff': 'Рӯзҳои истироҳат (90 рӯзи наздик)', 'staff.addDayOff': 'Рӯзи истироҳат илова кардан',
  'staff.noSchedule': 'ҷадвал муайян нашудааст', 'staff.showInactive': 'нишон додани аз кор рафтагон',
  'staff.activeHint': 'Агар усто дигар кор накунад, қайдро бардоред: ӯ аз ҷадвал ва қайд нопадид мешавад.',
  'staff.reason': 'Сабаб', 'staff.noDaysOff': 'Рӯзи истироҳат қайд нашудааст.',

  'wd.1': 'Дш', 'wd.2': 'Сш', 'wd.3': 'Чш', 'wd.4': 'Пш', 'wd.5': 'Ҷм', 'wd.6': 'Шб', 'wd.0': 'Яш',

  'services.title': 'Хизматҳо', 'services.new': 'Хизмати нав', 'services.edit': 'Хизмат',
  'services.duration': 'Давомнокӣ, дақ.', 'services.price': 'Нарх, сомонӣ', 'services.showInactive': 'нишон додани пинҳоншудаҳо',
  'services.activeHint': 'Хизмати пинҳоншуда ҳангоми қайд пешниҳод намешавад, аммо дар қайдҳои кӯҳна мемонад.',

  'mail.title': 'Хабарномаҳо', 'mail.new': 'Хабарномаи нав', 'mail.empty': 'Ҳоло хабарнома набуд.',
  'mail.gapHint': 'Танҳо ба мизоҷони дорои Telegram ва розигӣ мераванд; ба як мизоҷ — на бештар аз як бор дар {n} рӯз.',
  'mail.name': 'Ном (барои худ)', 'mail.segment': 'Ба кӣ', 'mail.text': 'Матни паём',
  'mail.textHint': 'Ивазкуниҳо: {name} — номи мизоҷ, {salon} — номи салон. Дар поёни паём худаш «Даст кашидан: /stop» илова мешавад.',
  'mail.seg.all': 'Ҳамаи мизоҷони дорои Telegram', 'mail.seg.inactive': 'Кайҳо наомадаанд', 'mail.seg.inactiveN': '{n}+ рӯз наомадаанд',
  'mail.seg.birthday': 'Зодрӯздорон', 'mail.seg.birthdayN': 'зодрӯздорон дар {n} рӯзи наздик', 'mail.seg.service': 'Хизмат гирифтаанд',
  'mail.days': 'Наомадаанд, рӯз', 'mail.within': 'Зодрӯз дар рӯзҳои наздик', 'mail.count': 'Ҳисоби гирандагон',
  'mail.countOut': 'Мегиранд: {n}', 'mail.later': 'Дертар фиристодан', 'mail.when': 'Кай', 'mail.send': 'Фиристодан',
  'mail.confirm': 'Хабарномаро фиристем? То пурра рафтанаш бекор кардан мумкин.',
  'mail.created': 'Хабарнома ба навбат гузошта шуд: гирандагон {n}', 'mail.cancel': 'Хабарномаро боздоштан',
  'mail.cancelConfirm': 'Боздорем? Касе ки ҳанӯз нагирифтааст — намегирад.', 'mail.recipients': 'Гирандагон',
  'mail.counts': 'фиристода шуд {sent} · гузашта {skipped} · хато {failed} · ҳамагӣ {total}',
  'mail.status.scheduled': 'Дар навбат', 'mail.status.sending': 'Фиристода мешавад', 'mail.status.done': 'Фиристода шуд', 'mail.status.cancelled': 'Боздошта шуд',
  'mail.item.pending': 'интизор', 'mail.item.sent': 'фиристода шуд', 'mail.item.skipped': 'гузашт', 'mail.item.failed': 'хато',

  'rep.title': 'Ҳисоботҳо', 'rep.week': 'Ҳафта', 'rep.month': 'Моҳ', 'rep.prevMonth': 'Моҳи гузашта',
  'rep.load': 'Сарборӣ', 'rep.revenue': 'Даромад', 'rep.noShow': 'Наомадаҳо', 'rep.return': 'Бозгашт',
  'rep.appointments': 'Қайдҳо', 'rep.done': 'Омаданд', 'rep.cancelled': 'Бекоршуда', 'rep.bookedShort': 'интизор', 'rep.h': 'с',
  'rep.doneN': 'ташрифҳои анҷомёфта: {n}', 'rep.noShowN': 'наомаданд: {n}',
  'rep.clientsN': 'мизоҷон {all}: баргаштанд {back}, нав {fresh}', 'rep.sources': 'тавассути барнома {app}, тавассути бот {bot}',
  'rep.hint': 'Сарборӣ — соатҳои банд (омаданд + қайд шуда) нисбат ба соатҳои корӣ аз рӯи ҷадвал дар давра. Даромад — аз рӯи ташрифҳои анҷомёфта, бо нархи хизмат дар лаҳзаи қайд. Бозгашт — ҳиссаи мизоҷони давра, ки ташрифи аввалашон пештар буд.',

  'settings.title': 'Танзимот', 'settings.salon': 'Салон', 'settings.salonName': 'Ном', 'settings.address': 'Суроға',
  'settings.tz': 'Минтақаи вақт', 'settings.slotStep': 'Қадами ҷадвали қайд, дақ.', 'settings.lang': 'Забони салон: бот ва хотиррасонӣ',
  'settings.users': 'Корбарон', 'settings.newUser': 'Корбари нав', 'settings.role': 'Нақш',
  'settings.linkStaff': 'Корти усто', 'settings.noLink': '— пайваст накардан —',
  'settings.usersHint': 'Маъмур ҷадвал ва маълумотномаҳоро пеш мебарад, усто ҷадвалро мебинад.',
  'settings.server': 'Сервер', 'settings.serverHint': 'Холӣ — ҳамон суроғае, ки барнома аз он кушода шудааст.',
  'settings.check': 'Санҷиши пайвастшавӣ', 'settings.account': 'Шумо ворид шудаед ҳамчун', 'settings.logout': 'Баромадан',
  'settings.version': 'Версияи барнома', 'settings.disabled': 'хомӯш',
  'settings.telegram': 'Қайд тавассути Telegram', 'settings.botLink': 'Пайванд барои мизоҷон',
  'settings.copy': 'Нусхабардорӣ', 'settings.copied': 'Нусха шуд',
  'settings.slug': 'Номи салон дар пайванд', 'settings.slugHint': 'Ҳарфҳои лотинӣ, рақамҳо ва дефис. Иваз кунед — пайвандҳои кӯҳна кор намекунанд.',
  'settings.reminders': 'Ба мизоҷон дар Telegram як рӯз ва ду соат пеш хотиррасон кардан',
  'settings.botHint': 'Ин пайвандро ба мизоҷон диҳед: дар шабакаҳои иҷтимоӣ, визитка, QR-код. Мизоҷ онро кушода, якбора ба қайди салони шумо меафтад.',
  'settings.botOff': 'Бот пайваст нест. Барои қайди мизоҷон тавассути Telegram соҳиби хидмат токени ботро дар сервер муайян мекунад.',
  'settings.qr': 'QR-код барои чоп', 'settings.qrDownload': 'Боргирии QR (SVG)',
  'settings.plan': 'Тариф', 'settings.planFree': 'Ройгон — як устои корӣ, бе хабарномаҳо',
  'settings.planPro': 'Про — бе маҳдудият', 'settings.planHint': 'Тарифро соҳиби хидмат иваз мекунад.',
  'settings.planUntil': 'то {date} пардохт шудааст', 'settings.payTitle': 'Пардохти тарифи Про:',
  'settings.payMonths': '{n} моҳ — {sum}', 'settings.payGo': 'Ба пардохт мегузарем…',
  'settings.payDone': 'Пардохт гузашт, тарифи Про фаъол шуд', 'settings.orders': 'Пардохтҳо',
  'settings.order.pending': 'интизори пардохт', 'settings.order.paid': 'пардохт шуд',
  'settings.backup': 'Нусхаи эҳтиётӣ', 'settings.backupHint': 'Ҳамаи маълумоти салон дар як файл: устоҳо, хизматҳо, мизоҷон, қайдҳо. Танҳо соҳиб.',
  'settings.download': 'Боргирии нусха (JSON)', 'settings.policy': 'Сиёсати коркарди маълумот',
  'settings.bonus': 'Бонус: ҳар ташрифи N-ум ройгон',
  'settings.bonusHint': '0 — хомӯш. Масалан, 5: чор ташриф пулакӣ, панҷум ройгон. Ташрифҳои анҷомёфта ҳисоб мешаванд.',

  'role.owner': 'Соҳиб', 'role.admin': 'Маъмур', 'role.master': 'Усто',
  'lang.ru': 'Русӣ', 'lang.tg': 'Тоҷикӣ',

  'rooms.title': 'Утоқҳо', 'rooms.new': 'Утоқи нав', 'rooms.edit': 'Утоқ', 'rooms.none': '— бе утоқ —',
  'rooms.hint': 'Ба усто утоқашро нишон диҳед — дар як утоқ ду қайд дар як вақт намешавад, ҳатто ба устоҳои гуногун.',
  'rooms.empty': 'Утоқ нест — бархӯрдҳо танҳо дар усто санҷида мешаванд.',
  'staff.room': 'Утоқ', 'appt.room': 'Утоқ',
  'services.recall': 'Даъват ба ташрифи такрорӣ баъди, моҳ',
  'services.recallHint': 'Баъди ин қадар моҳ аз ташриф бот худаш ба мизоҷ менависад «вақти ташрифи такрорӣ» — агар ҳанӯз қайд нашуда бошад. 0 — даъват накардан.',
  'services.recallShort': 'такрор баъди {n} моҳ',
  'files.title': 'Аксҳо ва суратҳо', 'files.add': '+ Акс ё сурат', 'files.empty': 'Ҳоло акс нест.',
  'files.kind.xray': 'Рентген', 'files.kind.before': 'Пеш аз', 'files.kind.after': 'Баъд аз', 'files.kind.other': 'Дигар',
  'files.kind': 'Ин чист', 'files.note': 'Имзо', 'files.pick': 'Файлро интихоб кунед', 'files.uploading': 'Бор мекунам…',
  'files.added': 'Акс илова шуд', 'files.deleted': 'Акс нест карда шуд', 'files.deleteConfirm': 'Аксро нест кунем? Баргардонидан ғайриимкон аст.',
  'files.bad': 'Ин сурат нест (JPEG, PNG ё WebP лозим)',
  'files.consent': 'Мизоҷ розӣ аст, ки маълумот ва аксҳояш дар хидмат нигоҳ дошта шаванд. Барои кӯдак — волидайн.', 'files.needConsent': 'Бе розигӣ аксро нигоҳ доштан мумкин нест',
  'settings.staffTg': 'Ба кормандон — дар Telegram: фармони /staff дар бот ин ҷадвалро дар худи Telegram мекушояд. Воридшавӣ — бо телефон ва рамз.',

  'kind.label': 'Навъи муассиса', 'kind.salon': 'Салони зебоӣ', 'kind.clinic': 'Клиника',
  'kind.hint': 'Калимаҳоро дар барнома, бот ва барномаи мизоҷ иваз мекунад: «клиника», «духтур».',
};

/** Тип заведения «клиника» (salons.kind): поверх обычного словаря — врач вместо мастера,
    клиника вместо салона. В русском «клиент» → «пациент» заменяется во всех строках (склонения
    совпадают), поэтому здесь только строки про салон и мастера. Экран входа не трогаем: тип ещё
    неизвестен. Таджикский — черновик, «мизоҷ» оставлен. */
const CLINIC_RU = {
  'app.name': 'Запись в клинику',
  'nav.staff': 'Врачи', 'staff.title': 'Врачи', 'staff.new': 'Новый врач', 'staff.edit': 'Врач',
  'staff.activeHint': 'Снимите галочку, если врач больше не работает: он пропадёт из журнала и из записи.',
  'journal.allStaff': 'Все врачи',
  'journal.noStaff': 'Добавьте врачей и услуги — журнал появится здесь.',
  'journal.hint': 'Нажмите на свободное место в колонке врача, чтобы записать пациента.',
  'appt.staff': 'Врач', 'appt.anyStaff': '— любой врач —',
  'clients.marketing': 'Согласен на новости клиники в Telegram',
  'clients.consentSrc.salon': 'отмечено клиникой',
  'settings.salon': 'Клиника', 'settings.lang': 'Язык клиники: бот и напоминания',
  'settings.linkStaff': 'Карточка врача',
  'settings.usersHint': 'Администратор ведёт журнал и справочники, врач видит журнал.',
  'settings.slug': 'Имя клиники в ссылке',
  'settings.botHint': 'Дайте эту ссылку пациентам: в соцсетях, на визитке, в QR-коде. Открыв её, пациент сразу попадает в запись вашей клиники.',
  'settings.planFree': 'Бесплатный — один работающий врач, без рассылок',
  'settings.backupHint': 'Все данные клиники одним файлом: врачи, услуги, пациенты, записи. Только владелец.',
  'mail.textHint': 'Подстановки: {name} — имя пациента, {salon} — название клиники. Внизу сообщения сам добавится «Отписаться: /stop».',
  'role.master': 'Врач',
  'rooms.hint': 'Укажите врачу его кабинет — и в одном кабинете не окажется двух записей в одно время, даже к разным врачам.',
  'rooms.empty': 'Кабинетов нет — пересечения проверяются только у врача.',
  'services.recallHint': 'Через столько месяцев после визита бот сам напишет пациенту «пора на профилактический осмотр» — если тот ещё не записался. 0 — не звать.',
  'files.title': 'Рентген и фото',
};
const CLINIC_TG = {
  'app.name': 'Қайд ба клиника',
  'nav.staff': 'Духтурон', 'staff.title': 'Духтурон', 'staff.new': 'Духтури нав', 'staff.edit': 'Духтур',
  'staff.activeHint': 'Агар духтур дигар кор накунад, қайдро бардоред: ӯ аз ҷадвал ва қайд нопадид мешавад.',
  'journal.allStaff': 'Ҳамаи духтурон',
  'journal.noStaff': 'Духтурон ва хизматҳоро илова кунед — ҷадвал дар ин ҷо пайдо мешавад.',
  'journal.hint': 'Барои қайд кардани мизоҷ ба ҷои холӣ дар сутуни духтур пахш кунед.',
  'appt.staff': 'Духтур', 'appt.anyStaff': '— ҳар духтур —',
  'clients.marketing': 'Ба гирифтани хабарҳои клиника дар Telegram розӣ аст',
  'clients.consentSrc.salon': 'аз ҷониби клиника қайд шуд',
  'settings.salon': 'Клиника', 'settings.lang': 'Забони клиника: бот ва хотиррасонӣ',
  'settings.linkStaff': 'Корти духтур',
  'settings.usersHint': 'Маъмур ҷадвал ва маълумотномаҳоро пеш мебарад, духтур ҷадвалро мебинад.',
  'settings.slug': 'Номи клиника дар пайванд',
  'settings.botHint': 'Ин пайвандро ба мизоҷон диҳед: дар шабакаҳои иҷтимоӣ, визитка, QR-код. Мизоҷ онро кушода, якбора ба қайди клиникаи шумо меафтад.',
  'settings.planFree': 'Ройгон — як духтури корӣ, бе хабарномаҳо',
  'settings.backupHint': 'Ҳамаи маълумоти клиника дар як файл: духтурон, хизматҳо, мизоҷон, қайдҳо. Танҳо соҳиб.',
  'mail.textHint': 'Ивазкуниҳо: {name} — номи мизоҷ, {salon} — номи клиника. Дар поёни паём худаш «Даст кашидан: /stop» илова мешавад.',
  'role.master': 'Духтур',
  'rooms.hint': 'Ба духтур утоқашро нишон диҳед — дар як утоқ ду қайд дар як вақт намешавад, ҳатто ба духтурони гуногун.',
  'rooms.empty': 'Утоқ нест — бархӯрдҳо танҳо дар духтур санҷида мешаванд.',
  'files.title': 'Рентген ва суратҳо',
};

const DICT = { ru: RU, tg: TG };
const CLINIC = { ru: CLINIC_RU, tg: CLINIC_TG };
let lang = 'ru';
let kind = 'salon';

export function setLang(l) {
  lang = DICT[l] ? l : 'ru';
  document.documentElement.lang = lang;
}
export const getLang = () => lang;

/** Тип заведения текущего салона: 'salon' | 'clinic'. Без входа — салон. */
export function setKind(k) { kind = k === 'clinic' ? 'clinic' : 'salon'; }
export const getKind = () => kind;

const toPatient = (s) => s.replace(/клиент/g, 'пациент').replace(/Клиент/g, 'Пациент');

/**
 * @param {string} key
 * @param {Record<string, string|number>} [vars]
 */
export function t(key, vars) {
  let s;
  if (kind === 'clinic') {
    s = CLINIC[lang]?.[key] ?? DICT[lang]?.[key];
    if (s === undefined) s = CLINIC_RU[key] ?? RU[key];
    if (s !== undefined && (lang === 'ru' || !DICT[lang]?.[key])) s = toPatient(s);
  } else {
    s = DICT[lang]?.[key] ?? RU[key];
  }
  s = s ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v));
  return s;
}
