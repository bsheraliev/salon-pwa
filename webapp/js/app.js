// @ts-check
/* Шелл приложения: вход, маршруты, меню, переходы, самопроверка.
   Новая страница = запись в ROUTES + функция в PAGES. Оба места, иначе selfCheck() отругается. */

import { store } from './store.js';
import { t, setLang } from './i18n.js';
import { apiGet, currentUser, currentSalon, clearSession } from './api.js';
import { pageLogin } from './pages/login.js';
import { pageJournal } from './pages/journal.js';
import { pageClients } from './pages/clients.js';
import { pageStaff } from './pages/staff.js';
import { pageServices } from './pages/services.js';
import { pageSettings } from './pages/settings.js';

/** Порядок в меню = порядок здесь. roles — кому пункт виден. */
export const ROUTES = [
  { id: 'journal',  title: 'nav.journal',  roles: ['owner', 'admin', 'master'] },
  { id: 'clients',  title: 'nav.clients',  roles: ['owner', 'admin', 'master'] },
  { id: 'staff',    title: 'nav.staff',    roles: ['owner', 'admin'] },
  { id: 'services', title: 'nav.services', roles: ['owner', 'admin'] },
  { id: 'settings', title: 'nav.settings', roles: ['owner', 'admin', 'master'] },
];

/** Отрисовщики страниц. Каждый возвращает DOM-узел. */
const PAGES = {
  journal: pageJournal,
  clients: pageClients,
  staff: pageStaff,
  services: pageServices,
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
}

const openMenu  = () => { $('#sidebar').classList.add('open'); $('#scrim').hidden = false; };
const closeMenu = () => { $('#sidebar').classList.remove('open'); $('#scrim').hidden = true; };

function paintNet() {
  const b = $('#netBadge');
  b.textContent = navigator.onLine ? t('net.online') : t('net.offline');
  b.classList.toggle('online', navigator.onLine);
}

/** Шапка и меню под текущий салон и язык. Вызывается после входа и после смены настроек. */
export function refreshShell() {
  const salon = currentSalon();
  setLang(store.get('lang') || salon?.lang || 'ru');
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
  $('#sidebar').innerHTML = '';
  $('#brand').textContent = t('app.name');
  const page = $('#page');
  page.innerHTML = '';
  page.appendChild(pageLogin({ onDone: () => { document.body.classList.remove('auth'); boot(); } }));
}

function boot() {
  refreshShell();
  go(location.hash.slice(1) || 'journal');
  render(location.hash.slice(1) || 'journal');
}

async function start() {
  store.init();
  setLang(store.get('lang') || currentSalon()?.lang || 'ru');
  selfCheck();
  $('#burger').onclick = () => $('#sidebar').classList.contains('open') ? closeMenu() : openMenu();
  $('#scrim').onclick = closeMenu;
  addEventListener('hashchange', () => render(location.hash.slice(1) || 'journal'));
  addEventListener('online', paintNet);
  addEventListener('offline', paintNet);
  addEventListener('auth:lost', showLogin);
  paintNet();

  if (!store.get('token')) return showLogin();

  // Освежаем сеанс: токен мог истечь, настройки салона — измениться с другого устройства.
  const me = await apiGet('/api/auth/me');
  if (me.ok) { store.set('user', me.data.user); store.set('salon', me.data.salon); }
  else if (me.status === 401) { clearSession(); return showLogin(); }
  // Сервер недоступен (status 0) — показываем приложение с тем, что сохранено.
  boot();
}

start();
