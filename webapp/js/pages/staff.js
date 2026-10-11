// @ts-check
/* Мастера: карточка, цвет в журнале, недельный график, выходные дни. */

import { t } from '../i18n.js';
import { apiGet, apiPost, apiPatch, apiPut, apiDelete } from '../api.js';
import { esc, modal, toast, field, fmtMin, confirmDialog } from '../ui.js';
import { WEEKDAYS, parseHM } from '../../contracts/index.js';

const PALETTE = ['#f472b6', '#a78bfa', '#60a5fa', '#34d399', '#fbbf24', '#fb7185', '#2dd4bf', '#f97316'];

export function pageStaff() {
  const el = document.createElement('div');
  el.innerHTML = `
    <div class="toolbar">
      <h2>${esc(t('staff.title'))}</h2>
      <span class="grow"></span>
      <label class="check"><input type="checkbox" id="showAll"> ${esc(t('staff.showInactive'))}</label>
      <button class="primary" id="add">+ ${esc(t('staff.new'))}</button>
    </div>
    <div class="card"><ul class="items" id="list"></ul><p class="muted" id="empty" hidden>${esc(t('common.empty'))}</p></div>`;

  const list = /** @type {HTMLElement} */ (el.querySelector('#list'));
  const showAll = /** @type {HTMLInputElement} */ (el.querySelector('#showAll'));

  async function load() {
    const r = await apiGet('/api/staff?all=1');
    if (!r.ok) { list.innerHTML = `<li class="err">${esc(r.error)}</li>`; return; }
    const rows = r.data.filter((s) => showAll.checked || s.active);
    list.innerHTML = '';
    for (const s of rows) {
      const li = document.createElement('li');
      if (!s.active) li.classList.add('done');
      li.innerHTML = `
        <span class="dot" style="--c:${esc(s.color || '#64748b')}"></span>
        <span class="grow">
          <span class="title">${esc(s.name)}${s.active ? '' : ` <small class="muted">· ${esc(t('common.inactive'))}</small>`}</span>
          <span class="muted">${esc(s.phone || '')}${s.phone ? ' · ' : ''}${esc(scheduleSummary(s.schedule))}</span>
        </span>
        <button class="ghost" data-act="schedule">${esc(t('staff.schedule'))}</button>
        <button class="ghost" data-act="edit">${esc(t('common.edit'))}</button>`;
      /** @type {HTMLElement} */ (li.querySelector('[data-act=schedule]')).onclick = () => openSchedule(s, load);
      /** @type {HTMLElement} */ (li.querySelector('[data-act=edit]')).onclick = () => openEdit(s, load);
      list.appendChild(li);
    }
    /** @type {HTMLElement} */ (el.querySelector('#empty')).hidden = rows.length > 0;
  }

  showAll.onchange = load;
  /** @type {HTMLElement} */ (el.querySelector('#add')).onclick = () => openEdit(null, load);
  load();
  return el;
}

/** «Пн–Сб 09:00–18:00, Вс 10:00–15:00» из недельного графика. */
export function scheduleSummary(schedule) {
  if (!schedule?.length) return t('staff.noSchedule');
  const by = {};
  for (const d of schedule) by[d.weekday] = `${fmtMin(d.startMin)}–${fmtMin(d.endMin)}`;
  const parts = [];
  let run = null;
  for (const wd of WEEKDAYS) {
    const v = by[wd];
    if (v && run && run.v === v) { run.to = wd; continue; }
    if (run) parts.push(run);
    run = v ? { from: wd, to: wd, v } : null;
  }
  if (run) parts.push(run);
  return parts.map((p) => `${t('wd.' + p.from)}${p.from !== p.to ? `–${t('wd.' + p.to)}` : ''} ${p.v}`).join(', ');
}

