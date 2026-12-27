// @ts-check
/* Шелл приложения: вход, маршруты, меню, переходы, самопроверка.
   Новая страница = запись в ROUTES + функция в PAGES. Оба места, иначе selfCheck() отругается. */

import { store } from './store.js';
import { t, setLang, getLang, setKind } from './i18n.js';
import { apiGet, currentUser, currentSalon, clearSession, outbox, replayOutbox } from './api.js';
import { toast } from './ui.js';
import { pageLogin, pageReset } from './pages/login.js';
import { pageJournal } from './pages/journal.js';
import { pageClients } from './pages/clients.js';
import { pageStaff } from './pages/staff.js';
import { pageServices } from './pages/services.js';
import { pageMailings } from './pages/mailings.js';
import { pageReports } from './pages/reports.js';
import { pageSettings } from './pages/settings.js';

/** Порядок в меню = порядок здесь. roles — кому пункт виден. */
export const ROUTES = [
  { id: 'journal',  title: 'nav.journal',  roles: ['owner', 'admin', 'master'] },
  { id: 'clients',  title: 'nav.clients',  roles: ['owner', 'admin', 'master'] },
  { id: 'staff',    title: 'nav.staff',    roles: ['owner', 'admin'] },
  { id: 'services', title: 'nav.services', roles: ['owner', 'admin'] },
  { id: 'mailings', title: 'nav.mailings', roles: ['owner', 'admin'] },
  { id: 'reports',  title: 'nav.reports',  roles: ['owner', 'admin'] },
  { id: 'settings', title: 'nav.settings', roles: ['owner', 'admin', 'master'] },
];

/** Отрисовщики страниц. Каждый возвращает DOM-узел. */
const PAGES = {
  journal: pageJournal,
  clients: pageClients,
  staff: pageStaff,
  services: pageServices,
  mailings: pageMailings,
  reports: pageReports,
  settings: pageSettings,
};

const $ = (sel) => /** @type {HTMLElement} */ (document.querySelector(sel));
const allowed = (id) => ROUTES.find((r) => r.id === id)?.roles.includes(currentUser()?.role);

/** Переход на страницу. Только так — прямую подмену location.hash не использовать. */
export function go(id) {
  if (!PAGES[id] || !allowed(id)) { if (PAGES[id]) console.warn(`[go] «${id}» недоступна роли, ухожу в журнал`); id = 'journal'; }
  if (location.hash !== `#${id}`) { location.hash = id; return; } // сработает hashchange
  render(id);
}
// @ts-ignore — нужен из inline-обработчиков в разметке страниц
window.go = go;

