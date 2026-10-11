// @ts-check
/* Клиент к серверу. Единственное место, где приложение ходит в сеть.
   Любой вызов может вернуть { ok:false, error } — это штатная ситуация, а не повод падать.
   Чтение без сети отдаёт service worker из кэша (в ответе будет cachedAt). Безопасные правки
   (статус и заметка записи) без сети откладываются в очередь и уходят, когда связь появится. */

import { store } from './store.js';
import { t } from './i18n.js';
import { makeId } from '../contracts/index.js';

const API_CACHE = 'salon-api-v1';   // то же имя, что в sw.js

/** База API: по умолчанию тот же адрес, с которого открыто приложение; переопределяется в Настройках. */
export function apiBase() {
  const saved = store.get('apiBase', '');
  if (saved) return String(saved).replace(/\/$/, '');
  if (location.protocol.startsWith('http')) return location.origin;
  return 'http://localhost:8210';
}

/**
 * @param {string} path например '/api/staff'
 * @param {{method?:string, body?:any, timeout?:number}} [opts]
 * @returns {Promise<{ok:boolean, status:number, data?:any, error?:string, cachedAt?:string|null}>}
 *   status 0 — сети нет (или сервер недоступен); всё остальное — ответ сервера.
 */
export async function api(path, { method = 'GET', body = undefined, timeout = 20000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeout);
  const token = store.get('token', '');
  try {
    const res = await fetch(apiBase() + path, {
      method,
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    // Заглушка service worker «нет сети и нет кэша» — это отсутствие связи, не ответ сервера.
    if (res.status === 503 && json?.error === 'offline') return { ok: false, status: 0, error: t('api.offline') };
    if (res.status === 401 && token) {
      // Сеанс отозван или истёк — возвращаемся на экран входа.
      clearSession();
      dispatchEvent(new Event('auth:lost'));
    }
    if (!res.ok) return { ok: false, status: res.status, error: json?.error || `HTTP ${res.status}` };
    return { ok: true, status: res.status, data: json?.data, cachedAt: res.headers.get('x-cached-at') };
  } catch (e) {
    return { ok: false, status: 0, error: e.name === 'AbortError' ? t('api.timeout') : t('api.offline') };
  } finally {
    clearTimeout(timer);
  }
}

export const apiGet    = (path) => api(path);
export const apiPost   = (path, body) => api(path, { method: 'POST', body });
export const apiPatch  = (path, body) => api(path, { method: 'PATCH', body });
export const apiPut    = (path, body) => api(path, { method: 'PUT', body });
export const apiDelete = (path) => api(path, { method: 'DELETE' });

// ───────── Очередь отложенных изменений

/** @typedef {{id:string, at:string, path:string, method:string, body:any}} OutboxItem */

/** @returns {OutboxItem[]} */
export const outbox = () => store.get('outbox', []);
function setOutbox(list) {
  store.set('outbox', list);
  dispatchEvent(new Event('outbox:changed'));
}

/**
 * PATCH, который без сети не теряется, а ждёт её. Только для правок, где нет риска
 * столкновения: статус и заметка записи. Новая запись и перенос так не делаются — они
 * могут занять уже занятое время, это проверяет только сервер.
 * @returns {Promise<{ok:boolean, status:number, data?:any, error?:string, queued?:boolean}>}
 */
export async function apiPatchQueued(path, body) {
  const r = await api(path, { method: 'PATCH', body });
  if (r.ok || r.status !== 0) return r;
  // Одна запись — одна отложенная правка: новое поверх старого.
  const rest = outbox().filter((x) => x.path !== path);
  const prev = outbox().find((x) => x.path === path);
  setOutbox([...rest, { id: makeId('ob'), at: new Date().toISOString(), path, method: 'PATCH', body: { ...(prev?.body || {}), ...body } }]);
  return { ok: true, status: 0, queued: true };
}

let replaying = false;
/** Отправить очередь по порядку. Связи нет — останавливаемся и ждём следующего повода. */
export async function replayOutbox() {
  if (replaying || !outbox().length) return;
  replaying = true;
  let sent = 0;
  try {
    let list = outbox();
    while (list.length) {
      const item = list[0];
      const r = await api(item.path, { method: item.method, body: item.body });
      if (!r.ok && r.status === 0) break;
      list = list.slice(1);
      setOutbox(list);
      if (r.ok) sent++;
      else dispatchEvent(new CustomEvent('outbox:failed', { detail: { item, error: r.error } }));
    }
  } finally {
    replaying = false;
  }
  if (sent) dispatchEvent(new CustomEvent('outbox:sent', { detail: { count: sent } }));
}

/** Наложить отложенные правки на список записей, чтобы журнал показывал их до отправки. */
export function applyOutbox(appointments) {
  const items = outbox();
  if (!items.length) return appointments;
  return appointments.map((a) => {
    const it = items.find((x) => x.path === `/api/appointments/${a.id}`);
    return it ? { ...a, ...it.body, pending: true } : a;
  });
}

// ───────── Сеанс

/** Сеанс: токен, пользователь и салон — в локальном хранилище. */
export function saveSession({ token, user, salon }) {
  store.set('token', token);
  store.set('user', user);
  store.set('salon', salon);
}
export function clearSession() {
  store.remove('token');
  store.remove('user');
  store.remove('salon');
  store.remove('outbox');
  // Данные салона не должны оставаться на устройстве после выхода.
  if ('caches' in self) caches.delete(API_CACHE).catch(() => {});
}
export const currentUser  = () => store.get('user');
export const currentSalon = () => store.get('salon');
