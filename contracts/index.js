// @ts-check
/* Контракты — единственное место, где описана форма данных, которой обмениваются клиент и
   сервер. Обычный ES-модуль без сборки: браузер импортирует `../contracts/index.js`,
   сервер — `../../contracts/index.js`. Меняешь поле — меняешь здесь, а не в двух местах. */

export const API_VERSION = 1;

/** Роли пользователей салона. Владелец — всё; администратор — журнал и справочники; мастер — журнал. */
export const ROLES = ['owner', 'admin', 'master'];
/** Статусы записи. `cancelled` освобождает время мастера, остальные — занимают. */
export const STATUSES = ['booked', 'done', 'no_show', 'cancelled'];
export const DEFAULT_TZ = 'Asia/Dushanbe';
/** Шаг сетки свободного времени, минут. */
export const SLOT_STEPS = [10, 15, 20, 30];
export const LANGS = ['ru', 'tg'];
/** Тип заведения: от него зависят слова (салон/мастер или клиника/врач/пациент), логика одна. */
export const KINDS = ['salon', 'clinic'];
/** Виды файлов в карточке клиента: рентген, фото до, фото после, другое. */
export const FILE_KINDS = ['xray', 'before', 'after', 'other'];
export const FILE_MIMES = ['image/jpeg', 'image/png', 'image/webp'];
/** Предел одного файла после декодирования base64, байт. Браузер сжимает снимок заранее. */
export const FILE_MAX_BYTES = 3 * 1024 * 1024;
/** Понедельник первый — так привычнее в РТ. Номера дней — как в JS `Date.getDay()` (0 = воскресенье). */
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];
/** Сегменты рассылок. */
export const SEGMENT_TYPES = ['all', 'inactive', 'birthday', 'service'];
export const MAILING_STATUSES = ['scheduled', 'sending', 'done', 'cancelled'];
/** Тарифы: free — один мастер и без рассылок; pro — без ограничений. */
export const PLANS = ['free', 'pro'];
/** На сколько месяцев можно оплатить тариф «Про» за один раз. */
export const PAY_MONTHS = [1, 3, 12];

/**
 * Описание сущностей: тип поля, обязательность, пределы. Хватает без Zod и без сборки.
 * Для строк min/max — длина, для чисел — значение. oneOf — допустимые значения.
 */