function openEdit(staff, onSaved) {
  const color = staff?.color || PALETTE[Math.floor(Math.random() * PALETTE.length)];
  const body = document.createElement('div');
  body.innerHTML = `
    ${field(t('common.name'), `<input id="name" maxlength="120" value="${esc(staff?.name || '')}">`)}
    ${field(t('common.phone'), `<input id="phone" maxlength="32" inputmode="tel" value="${esc(staff?.phone || '')}">`)}
    ${field(t('staff.color'), `<input id="color" type="color" value="${esc(color)}">`)}
    ${staff ? `<label class="check"><input type="checkbox" id="active" ${staff.active ? 'checked' : ''}> ${esc(t('common.active'))}</label>
      <p class="muted">${esc(t('staff.activeHint'))}</p>` : ''}
    <p class="err" id="err" hidden></p>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));

  modal({
    title: staff ? t('staff.edit') : t('staff.new'), body,
    actions: [
      { label: t('common.cancel') },
      { label: t('common.save'), cls: 'primary', onClick: async ({ close, button }) => {
        const payload = { name: $('#name').value.trim(), phone: $('#phone').value.trim(), color: $('#color').value };
        if (staff) payload.active = $('#active').checked;
        button.disabled = true;
        const r = staff ? await apiPatch(`/api/staff/${staff.id}`, payload) : await apiPost('/api/staff', payload);
        button.disabled = false;
        if (!r.ok) { $('#err').textContent = r.error || ''; $('#err').hidden = false; return; }
        close();
        toast(t('common.saved'), 'ok');
        onSaved();
      } },
    ],
  });
}

function openSchedule(staff, onSaved) {
  const by = {};
  for (const d of staff.schedule || []) by[d.weekday] = d;
  // У нового мастера график пуст — предлагаем привычный: пн–сб 09:00–18:00, останется только поправить.
  if (!staff.schedule?.length) for (const wd of [1, 2, 3, 4, 5, 6]) by[wd] = { weekday: wd, startMin: 540, endMin: 1080 };
  const body = document.createElement('div');
  body.innerHTML = `
    <div class="sched">${WEEKDAYS.map((wd) => {
      const d = by[wd];
      return `<div class="sched-row">
        <label class="check"><input type="checkbox" data-wd="${wd}" ${d ? 'checked' : ''}> ${esc(t('wd.' + wd))}</label>
        <input type="time" data-from="${wd}" value="${d ? fmtMin(d.startMin) : '09:00'}" ${d ? '' : 'disabled'}>
        <span>–</span>
        <input type="time" data-to="${wd}" value="${d ? fmtMin(d.endMin) : '18:00'}" ${d ? '' : 'disabled'}>
      </div>`;
    }).join('')}</div>
    <p class="err" id="err" hidden></p>
    <h4>${esc(t('staff.daysOff'))}</h4>
    <ul class="items" id="offs"></ul>
    <div class="row">
      <input type="date" id="offDay" style="width:auto">
      <input id="offReason" placeholder="${esc(t('staff.reason'))}" maxlength="120" style="flex:1;min-width:140px">
      <button class="ghost" id="offAdd">${esc(t('staff.addDayOff'))}</button>
    </div>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));
  const err = $('#err');

  body.querySelectorAll('input[type=checkbox][data-wd]').forEach((cb) => {
    /** @type {HTMLInputElement} */ (cb).onchange = () => {
      const wd = /** @type {HTMLElement} */ (cb).dataset.wd;
      $(`[data-from="${wd}"]`).disabled = $(`[data-to="${wd}"]`).disabled = !(/** @type {HTMLInputElement} */ (cb).checked);
    };
  });

  async function loadOffs() {
    const r = await apiGet(`/api/staff/${staff.id}/days-off`);
    const ul = $('#offs');
    if (!r.ok) { ul.innerHTML = `<li class="err">${esc(r.error)}</li>`; return; }
    ul.innerHTML = r.data.length ? '' : `<li class="muted">${esc(t('staff.noDaysOff'))}</li>`;
    for (const d of r.data) {
      const li = document.createElement('li');
      li.innerHTML = `<span class="grow">${esc(d.day)} ${d.reason ? `<span class="muted">· ${esc(d.reason)}</span>` : ''}</span><button class="ghost icon" title="${esc(t('common.delete'))}">✕</button>`;
      /** @type {HTMLElement} */ (li.querySelector('button')).onclick = async () => {
        const x = await apiDelete(`/api/staff/${staff.id}/days-off/${d.day}`);
        if (!x.ok) return toast(x.error || '', 'err');
        loadOffs();
      };
      ul.appendChild(li);
    }
  }
  $('#offAdd').onclick = async () => {
    if (!$('#offDay').value) return;
    const r = await apiPost(`/api/staff/${staff.id}/days-off`, { day: $('#offDay').value, reason: $('#offReason').value.trim() });
    if (!r.ok) return toast(r.error || '', 'err');
    $('#offReason').value = '';
    loadOffs();
  };
  loadOffs();

  modal({
    title: t('staff.scheduleOf', { name: staff.name }), body, wide: true,
    actions: [
      { label: t('common.cancel') },
      { label: t('common.save'), cls: 'primary', onClick: async ({ close, button }) => {
        const days = [];
        for (const wd of WEEKDAYS) {
          if (!$(`[data-wd="${wd}"]`).checked) continue;
          const a = parseHM($(`[data-from="${wd}"]`).value), b = parseHM($(`[data-to="${wd}"]`).value);
          if (a === null || b === null || a >= b) { err.textContent = `${t('wd.' + wd)}: ${t('appt.time')}?`; err.hidden = false; return; }
          days.push({ weekday: wd, startMin: a, endMin: b });
        }
        button.disabled = true;
        const r = await apiPut(`/api/staff/${staff.id}/schedule`, { days });
        button.disabled = false;
        if (!r.ok) { err.textContent = r.error || ''; err.hidden = false; return; }
        close();
        toast(t('common.saved'), 'ok');
        onSaved();
      } },
    ],
  });
}

// confirmDialog пригодится при удалении карточек (S3) — пока мастера только отключаются.
void confirmDialog;
