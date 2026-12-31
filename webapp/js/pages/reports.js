// @ts-check
/* Отчёты: загрузка мастеров, неявки, выручка, возвратность за период. Считает сервер. */

import { t } from '../i18n.js';
import { apiGet } from '../api.js';
import { esc, fmtMoney, todayStr, addDays } from '../ui.js';

const pct = (v) => (v === null || v === undefined ? '—' : `${v}%`);
const hours = (min) => `${Math.round((min / 60) * 10) / 10} ${t('rep.h')}`;

/** Понедельник недели и первый день месяца для пресетов. */
const mondayOf = (d) => { const [y, m, dd] = d.split('-').map(Number); const wd = new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); return addDays(d, -((wd + 6) % 7)); };
const monthStart = (d) => `${d.slice(0, 7)}-01`;
const prevMonthStart = (d) => { const [y, m] = d.split('-').map(Number); const p = new Date(Date.UTC(y, m - 2, 1)); return p.toISOString().slice(0, 10); };

export function pageReports() {
  const el = document.createElement('div');
  const today = todayStr();
  el.innerHTML = `
    <div class="toolbar">
      <h2>${esc(t('rep.title'))}</h2>
      <span class="grow"></span>
      <div class="seg" id="presets">
        <button data-p="week">${esc(t('rep.week'))}</button>
        <button data-p="month" class="on">${esc(t('rep.month'))}</button>
        <button data-p="prev">${esc(t('rep.prevMonth'))}</button>
      </div>
      <input type="date" id="from" class="day-input"> — <input type="date" id="to" class="day-input">
    </div>
    <div id="out"><p class="muted">${esc(t('common.loading'))}</p></div>`;

  const $ = (s) => /** @type {HTMLInputElement} */ (el.querySelector(s));
  const from = $('#from'), to = $('#to');
  from.value = monthStart(today); to.value = today;

  async function load() {
    const r = await apiGet(`/api/reports?from=${from.value}&to=${to.value}`);
    const out = $('#out');
    if (!r.ok) { out.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
    const d = r.data, T = d.totals;
    const tile = (label, value, sub = '') => `<div class="tile"><span class="muted">${esc(label)}</span><b>${value}</b>${sub ? `<small class="muted">${esc(sub)}</small>` : ''}</div>`;
    out.innerHTML = `
      <div class="card rep-hero">
        <span>${esc(t('rep.revenue'))}</span><b>${esc(fmtMoney(T.revenue))}</b><small class="muted">${esc(t('rep.doneN', { n: T.done }))}</small>
      </div>
      <div class="tiles rep-tiles">
        ${tile(t('rep.load'), pct(T.load), `${hours(T.busyMin)} / ${hours(T.availableMin)}`)}
        ${tile(t('rep.noShow'), pct(T.noShowRate), t('rep.noShowN', { n: T.noShow }))}
        ${tile(t('rep.return'), pct(T.returnRate), t('rep.clientsN', { all: T.clients, back: T.returning, fresh: T.newClients }))}
        ${tile(t('rep.appointments'), String(T.appointments), t('rep.sources', { app: T.bySource.app, bot: T.bySource.bot }))}
      </div>
      <div class="card rep-table">
        <table class="table">
          <thead><tr><th>${esc(t('appt.staff'))}</th><th>${esc(t('rep.load'))}</th><th>${esc(t('rep.done'))}</th><th>${esc(t('rep.noShow'))}</th><th>${esc(t('rep.cancelled'))}</th><th>${esc(t('rep.revenue'))}</th></tr></thead>
          <tbody>${d.staff.map((s) => `<tr${s.active ? '' : ' class="muted"'}>
            <td>${esc(s.name)}</td>
            <td><div class="bar"><i style="width:${Math.min(100, s.load || 0)}%"></i></div>${pct(s.load)} <small class="muted">${hours(s.busyMin)} / ${hours(s.availableMin)}</small></td>
            <td>${s.done}${s.booked ? ` <small class="muted">+${s.booked} ${esc(t('rep.bookedShort'))}</small>` : ''}</td>
            <td>${s.noShow} <small class="muted">${pct(s.noShowRate)}</small></td>
            <td>${s.cancelled}</td>
            <td>${esc(fmtMoney(s.revenue))}</td>
          </tr>`).join('')}</tbody>
        </table>
        ${d.staff.length ? '' : `<p class="muted">${esc(t('common.empty'))}</p>`}
      </div>
      <p class="hint">${esc(t('rep.hint'))}</p>`;
  }

  el.querySelectorAll('#presets button').forEach((b) => {
    /** @type {HTMLElement} */ (b).onclick = () => {
      el.querySelectorAll('#presets button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on');
      const p = /** @type {HTMLElement} */ (b).dataset.p;
      if (p === 'week') { from.value = mondayOf(today); to.value = today; }
      if (p === 'month') { from.value = monthStart(today); to.value = today; }
      if (p === 'prev') { from.value = prevMonthStart(today); to.value = addDays(monthStart(today), -1); }
      load();
    };
  });
  from.onchange = to.onchange = () => { el.querySelectorAll('#presets button').forEach((x) => x.classList.remove('on')); load(); };

  load();
  return el;
}
