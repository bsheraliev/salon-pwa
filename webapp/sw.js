/* Service worker: кэшируем оболочку, после первого открытия приложение запускается без
   интернета. Запросы к /api/ никогда не кэшируются — журнал всегда свежий с сервера.
   Номер версии — в js/version.js (`npm run bump`). */

importScripts('js/version.js');
const VERSION = self.APP_VERSION;

const SHELL = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'js/version.js',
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
  'js/pages/settings.js',
  'contracts/index.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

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
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// На localhost (разработка) — сначала сеть, кэш только как запасной вариант: правки видны
// с первого обновления. В проде — мгновенно из кэша, обновление в фоне (нужны два обновления).
const DEV = ['localhost', '127.0.0.1'].includes(location.hostname);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;

  if (DEV) {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match('index.html'))));
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      if (hit) {
        // Освежаем кэш в фоне, но отдаём мгновенно — пользователь не ждёт сеть.
        fetch(req).then((res) => {
          if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
        }).catch(() => {});
        return hit;
      }
      return fetch(req)
        .then((res) => {
          if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(() => caches.match('index.html'));
    }),
  );
});
