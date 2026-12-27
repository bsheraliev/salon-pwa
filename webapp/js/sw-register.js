/* Регистрация service worker — вне модуля, чтобы работало и при открытии по file:// без ошибок в консоли.
   Отдельным файлом: скрипты внутри страницы запрещены защитным заголовком (CSP, server.js). */
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
