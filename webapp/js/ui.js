// @ts-check
/* Мелкие помощники интерфейса: экранирование, модальное окно, всплывающие сообщения, форматы. */

import { t, getLang } from './i18n.js';
import { currentSalon } from './api.js';
import { fmtMin } from '../contracts/index.js';

export { fmtMin };

/** Экранирование для вставки в innerHTML. Всё, что пришло от пользователя или сервера, — только через esc(). */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** @param {string} msg @param {'info'|'ok'|'err'} [kind] */
export function toast(msg, kind = 'info') {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), kind === 'err' ? 6000 : 3500);
}

/**
 * Модальное окно. body — HTML-строка или узел; actions — кнопки внизу.
 * @param {{title:string, body:string|Node, actions?:{label:string, cls?:string, onClick?:(ctx:{close:()=>void, el:HTMLElement, button:HTMLButtonElement})=>void}[], wide?:boolean}} p
 */
export function modal({ title, body, actions = [], wide = false }) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `
    <div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true">
      <div class="modal-head"><h3></h3><button class="ghost icon" data-close aria-label="${t('common.close')}">✕</button></div>
      <div class="modal-body"></div>
      <div class="modal-foot"></div>
    </div>`;
  /** @type {HTMLElement} */ (back.querySelector('h3')).textContent = title;
  const el = /** @type {HTMLElement} */ (back.querySelector('.modal-body'));
  if (typeof body === 'string') el.innerHTML = body; else el.appendChild(body);

  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); };
  const foot = /** @type {HTMLElement} */ (back.querySelector('.modal-foot'));
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = a.cls || 'ghost';
    b.textContent = a.label;
    b.onclick = () => a.onClick ? a.onClick({ close, el, button: b }) : close();
    foot.appendChild(b);
  }
  /** @type {HTMLElement} */ (back.querySelector('[data-close]')).onclick = close;
  back.onclick = (e) => { if (e.target === back) close(); };
  document.addEventListener('keydown', onKey);
  document.body.appendChild(back);
  const first = el.querySelector('input, select, textarea');
  if (first instanceof HTMLElement) first.focus();
  return { close, el, foot };
}

/** Да/нет. @returns {Promise<boolean>} */
export function confirmDialog(text) {
  return new Promise((resolve) => {
    modal({
      title: text, body: '',
      actions: [
        { label: t('common.no'), onClick: ({ close }) => { close(); resolve(false); } },
        { label: t('common.yes'), cls: 'primary', onClick: ({ close }) => { close(); resolve(true); } },
      ],
    });
  });
}

/** Поле формы: подпись + элемент. */
export const field = (label, inputHtml, hint = '') =>
  `<label class="field"><span>${esc(label)}</span>${inputHtml}${hint ? `<small class="muted">${esc(hint)}</small>` : ''}</label>`;

const pad = (n) => String(n).padStart(2, '0');
/** Сегодняшняя дата устройства «ГГГГ-ММ-ДД». */
export const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const addDays = (day, n) => {
  const [y, m, d] = day.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return x.toISOString().slice(0, 10);
};

/* Названия дней и месяцев — свои: таджикской локали в браузерах нет, и Intl молча подставляет
   язык телефона (так в таджикском интерфейсе появлялось «Понедельник, 12 октября»). */
const DAY_NAMES = {
  ru: ['воскресенье', 'понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота'],
  tg: ['якшанбе', 'душанбе', 'сешанбе', 'чоршанбе', 'панҷшанбе', 'ҷумъа', 'шанбе'],
};
const MONTH_NAMES = {
  ru: ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'],
  tg: ['январ', 'феврал', 'март', 'апрел', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр'],
};

/** «понедельник, 12 октября» / «душанбе, 12 октябр» из «ГГГГ-ММ-ДД» — на языке интерфейса. */
export function fmtDayLong(day) {
  const [y, m, d] = day.split('-').map(Number);
  const l = getLang() === 'tg' ? 'tg' : 'ru';
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAY_NAMES[l][wd]}, ${d} ${MONTH_NAMES[l][m - 1]}`;
}

/** Время ISO UTC → «09:30» в зоне салона. */
export function fmtTime(iso) {
  const tz = currentSalon()?.tz || 'Asia/Dushanbe';
  return new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', timeZone: tz });
}

/** Дата ISO UTC → «ГГГГ-ММ-ДД» в зоне салона. */
export function dayOf(iso) {
  const tz = currentSalon()?.tz || 'Asia/Dushanbe';
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
  return p; // en-CA даёт ГГГГ-ММ-ДД
}

export const fmtMoney = (n) => `${Number(n || 0).toLocaleString('ru-RU')} ${t('common.currency')}`;

/** Минуты → значение для <input type="time">. */
export const minToInput = (m) => fmtMin(m);
