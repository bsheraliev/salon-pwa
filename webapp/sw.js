/* Service worker: кэшируем оболочку и чтение API, после первого открытия приложение запускается
   и показывает журнал без интернета. Запись/правка — только через сеть (очередь отложенных
   изменений живёт в приложении, js/api.js). Номер версии — в js/version.js (`npm run bump`). */

importScripts('js/version.js');
const VERSION = self.APP_VERSION;
const API_CACHE = 'salon-api-v1';   // не зависит от версии оболочки: данные переживают обновление кода

const SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'js/version.js',
  'js/sw-register.js',
  'js/app.js',
  'js/api.js',
  'js/store.js',
  'js/i18n.js',
  'js/ui.js',
  'js/pages/login.js',
  'js/pages/journal.js',
  'js/pages/clients.js',
  'js/pages/staff.js',
  'js/pages/services.js',
  'js/pages/mailings.js',
  'js/pages/reports.js',
  'js/pages/settings.js',
  'policy.html',
  'guide.html',
  'contracts/index.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

// Что из API можно отдавать из кэша без сети: журнал, клиенты, справочники, салон.
// Слоты, вход и здоровье — только сеть: устаревшие слоты опаснее, чем их отсутствие.
const API_CACHEABLE = /^\/api\/(appointments|journal\/week|clients|staff|services|rooms|salon|users|mailings|reports)(\/|\?|$)/;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(VERSION)
      // Отдельными запросами: один недостающий файл не должен ломать установку.
      .then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k !== VERSION && !k.startsWith('salon-api'))
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// На localhost (разработка) — сначала сеть, кэш только как запасной вариант: правки видны
// с первого обновления. В проде — мгновенно из кэша, обновление в фоне (нужны два обновления).
const DEV = ['localhost', '127.0.0.1'].includes(location.hostname);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  if (url.pathname.includes('/client/')) return;   // приложение клиента в Telegram — всегда с сети

  if (url.pathname.startsWith('/api/')) {
    if (API_CACHEABLE.test(url.pathname)) e.respondWith(apiNetworkFirst(req));
    return;   // остальное API — только сеть, без вмешательства
  }

  if (DEV) {
    e.respondWith(fetch(req).then((res) => {
      remember(req, res);
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match('index.html'))));
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) {
        // Освежаем кэш в фоне, но отдаём мгновенно — пользователь не ждёт сеть.
        fetch(req).then((res) => remember(req, res)).catch(() => {});
        return hit;
      }
      return fetch(req)
        .then((res) => {
          remember(req, res);
          return res;
        })
        .catch(() => caches.match('index.html'));
    }),
  );
});

/**
 * Положить удачный ответ в кэш оболочки. Клонировать нужно СРАЗУ, синхронно: как только ответ
 * ушёл в respondWith, браузер начинает читать его тело, и запоздалый clone() падает —
 * молча, а кэш остаётся старым (эта грабля сидела в шаблоне).
 */
function remember(req, res) {
  if (!res.ok) return;
  const copy = res.clone();
  caches.open(VERSION).then((c) => c.put(req, copy)).catch(() => {});
}

/**
 * Чтение API: сначала сеть; удачный ответ кладём в кэш с меткой времени (x-cached-at).
 * Нет сети — отдаём последнее сохранённое, приложение по метке покажет «данные на HH:MM».
 * Нет и кэша — честный 503 в формате API, а не index.html.
 */
async function apiNetworkFirst(req) {
  try {
    const res = await fetch(req);
    if (res.ok) {
      const headers = new Headers(res.headers);
      headers.set('x-cached-at', new Date().toISOString());
      const body = await res.clone().arrayBuffer();
      const cache = await caches.open(API_CACHE);
      await cache.put(req, new Response(body, { status: res.status, statusText: res.statusText, headers }));
    }
    return res;
  } catch {
    const hit = await caches.match(req, { cacheName: API_CACHE });
    if (hit) return hit;
    return new Response(JSON.stringify({ ok: false, error: 'offline' }),
      { status: 503, headers: { 'content-type': 'application/json' } });
  }
}