export const SCHEMAS = {
  register: {
    salonName: { type: 'string', required: true, max: 120 },
    name:      { type: 'string', required: true, max: 120 },
    phone:     { type: 'string', required: true, max: 32 },
    password:  { type: 'string', required: true, min: 6, max: 128 },
    lang:      { type: 'string', required: false, oneOf: LANGS },
    kind:      { type: 'string', required: false, oneOf: KINDS },
  },
  login: {
    phone:    { type: 'string', required: true, max: 32 },
    password: { type: 'string', required: true, max: 128 },
  },
  passwordChange: {
    oldPassword: { type: 'string', required: true, max: 128 },
    newPassword: { type: 'string', required: true, min: 6, max: 128 },
  },
  passwordReset: {
    token:       { type: 'string', required: true, max: 256 },
    newPassword: { type: 'string', required: true, min: 6, max: 128 },
  },
  passwordSet: {
    newPassword: { type: 'string', required: true, min: 6, max: 128 },
  },
  salonPatch: {
    name:        { type: 'string', required: false, min: 1, max: 120 },
    phone:       { type: 'string', required: false, max: 32 },
    address:     { type: 'string', required: false, max: 200 },
    tz:          { type: 'string', required: false, min: 1, max: 64 },
    lang:        { type: 'string', required: false, oneOf: LANGS },
    kind:        { type: 'string', required: false, oneOf: KINDS },
    slotStepMin: { type: 'number', required: false, oneOf: SLOT_STEPS },
    slug:        { type: 'string', required: false, max: 40 },     // имя салона в ссылке записи
    reminders:   { type: 'boolean', required: false },             // напоминания клиентам в Telegram
    bonusEvery:  { type: 'number', required: false, min: 0, max: 20 }, // каждый N-й визит бесплатно; 0 — выкл
  },
  user: {
    name:     { type: 'string', required: true, max: 120 },
    phone:    { type: 'string', required: true, max: 32 },
    password: { type: 'string', required: true, min: 6, max: 128 },
    role:     { type: 'string', required: true, oneOf: ROLES },
    staffId:  { type: 'string', required: false, max: 64 },
  },
  userPatch: {
    name:   { type: 'string',  required: false, min: 1, max: 120 },
    role:   { type: 'string',  required: false, oneOf: ROLES },
    active: { type: 'boolean', required: false },
  },
  staff: {
    name:   { type: 'string',  required: true,  max: 120 },
    phone:  { type: 'string',  required: false, max: 32 },
    color:  { type: 'string',  required: false, max: 16 },
    active: { type: 'boolean', required: false },
    sort:   { type: 'number',  required: false, min: 0, max: 1000 },
    roomId: { type: 'string',  required: false, max: 64 },    // кабинет по умолчанию; '' — без кабинета
  },
  /** Кабинет (рабочее место): два врача не попадут в него одновременно. */
  room: {
    name:   { type: 'string',  required: true,  max: 60 },
    active: { type: 'boolean', required: false },
    sort:   { type: 'number',  required: false, min: 0, max: 1000 },
  },
  /** Файл клиента. data — base64 без префикса data:. */
  clientFile: {
    kind: { type: 'string', required: true,  oneOf: FILE_KINDS },
    mime: { type: 'string', required: true,  oneOf: FILE_MIMES },
    data: { type: 'string', required: true,  max: Math.ceil(FILE_MAX_BYTES / 3) * 4 + 4 },
    note: { type: 'string', required: false, max: 200 },
    consent: { type: 'boolean', required: false },             // сотрудник отметил согласие, если его не было
  },
  /** Недельный график: массив дней { weekday, startMin, endMin }; дня нет в массиве — выходной. */
  schedule: {
    days: { type: 'array', required: true },
  },
  dayOff: {
    day:    { type: 'string', required: true,  max: 10 },   // ГГГГ-ММ-ДД
    reason: { type: 'string', required: false, max: 120 },
  },
  service: {
    name:        { type: 'string',  required: true,  max: 120 },
    durationMin: { type: 'number',  required: true,  min: 5, max: 600 },
    price:       { type: 'number',  required: false, min: 0, max: 1000000 },
    active:      { type: 'boolean', required: false },
    sort:        { type: 'number',  required: false, min: 0, max: 1000 },
    recallMonths: { type: 'number', required: false, min: 0, max: 36 }, // позвать на повторный визит; 0 — нет
  },
  client: {
    name:        { type: 'string',  required: true,  max: 120 },
    phone:       { type: 'string',  required: false, max: 32 },
    note:        { type: 'string',  required: false, max: 500 },
    birthday:    { type: 'string',  required: false, max: 10 },   // ГГГГ-ММ-ДД или ММ-ДД
    marketingOk: { type: 'boolean', required: false },            // согласие на рассылки
    consent:     { type: 'boolean', required: false },            // салон отмечает: согласие на обработку данных получено
  },
  /** Рассылка. segment проверяется отдельно (segments.js): { type, days | within | serviceId }. */
  mailing: {
    title:       { type: 'string', required: true,  max: 120 },
    text:        { type: 'string', required: true,  min: 5, max: 2000 },
    segment:     { type: 'object', required: true },
    scheduledAt: { type: 'string', required: false, max: 32 },
  },
  /** Новая запись. Клиент — либо существующий (clientId), либо имя (+телефон): найдём или заведём. */
  appointment: {
    staffId:     { type: 'string', required: true,  max: 64 },
    serviceId:   { type: 'string', required: true,  max: 64 },
    startsAt:    { type: 'string', required: true,  max: 32 },   // ISO 8601, UTC
    clientId:    { type: 'string', required: false, max: 64 },
    clientName:  { type: 'string', required: false, max: 120 },
    clientPhone: { type: 'string', required: false, max: 32 },
    note:        { type: 'string', required: false, max: 500 },
    roomId:      { type: 'string', required: false, max: 64 },   // по умолчанию — кабинет врача
  },
  /** Запись из приложения клиента в Telegram. Имя и телефон — только при первой записи. */
  clientBooking: {
    serviceId: { type: 'string', required: true,  max: 64 },
    staffId:   { type: 'string', required: true,  max: 64 },
    startsAt:  { type: 'string', required: true,  max: 32 },
    name:      { type: 'string', required: false, max: 120 },
    phone:     { type: 'string', required: false, max: 32 },
    consent:   { type: 'boolean', required: false },   // согласие на обработку данных — обязательно при первой записи
  },
  appointmentPatch: {
    status:    { type: 'string', required: false, oneOf: STATUSES },
    note:      { type: 'string', required: false, max: 500 },
    startsAt:  { type: 'string', required: false, max: 32 },
    staffId:   { type: 'string', required: false, max: 64 },
    serviceId: { type: 'string', required: false, max: 64 },
    roomId:    { type: 'string', required: false, max: 64 },
  },
};

