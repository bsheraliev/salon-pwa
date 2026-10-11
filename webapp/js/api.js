// @ts-check
/* Клиент к серверу. Единственное место, где приложение ходит в сеть.
   Любой вызов может вернуть { ok:false, error } — это штатная ситуация, а не повод падать. */

import { store } from './store.js';
import { t } from './i18n.js';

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
 * @returns {Promise<{ok:boolean, status:number, data?:any, error?:string}>}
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
    if (res.status === 401 && token) {
      // Сеанс отозван или истёк — возвращаемся на экран входа.
      clearSession();
      dispatchEvent(new Event('auth:lost'));
    }
    if (!res.ok) return { ok: false, status: res.status, error: json?.error || `HTTP ${res.status}` };
    return { ok: true, status: res.status, data: json?.data };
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
}
export const currentUser  = () => store.get('user');
export const currentSalon = () => store.get('salon');