function render(id) {
  if (!currentUser()) return;
  if (!PAGES[id] || !allowed(id)) id = 'journal';
  const page = $('#page');
  page.innerHTML = '';
  page.appendChild(PAGES[id]());
  page.scrollTop = 0;
  document.querySelectorAll('#sidebar button').forEach((b) => {
    const active = /** @type {HTMLElement} */ (b).dataset.route === id;
    if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  closeMenu();
}

function buildMenu() {
  const nav = $('#sidebar');
  nav.innerHTML = '';
  for (const r of ROUTES) {
    if (!allowed(r.id)) continue;
    const b = document.createElement('button');
    b.textContent = t(r.title);
    b.dataset.route = r.id;
    b.onclick = () => go(r.id);
    nav.appendChild(b);
  }
  // Проводник — отдельная страница (webapp/guide.html), не раздел приложения: в ROUTES не входит.
  const g = document.createElement('a');
  g.href = 'guide.html';
  g.className = 'guide-link';
  g.textContent = t('nav.guide');
  nav.appendChild(g);
}

const openMenu  = () => { $('#sidebar').classList.add('open'); $('#scrim').hidden = false; };
const closeMenu = () => { $('#sidebar').classList.remove('open'); $('#scrim').hidden = true; };

function paintNet() {
  const b = $('#netBadge');
  const n = outbox().length;
  b.textContent = (navigator.onLine ? t('net.online') : t('net.offline')) + (n ? ` · ${t('offline.pending', { n })}` : '');
  b.classList.toggle('online', navigator.onLine && !n);
  b.classList.toggle('pending', n > 0);
}

/** Перерисовать текущую страницу (после прихода отложенных изменений). */
const rerender = () => render(location.hash.slice(1) || 'journal');

// Очередь отложенных правок: пробуем отправить при старте, при появлении сети и раз в полминуты.
addEventListener('outbox:changed', paintNet);
addEventListener('outbox:sent', (e) => { toast(t('offline.synced', { n: /** @type {CustomEvent} */ (e).detail.count }), 'ok'); rerender(); });
addEventListener('outbox:failed', (e) => toast(t('offline.failed', { error: /** @type {CustomEvent} */ (e).detail.error }), 'err'));
addEventListener('online', () => { paintNet(); replayOutbox(); });
setInterval(() => { if (outbox().length && currentUser()) replayOutbox(); }, 30_000);

/** Шапка и меню под текущий салон и язык. Вызывается после входа и после смены настроек. */
/** Язык на этом устройстве: выбранный в шапке; иначе язык салона; иначе язык браузера. */
const deviceLang = () => store.get('lang') || currentSalon()?.lang
  || (String(navigator.language || '').toLowerCase().startsWith('tg') ? 'tg' : 'ru');

function paintLang() {
  document.querySelectorAll('#langSeg button').forEach((b) =>
    b.classList.toggle('on', /** @type {HTMLElement} */ (b).dataset.lang === getLang()));
}

/** Переключить язык на этом устройстве и перерисовать текущий экран. */
function switchLang(l) {
  if (l === getLang()) return;
  store.set('lang', l);
  setLang(l);
  if (document.body.classList.contains('auth')) showLogin();
  else { refreshShell(); rerender(); }
  paintLang();
  paintNet();
}

export function refreshShell() {
  const salon = currentSalon();
  setKind(salon?.kind);
  setLang(deviceLang());
  paintLang();
  $('#brand').textContent = salon?.name || t('app.name');
  // @ts-ignore — константа из js/version.js
  $('#verBadge').textContent = String(self.APP_VERSION || '');
  buildMenu();
  paintNet();
}
addEventListener('salon:changed', refreshShell);

/** Самопроверка: ловит рассинхрон ROUTES/PAGES до того, как его поймает пользователь. */
export function selfCheck() {
  const problems = [];
  for (const r of ROUTES) if (!PAGES[r.id]) problems.push(`ROUTES: «${r.id}» без отрисовщика в PAGES`);
  for (const id of Object.keys(PAGES)) {
    if (!ROUTES.some((r) => r.id === id)) problems.push(`PAGES: «${id}» не попал в меню (ROUTES)`);
  }
  if (problems.length) console.error('[selfCheck]\n' + problems.join('\n'));
  return problems;
}
// @ts-ignore — чтобы дёргать руками из консоли
window.selfCheck = selfCheck;

function showLogin() {
  document.body.classList.add('auth');
  setKind('salon');
  $('#sidebar').innerHTML = '';
  $('#brand').textContent = t('app.name');
  paintLang();
  const page = $('#page');
  page.innerHTML = '';
  page.appendChild(pageLogin({ onDone: () => { document.body.classList.remove('auth'); boot(); } }));
}

/** Ссылка из бота «задать новый пароль». Ключ сразу убираем из адреса и истории браузера. */
function showReset() {
  const m = /^#reset=(.+)$/.exec(location.hash);
  if (!m) return false;
  history.replaceState(null, '', location.pathname);
  document.body.classList.add('auth');
  $('#sidebar').innerHTML = '';
  const page = $('#page');
  page.innerHTML = '';
  page.appendChild(pageReset({ token: m[1], onDone: () => { document.body.classList.remove('auth'); boot(); } }));
  return true;
}

function boot() {
  refreshShell();
  go(location.hash.slice(1) || 'journal');
  render(location.hash.slice(1) || 'journal');
  replayOutbox();
}

async function start() {
  store.init();
  setLang(deviceLang());
  selfCheck();
  document.querySelectorAll('#langSeg button').forEach((b) => {
    /** @type {HTMLElement} */ (b).onclick = () => switchLang(/** @type {HTMLElement} */ (b).dataset.lang);
  });
  $('#burger').onclick = () => $('#sidebar').classList.contains('open') ? closeMenu() : openMenu();
  $('#scrim').onclick = closeMenu;
  addEventListener('hashchange', () => showReset() || render(location.hash.slice(1) || 'journal'));
  addEventListener('offline', paintNet);
  addEventListener('auth:lost', showLogin);
  paintNet();

  if (showReset()) return;
  if (!store.get('token')) return showLogin();

  // Освежаем сеанс: токен мог истечь, настройки салона — измениться с другого устройства.
  const me = await apiGet('/api/auth/me');
  if (me.ok) { store.set('user', me.data.user); store.set('salon', me.data.salon); }
  else if (me.status === 401) { clearSession(); return showLogin(); }
  // Сервер недоступен (status 0) — показываем приложение с тем, что сохранено.
  boot();
}

start();