/**
 * Проверяет объект по схеме. Возвращает список ошибок — пустой значит «годно».
 * Лишние поля — тоже ошибка: опечатка в имени поля должна быть видна сразу.
 * @param {string} name имя схемы из SCHEMAS
 * @param {any} obj
 * @returns {string[]}
 */
export function validate(name, obj) {
  const schema = SCHEMAS[name];
  if (!schema) return [`неизвестная схема: ${name}`];
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return ['ожидался объект'];

  const errors = [];
  for (const [field, rule] of Object.entries(schema)) {
    const v = obj[field];
    if (v === undefined || (rule.required && (v === null || v === ''))) {
      if (rule.required) errors.push(`${field}: обязательное поле`);
      continue;
    }
    // Дальше поле прислано: null — не «пропущено», а ошибка типа (иначе правка пишет его в базу).
    const actual = Array.isArray(v) ? 'array' : typeof v;   // object — обычный объект, не массив
    if (actual !== rule.type || (rule.type === 'number' && !Number.isFinite(v))) {
      errors.push(`${field}: ожидался ${rule.type}`);
      continue;
    }
    if (rule.type === 'string') {
      if (rule.max && v.length > rule.max) errors.push(`${field}: длиннее ${rule.max} символов`);
      if (rule.min && v.length < rule.min) errors.push(v ? `${field}: короче ${rule.min} символов` : `${field}: не может быть пустым`);
    }
    if (rule.type === 'number') {
      if (!Number.isInteger(v)) errors.push(`${field}: нужно целое число`);     // в базе все числа — INTEGER
      if (rule.max !== undefined && v > rule.max) errors.push(`${field}: больше ${rule.max}`);
      if (rule.min !== undefined && v < rule.min) errors.push(`${field}: меньше ${rule.min}`);
    }
    if (rule.oneOf && !rule.oneOf.includes(v)) errors.push(`${field}: допустимо ${rule.oneOf.join(', ')}`);
  }
  for (const field of Object.keys(obj)) {
    if (!schema[field]) errors.push(`${field}: поля нет в схеме`);
  }
  return errors;
}

/** Короткий уникальный id с префиксом сущности, например ap_m2x9k1_a8f3c2. */
export function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/** Минуты от полуночи → «09:30». */
export function fmtMin(m) {
  const h = Math.floor(m / 60), mm = m % 60;
  return `${String(h).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/** «09:30» → минуты от полуночи; null, если строка не время. */
export function parseHM(s) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const h = Number(m[1]), mm = Number(m[2]);
  if (h > 24 || mm > 59) return null;
  return h * 60 + mm;
}

/** Телефон к единому виду: +992XXXXXXXXX. Девять цифр без кода считаем таджикским номером. */
export function normPhone(raw) {
  let d = String(raw || '').replace(/[^\d+]/g, '');
  if (d.startsWith('00')) d = '+' + d.slice(2);
  const digits = d.replace(/\D/g, '');
  if (d.startsWith('+')) return digits ? '+' + digits : '';
  if (digits.length === 9) return '+992' + digits;
  if (digits.length === 12 && digits.startsWith('992')) return '+' + digits;
  return digits ? '+' + digits : '';
}

/** Единая форма ответа API: { ok, data } либо { ok:false, error }. */
export const ok = (data) => ({ ok: true, data });
export const fail = (error) => ({ ok: false, error: String(error) });
