// @ts-check
/* Журнал дня: колонки мастеров, сетка времени, записи. Клик по свободному месту — новая
   запись на это время; клик по записи — карточка со статусами и переносом.
   Все минуты приходят с сервера уже в зоне салона — здесь ничего не пересчитываем. */

import { t } from '../i18n.js';
import { apiGet, apiPost, apiPatch } from '../api.js';
import { esc, modal, toast, field, fmtMin, fmtDayLong, fmtTime, dayOf, fmtMoney, todayStr, addDays, confirmDialog } from '../ui.js';

const PX = 1;                 // пикселей на минуту: час = 60px
const FALLBACK_COLOR = '#64748b';
let day = todayStr();         // при возврате в журнал открываем тот же день

export function pageJournal() {
  const el = document.createElement('div');
  el.innerHTML = `
    <div class="toolbar">
      <button class="ghost icon" id="prev" aria-label="←">‹</button>
      <input type="date" id="day" class="day-input" aria-label="${esc(t('appt.date'))}">
      <button class="ghost icon" id="next" aria-label="→">›</button>
      <button class="ghost" id="today">${esc(t('journal.today'))}</button>
      <span class="grow"></span>
      <button class="primary" id="add">+ ${esc(t('journal.new'))}</button>
    </div>
    <h2 class="day-title" id="dayTitle"></h2>
    <div id="grid" class="journal-wrap"><p class="muted">${esc(t('common.loading'))}</p></div>`;

  const $ = (s) => /** @type {HTMLElement} */ (el.querySelector(s));
  const grid = $('#grid');
  const dayInput = /** @type {HTMLInputElement} */ ($('#day'));
  /** @type {any} */
  let data = null;

  async function load() {
    dayInput.value = day;
    $('#dayTitle').textContent = fmtDayLong(day);
    const r = await apiGet(`/api/appointments?date=${day}`);
    if (!r.ok) { grid.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
    data = r.data;
    paint();
  }

  function paint() {
    const staff = data.staff;
    if (!staff.length) {
      grid.innerHTML = `<div class="card"><p>${esc(t('journal.noStaff'))}</p>
        <div class="row"><button class="ghost" onclick="go('staff')">${esc(t('nav.staff'))}</button>
        <button class="ghost" onclick="go('services')">${esc(t('nav.services'))}</button></div></div>`;
      return;
    }
    // Границы сетки: от самого раннего начала смены до самого позднего конца, с запасом под записи.
    let start = 9 * 60, end = 20 * 60;
    const works = staff.map((s) => s.work).filter(Boolean);
    if (works.length) {
      start = Math.min(...works.map((w) => w.startMin));
      end = Math.max(...works.map((w) => w.endMin));
    }
    for (const a of data.appointments) { start = Math.min(start, a.startMin); end = Math.max(end, a.endMin); }
    start = Math.floor(start / 60) * 60;
    end = Math.min(1440, Math.ceil(end / 60) * 60);
    const H = (end - start) * PX;

    const head = `<div class="j-head"><div class="j-corner"></div>${staff.map((s) => `
      <div class="j-staff" style="--c:${esc(s.color || FALLBACK_COLOR)}">
        <span class="dot"></span><span class="nm">${esc(s.name)}</span>
        ${s.work ? `<small>${fmtMin(s.work.startMin)}–${fmtMin(s.work.endMin)}</small>` : `<small>${esc(t('journal.dayOff'))}</small>`}
      </div>`).join('')}</div>`;

    let hours = '';
    for (let m = start; m < end; m += 60) hours += `<div class="j-hour" style="top:${(m - start) * PX}px">${fmtMin(m)}</div>`;

    const cols = staff.map((s) => {
      const off = s.work
        ? `<div class="j-off" style="top:0;height:${(s.work.startMin - start) * PX}px"></div>
           <div class="j-off" style="top:${(s.work.endMin - start) * PX}px;height:${(end - s.work.endMin) * PX}px"></div>`
        : `<div class="j-off" style="top:0;height:${H}px"></div>`;
      const appts = data.appointments.filter((a) => a.staffId === s.id).map((a) => `
        <div class="j-appt st-${a.status}" data-id="${esc(a.id)}" title="${esc(a.clientName)} · ${esc(a.serviceName)}"
             style="top:${(a.startMin - start) * PX}px;height:${Math.max(20, (a.endMin - a.startMin) * PX - 2)}px;--c:${esc(s.color || FALLBACK_COLOR)}">
          <b>${fmtMin(a.startMin)} ${esc(a.clientName)}</b><span>${esc(a.serviceName)}</span>
        </div>`).join('');
      return `<div class="j-col" data-staff="${esc(s.id)}" data-work="${s.work ? 1 : 0}" style="height:${H}px">${off}${appts}</div>`;
    }).join('');

    grid.innerHTML = `<p class="hint">${esc(t('journal.hint'))}</p>
      <div class="journal" style="--cols:${staff.length}">${head}
        <div class="j-body" style="height:${H}px;--h:${60 * PX}px"><div class="j-times">${hours}</div>${cols}</div>
      </div>`;

    grid.querySelectorAll('.j-col').forEach((col) => {
      /** @type {HTMLElement} */ (col).onclick = (e) => {
        const target = /** @type {HTMLElement} */ (e.target);
        const appt = target.closest('.j-appt');
        if (appt) return openDetails(/** @type {HTMLElement} */ (appt).dataset.id, load);
        const step = data.slotStepMin || 15;
        const y = e.clientY - col.getBoundingClientRect().top;
        const min = start + Math.floor(y / PX / step) * step;
        openNew({ day, staffId: /** @type {HTMLElement} */ (col).dataset.staff, startMin: min }, load);
      };
    });
  }

  $('#prev').onclick = () => { day = addDays(day, -1); load(); };
  $('#next').onclick = () => { day = addDays(day, 1); load(); };
  $('#today').onclick = () => { day = todayStr(); load(); };
  dayInput.onchange = () => { if (dayInput.value) { day = dayInput.value; load(); } };
  $('#add').onclick = () => openNew({ day }, load);

  load();
  return el;
}

/**
 * Окно новой записи: услуга → мастер → дата → свободное время → клиент.
 * @param {{day:string, staffId?:string, startMin?:number}} preset
 * @param {(newDay?:string) => void} onSaved
 */
export async function openNew(preset, onSaved) {
  const [svc, stf] = await Promise.all([apiGet('/api/services'), apiGet('/api/staff')]);
  if (!svc.ok || !stf.ok) return toast(svc.error || stf.error || '', 'err');
  if (!svc.data.length) return toast(t('appt.noServices'), 'err');

  const body = document.createElement('div');
  body.innerHTML = `
    ${field(t('appt.service'), `<select id="svc">${svc.data.map((s) =>
      `<option value="${esc(s.id)}">${esc(s.name)} · ${s.durationMin} ${esc(t('common.minutes'))} · ${esc(fmtMoney(s.price))}</option>`).join('')}</select>`)}
    ${field(t('appt.staff'), `<select id="stf"><option value="">${esc(t('appt.anyStaff'))}</option>${stf.data.map((s) =>
      `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select>`)}
    ${field(t('appt.date'), `<input type="date" id="dt" value="${esc(preset.day)}">`)}
    <div class="field"><span>${esc(t('appt.time'))}</span><div id="slots" class="slots"><p class="muted">${esc(t('common.loading'))}</p></div></div>
    ${field(t('appt.clientName'), '<input id="cn" maxlength="120" autocomplete="off">')}
    ${field(t('appt.clientPhone'), '<input id="cp" maxlength="32" inputmode="tel" placeholder="9xx xxx xxx">')}
    ${field(t('common.note'), '<input id="note" maxlength="500">')}
    <p class="err" id="err" hidden></p>`;

  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));
  const svcSel = $('#svc'), stfSel = $('#stf'), dt = $('#dt'), slotsEl = $('#slots'), err = $('#err');
  if (preset.staffId) stfSel.value = preset.staffId;
  const showErr = (m) => { err.textContent = m; err.hidden = false; };
  /** @type {{staffId:string, startsAt:string}|null} */
  let chosen = null;

  function select(btn) {
    slotsEl.querySelectorAll('.chip.on').forEach((b) => b.classList.remove('on'));
    btn.classList.add('on');
    chosen = { staffId: btn.dataset.staff, startsAt: btn.dataset.at };
  }

  async function loadSlots() {
    chosen = null;
    err.hidden = true;
    slotsEl.innerHTML = `<p class="muted">${esc(t('common.loading'))}</p>`;
    const q = `/api/slots?date=${dt.value}&serviceId=${svcSel.value}${stfSel.value ? `&staffId=${stfSel.value}` : ''}`;
    const r = await apiGet(q);
    if (!r.ok) { slotsEl.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
    const groups = r.data.filter((g) => g.slots.length);
    if (!groups.length) { slotsEl.innerHTML = `<p class="muted">${esc(t('appt.noSlots'))}</p>`; return; }
    slotsEl.innerHTML = groups.map((g) => `<div class="slot-group">
      ${stfSel.value ? '' : `<div class="muted">${esc(g.staffName)}</div>`}
      <div class="chips">${g.slots.map((s) =>
        `<button type="button" class="chip" data-staff="${esc(g.staffId)}" data-at="${esc(s.startsAt)}">${esc(s.time)}</button>`).join('')}</div>
    </div>`).join('');
    if (preset.startMin != null) {
      const want = fmtMin(preset.startMin);
      const btn = [...slotsEl.querySelectorAll('.chip')].find((b) =>
        b.textContent === want && (!preset.staffId || /** @type {HTMLElement} */ (b).dataset.staff === preset.staffId));
      if (btn) select(btn); else showErr(t('appt.slotTaken'));
      preset.startMin = undefined;   // предвыбор — только для первой загрузки
    }
  }
  slotsEl.onclick = (e) => { const b = /** @type {HTMLElement} */ (e.target).closest('.chip'); if (b) select(b); };
  svcSel.onchange = stfSel.onchange = dt.onchange = loadSlots;

  modal({
    title: t('appt.new'), body,
    actions: [
      { label: t('common.cancel') },
      { label: t('common.save'), cls: 'primary', onClick: save },
    ],
  });
  loadSlots();

  async function save({ close, button }) {
    err.hidden = true;
    if (!chosen) return showErr(t('appt.pickSlot'));
    const clientName = $('#cn').value.trim();
    if (!clientName) return showErr(`${t('appt.clientName')}: ${t('common.required')}`);
    button.disabled = true;
    const r = await apiPost('/api/appointments', {
      staffId: chosen.staffId, serviceId: svcSel.value, startsAt: chosen.startsAt,
      clientName, clientPhone: $('#cp').value.trim() || undefined, note: $('#note').value.trim() || undefined,
    });
    button.disabled = false;
    if (!r.ok) {
      if (r.status === 409) { showErr(t('appt.busy')); loadSlots(); } else showErr(r.error || '');
      return;
    }
    close();
    toast(t('appt.created'), 'ok');
    if (dt.value !== day) day = dt.value;
    onSaved(day);
  }
}

/** Карточка записи: статусы, заметка, перенос. */
async function openDetails(id, onChange) {
  const r = await apiGet(`/api/appointments/${id}`);
  if (!r.ok) return toast(r.error || '', 'err');
  const a = r.data;

  const body = document.createElement('div');
  body.innerHTML = `
    <dl class="props">
      <dt>${esc(t('appt.client'))}</dt><dd><b>${esc(a.clientName)}</b>${a.clientPhone ? ` · <a href="tel:${esc(a.clientPhone)}">${esc(a.clientPhone)}</a>` : ''}</dd>
      <dt>${esc(t('appt.service'))}</dt><dd>${esc(a.serviceName)} · ${esc(fmtMoney(a.price))}</dd>
      <dt>${esc(t('appt.staff'))}</dt><dd>${esc(a.staffName)}</dd>
      <dt>${esc(t('appt.time'))}</dt><dd>${esc(fmtDayLong(dayOf(a.startsAt)))}, ${fmtTime(a.startsAt)}–${fmtTime(a.endsAt)}</dd>
      <dt>${esc(t('appt.status'))}</dt><dd><span class="status st-${esc(a.status)}">${esc(t('status.' + a.status))}</span></dd>
    </dl>
    ${field(t('common.note'), `<input id="note" maxlength="500" value="${esc(a.note)}">`)}
    <div class="row" id="btns"></div>
    <p class="err" id="err" hidden></p>`;
  const btns = /** @type {HTMLElement} */ (body.querySelector('#btns'));
  const err = /** @type {HTMLElement} */ (body.querySelector('#err'));

  const m = modal({ title: t('appt.details'), body, actions: [{ label: t('common.close') }] });

  async function patch(p, okMsg) {
    const res = await apiPatch(`/api/appointments/${a.id}`, p);
    if (!res.ok) { err.textContent = res.status === 409 ? t('appt.busy') : res.error || ''; err.hidden = false; return false; }
    toast(okMsg, 'ok');
    m.close();
    onChange();
    return true;
  }
  const btn = (label, cls, fn) => { const b = document.createElement('button'); b.className = cls; b.textContent = label; b.onclick = fn; btns.appendChild(b); };

  if (a.status === 'booked') {
    btn(t('appt.markDone'), 'primary', () => patch({ status: 'done' }, t('common.saved')));
    btn(t('appt.markNoShow'), 'ghost', () => patch({ status: 'no_show' }, t('common.saved')));
    btn(t('appt.move'), 'ghost', () => { m.close(); openMove(a, onChange); });
    btn(t('appt.cancel'), 'ghost danger', async () => { if (await confirmDialog(t('appt.cancelConfirm'))) patch({ status: 'cancelled' }, t('common.saved')); });
  } else {
    btn(t('appt.restore'), 'primary', () => patch({ status: 'booked' }, t('common.saved')));
    if (a.status !== 'cancelled') btn(t('appt.cancel'), 'ghost danger', async () => { if (await confirmDialog(t('appt.cancelConfirm'))) patch({ status: 'cancelled' }, t('common.saved')); });
  }
  btn(t('appt.saveNote'), 'ghost', () => patch({ note: /** @type {HTMLInputElement} */ (body.querySelector('#note')).value.trim() }, t('common.saved')));
}

/** Перенос: та же услуга и мастер, другая дата или время. */
function openMove(a, onChange) {
  const body = document.createElement('div');
  body.innerHTML = `
    <p><b>${esc(a.clientName)}</b> · ${esc(a.serviceName)} · ${esc(a.staffName)}</p>
    ${field(t('appt.date'), `<input type="date" id="dt" value="${esc(dayOf(a.startsAt))}">`)}
    <div class="field"><span>${esc(t('appt.time'))}</span><div id="slots" class="slots"></div></div>
    <p class="err" id="err" hidden></p>`;
  const dt = /** @type {HTMLInputElement} */ (body.querySelector('#dt'));
  const slotsEl = /** @type {HTMLElement} */ (body.querySelector('#slots'));
  const err = /** @type {HTMLElement} */ (body.querySelector('#err'));
  let chosen = '';

  async function loadSlots() {
    chosen = '';
    slotsEl.innerHTML = `<p class="muted">${esc(t('common.loading'))}</p>`;
    const r = await apiGet(`/api/slots?date=${dt.value}&serviceId=${a.serviceId}&staffId=${a.staffId}`);
    if (!r.ok) { slotsEl.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
    const slots = r.data[0]?.slots || [];
    slotsEl.innerHTML = slots.length
      ? `<div class="chips">${slots.map((s) => `<button type="button" class="chip" data-at="${esc(s.startsAt)}">${esc(s.time)}</button>`).join('')}</div>`
      : `<p class="muted">${esc(t('appt.noSlots'))}</p>`;
  }
  slotsEl.onclick = (e) => {
    const b = /** @type {HTMLElement} */ (e.target).closest('.chip');
    if (!b) return;
    slotsEl.querySelectorAll('.chip.on').forEach((x) => x.classList.remove('on'));
    b.classList.add('on');
    chosen = /** @type {HTMLElement} */ (b).dataset.at || '';
  };
  dt.onchange = loadSlots;

  modal({
    title: t('appt.move'), body,
    actions: [
      { label: t('common.cancel') },
      { label: t('common.save'), cls: 'primary', onClick: async ({ close, button }) => {
        if (!chosen) { err.textContent = t('appt.pickSlot'); err.hidden = false; return; }
        button.disabled = true;
        const r = await apiPatch(`/api/appointments/${a.id}`, { startsAt: chosen });
        button.disabled = false;
        if (!r.ok) { err.textContent = r.status === 409 ? t('appt.busy') : r.error || ''; err.hidden = false; loadSlots(); return; }
        close();
        toast(t('appt.moved'), 'ok');
        if (dt.value !== day) day = dt.value;
        onChange();
      } },
    ],
  });
  loadSlots();
}
