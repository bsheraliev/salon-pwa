// @ts-check
/* Локальное хранилище: сеанс (токен, пользователь, салон), язык, адрес сервера.
   Сознательно на localStorage: данных мало, а грабли с прерванной миграцией IndexedDB —
   реальные. Журнал записей здесь не хранится — он всегда с сервера (офлайн-журнал — спринт S3). */

const KEY = 'salon-pwa';
const SCHEMA_VERSION = 1;

/** @type {{v:number, data:Record<string, any>}} */
let state = { v: SCHEMA_VERSION, data: {} };

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    // Приватный режим или переполнение — приложение должно продолжать работать.
    console.warn('[store] не удалось сохранить:', e);
  }
}

export const store = {
  init() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) { persist(); return; }
      state = migrate(JSON.parse(raw));
      persist();
    } catch (e) {
      console.warn('[store] битые данные, начинаю с чистого:', e);
      state = { v: SCHEMA_VERSION, data: {} };
      persist();
    }
  },

  /** @param {string} key @param {any} [fallback] */
  get(key, fallback = null) {
    return key in state.data ? state.data[key] : fallback;
  },

  /** @param {string} key @param {any} value */
  set(key, value) {
    state.data[key] = value;
    persist();
    return value;
  },

  remove(key) { delete state.data[key]; persist(); },
};

/** Миграции между версиями схемы. Каждый шаг — отдельный if, по возрастанию. */
function migrate(parsed) {
  const s = parsed && typeof parsed === 'object' && parsed.data ? parsed : { v: 0, data: parsed || {} };
  s.v = SCHEMA_VERSION;
  return s;
}
