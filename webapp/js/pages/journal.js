// @ts-check
/* Журнал: день (колонки мастеров) и неделя (семь дней, внутри дня — колонка на мастера).
   Клик по свободному месту — новая запись на это время; клик по записи — карточка со статусами
   и переносом. Все минуты приходят с сервера уже в зоне салона — здесь ничего не пересчитываем. */

import { t } from '../i18n.js';
import { apiGet, apiPost, apiPatch, apiPatchQueued, applyOutbox } from '../api.js';
import { esc, modal, toast, field, fmtMin, fmtDayLong, fmtTime, dayOf, fmtMoney, todayStr, addDays, confirmDialog } from '../ui.js';

const PX = 1;                 // пикселей на минуту: час = 60px
const FALLBACK_COLOR = '#64748b';
let day = todayStr();         // при возврате в журнал открываем тот же день
/** @type {'day'|'week'} */
let view = 'day';
let weekStaff = '';           // '' — все мастера

/** День недели даты «ГГГГ-ММ-ДД», как Date.getDay(). */
const weekdayOf = (d) => { const [y, m, dd] = d.split('-').map(Number); return new Date(Date.UTC(y, m - 1, dd)).getUTCDay(); };
/** Понедельник недели, в которую входит дата. */
const mondayOf = (d) => addDays(d, -((weekdayOf(d) + 6) % 7));

/** Какие дни уже подгружены в кэш для работы без сети (в пределах этой вкладки). */
const prefetched = new Set();
/** Тихо подгружаем соседние дни и справочники: без сети журнал будет листаться на неделю вперёд. */
function prefetchAround(d) {
  const want = [];
  for (let i = -1; i <= 7; i++) { const x = addDays(d, i); if (!prefetched.has(x)) { prefetched.add(x); want.push(`/api/appointments?date=${x}`); } }
  if (!prefetched.has('refs')) { prefetched.add('refs'); want.push('/api/staff', '/api/services', '/api/clients?q='); }
  // По одному, с паузой: это фон, он не должен мешать основному запросу.
  want.reduce((p, path) => p.then(() => apiGet(path)).then(() => new Promise((r) => setTimeout(r, 150))), Promise.resolve());
}

/** Записи, показанные последними: без сети карточка берёт данные отсюда. */
let lastAppts = [];

/** Подпись «данные на HH:MM», если ответ пришёл из кэша без сети. */
const cachedHint = (cachedAt) => cachedAt
  ? `<p class="offline-hint">${esc(t('offline.cached', { time: fmtTime(cachedAt) }))}</p>` : '';

export function pageJournal() {
  const el = document.createElement('div');
  el.innerHTML = `
    <div class="toolbar">
      <button class="ghost icon" id="prev" aria-label="←">‹</button>
      <input type="date" id="day" class="day-input" aria-label="${esc(t('appt.date'))}">
      <button class="ghost icon" id="next" aria-label="→">›</button>
      <button class="ghost" id="today">${esc(t('journal.today'))}</button>
      <div class="seg" id="seg">
        <button data-view="day">${esc(t('journal.day'))}</button>
        <button data-view="week">${esc(t('journal.week'))}</button>
      </div>
      <select id="wStaff" class="w-staff" hidden></select>
      <span class="grow"></span>
      <button class="primary" id="add">+ ${esc(t('journal.new'))}</button>
    </div>
    <h2 class="day-title" id="dayTitle"></h2>
    <div id="grid" class="journal-wrap"><p class="muted">${esc(t('common.loading'))}</p></div>`;

  const $ = (s) => /** @type {HTMLElement} */ (el.querySelector(s));
  const grid = $('#grid');
  const dayInput = /** @type {HTMLInputElement} */ ($('#day'));
  const wStaff = /** @type {HTMLSelectElement} */ ($('#wStaff'));

  function paintToolbar() {
    el.querySelectorAll('#seg button').forEach((b) =>
      b.classList.toggle('on', /** @type {HTMLElement} */ (b).dataset.view === view));
    wStaff.hidden = view !== 'week';
    dayInput.value = day;
  }

  const load = () => (view === 'day' ? loadDay() : loadWeek());

  // ───────── День

  async function loadDay() {
    paintToolbar();
    $('#dayTitle').textContent = fmtDayLong(day);
    const r = await apiGet(`/api/appointments?date=${day}`);
    if (!r.ok) { grid.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
    paintDay({ ...r.data, appointments: applyOutbox(r.data.appointments) }, r.cachedAt);
    if (!r.cachedAt) prefetchAround(day);
  }

  /** Границы сетки: от самого раннего начала смены до самого позднего конца, с запасом под записи. */
  function bounds(windows, appts) {
    let start = 9 * 60, end = 20 * 60;
    if (windows.length) {
      start = Math.min(...windows.map((w) => w.startMin));
      end = Math.max(...windows.map((w) => w.endMin));
    }
    for (const a of appts) { start = Math.min(start, a.startMin); end = Math.max(end, a.endMin); }
    start = Math.floor(start / 60) * 60;
    end = Math.min(1440, Math.ceil(end / 60) * 60);
    return { start, end, H: (end - start) * PX };
  }

  const hoursHtml = (start, end) => {
    let s = '';
    for (let m = start; m < end; m += 60) s += `<div class="j-hour" style="top:${(m - start) * PX}px">${fmtMin(m)}</div>`;
    return s;
  };

  const offHtml = (work, start, end, H) => work
    ? `<div class="j-off" style="top:0;height:${(work.startMin - start) * PX}px"></div>
       <div class="j-off" style="top:${(work.endMin - start) * PX}px;height:${(end - work.endMin) * PX}px"></div>`
    : `<div class="j-off" style="top:0;height:${H}px"></div>`;

  const apptHtml = (a, color, start, second) => `
    <div class="j-appt st-${esc(a.status)}${a.pending ? ' pending' : ''}" data-id="${esc(a.id)}" title="${esc(a.clientName)} · ${esc(a.serviceName)} · ${esc(a.staffName)}"
         style="top:${(a.startMin - start) * PX}px;height:${Math.max(20, (a.endMin - a.startMin) * PX - 2)}px;--c:${esc(color || FALLBACK_COLOR)}">
      <b>${fmtMin(a.startMin)} ${a.isBonus ? '🎁 ' : ''}${esc(a.clientName)}</b><span>${esc(second)}</span>
    </div>`;

  function emptyState() {
    grid.innerHTML = `<div class="card"><p>${esc(t('journal.noStaff'))}</p>
      <div class="row"><button class="ghost" data-go="staff">${esc(t('nav.staff'))}</button>
      <button class="ghost" data-go="services">${esc(t('nav.services'))}</button></div></div>`;
    grid.querySelectorAll('[data-go]').forEach((b) => { /** @type {HTMLElement} */ (b).onclick = () => window.go(/** @type {HTMLElement} */ (b).dataset.go); });
  }

  /** Клики по колонкам: запись — карточка, пустое место — новая запись на это время. */
  function bindColumns(start, step) {
    grid.querySelectorAll('.j-col').forEach((col) => {
      /** @type {HTMLElement} */ (col).onclick = (e) => {
        const target = /** @type {HTMLElement} */ (e.target);
        const appt = target.closest('.j-appt');
        if (appt) return openDetails(/** @type {HTMLElement} */ (appt).dataset.id, load);
        const ds = /** @type {HTMLElement} */ (col).dataset;
        const y = e.clientY - col.getBoundingClientRect().top;
        const min = start + Math.floor(y / PX / step) * step;
        openNew({ day: ds.day || day, staffId: ds.staff, startMin: min }, load);
      };
    });
  }

  function paintDay(data, cachedAt = null) {
    const staff = data.staff;
    lastAppts = data.appointments;
    if (!staff.length) return emptyState();
    const { start, end, H } = bounds(staff.map((s) => s.work).filter(Boolean), data.appointments);

    const head = `<div class="j-head"><div class="j-corner"></div>${staff.map((s) => `
      <div class="j-staff" style="--c:${esc(s.color || FALLBACK_COLOR)}">
        <span class="dot"></span><span class="nm">${esc(s.name)}</span>
        ${s.work ? `<small>${fmtMin(s.work.startMin)}–${fmtMin(s.work.endMin)}</small>` : `<small>${esc(t('journal.dayOff'))}</small>`}
      </div>`).join('')}</div>`;

    const cols = staff.map((s) => `<div class="j-col" data-staff="${esc(s.id)}" style="height:${H}px">
        ${offHtml(s.work, start, end, H)}
        ${data.appointments.filter((a) => a.staffId === s.id).map((a) => apptHtml(a, s.color, start, a.serviceName)).join('')}
      </div>`).join('');

    grid.innerHTML = `${cachedHint(cachedAt)}<p class="hint">${esc(t('journal.hint'))}</p>
      <div class="journal" style="--cols:${staff.length}">${head}
        <div class="j-body" style="height:${H}px;--h:${60 * PX}px"><div class="j-times">${hoursHtml(start, end)}</div>${cols}</div>
      </div>`;
    bindColumns(start, data.slotStepMin || 15);
  }

  // ───────── Неделя

  async function loadWeek() {
    paintToolbar();
    const start = mondayOf(day);
    const r = await apiGet(`/api/journal/week?start=${start}${weekStaff ? `&staffId=${weekStaff}` : ''}`);
    if (!r.ok) { grid.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
    $('#dayTitle').textContent = `${fmtDayLong(start)} — ${fmtDayLong(r.data.end)}`;
    // Список мастеров в фильтре; выбранного сохраняем.
    const opts = [`<option value="">${esc(t('journal.allStaff'))}</option>`]
      .concat(r.data.staff.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`));
    wStaff.innerHTML = opts.join('');
    wStaff.value = r.data.staff.some((s) => s.id === weekStaff) ? weekStaff : '';
    paintWeek({ ...r.data, appointments: applyOutbox(r.data.appointments) }, r.cachedAt);
  }

  function paintWeek(data, cachedAt = null) {
    const staff = weekStaff ? data.staff.filter((s) => s.id === weekStaff) : data.staff;
    lastAppts = data.appointments;
    if (!staff.length) return emptyState();
    const windows = data.days.flatMap((d) => staff.map((s) => d.work[s.id]).filter(Boolean));
    const { start, end, H } = bounds(windows, data.appointments);
    const today = todayStr();

    const head = `<div class="w-head"><div class="j-corner"></div>${data.days.map((d) => `
      <div class="w-day-h${d.date === today ? ' today' : ''}" data-day="${esc(d.date)}">
        ${esc(t('wd.' + weekdayOf(d.date)))} ${Number(d.date.slice(8))}</div>`).join('')}</div>`;

    const days = data.days.map((d) => `<div class="w-day">${staff.map((s) => `
      <div class="j-col w-sub" data-day="${esc(d.date)}" data-staff="${esc(s.id)}" style="height:${H}px">
        ${offHtml(d.work[s.id], start, end, H)}
        ${data.appointments.filter((a) => a.day === d.date && a.staffId === s.id)
          .map((a) => apptHtml(a, s.color, start, staff.length > 1 ? a.staffName : a.serviceName)).join('')}
      </div>`).join('')}</div>`).join('');

    grid.innerHTML = `${cachedHint(cachedAt)}<p class="hint">${esc(t('journal.hint'))}</p>
      <div class="journal week" style="--subs:${staff.length}">${head}
        <div class="w-body" style="height:${H}px;--h:${60 * PX}px"><div class="j-times">${hoursHtml(start, end)}</div>${days}</div>
      </div>`;
    bindColumns(start, data.slotStepMin || 15);
    // Клик по заголовку дня — открыть этот день.
    grid.querySelectorAll('.w-day-h').forEach((h) => {
      /** @type {HTMLElement} */ (h).onclick = () => { day = /** @type {HTMLElement} */ (h).dataset.day || day; view = 'day'; load(); };
    });
  }

  // ───────── Управление

  const step = () => (view === 'day' ? 1 : 7);
  $('#prev').onclick = () => { day = addDays(day, -step()); load(); };
  $('#next').onclick = () => { day = addDays(day, step()); load(); };
  $('#today').onclick = () => { day = todayStr(); load(); };
  dayInput.onchange = () => { if (dayInput.value) { day = dayInput.value; load(); } };
  el.querySelectorAll('#seg button').forEach((b) => {
    /** @type {HTMLElement} */ (b).onclick = () => { view = /** @type {any} */ (/** @type {HTMLElement} */ (b).dataset.view); load(); };
  });
  wStaff.onchange = () => { weekStaff = wStaff.value; load(); };
  $('#add').onclick = () => openNew({ day, staffId: weekStaff || undefined }, load);

  load();
  return el;
}

/**
 * Окно новой записи: услуга → мастер → дата → свободное время → клиент.
 * @param {{day:string, staffId?:string, startMin?:number, clientName?:string, clientPhone?:string}} preset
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
    ${field(t('appt.clientName'), `<input id="cn" maxlength="120" autocomplete="off" value="${esc(preset.clientName || '')}">`)}
    ${field(t('appt.clientPhone'), `<input id="cp" maxlength="32" inputmode="tel" placeholder="9xx xxx xxx" value="${esc(preset.clientPhone || '')}">`)}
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
      if (r.status === 409) { showErr(t('appt.busy')); loadSlots(); }
      else if (r.status === 0) showErr(t('offline.noBooking'));
      else showErr(r.error || '');
      return;
    }
    close();
    toast(r.data?.isBonus ? t('appt.createdBonus') : t('appt.created'), 'ok');
    if (dt.value !== day) day = dt.value;
    onSaved(day);
  }
}

/** Карточка записи: статусы, заметка, перенос. Без сети — из уже показанного журнала. */
async function openDetails(id, onChange) {
  const r = await apiGet(`/api/appointments/${id}`);
  const local = lastAppts.find((x) => x.id === id);
  if (!r.ok && !(r.status === 0 && local)) return toast(r.error || '', 'err');
  const a = r.ok ? r.data : local;

  const body = document.createElement('div');
  body.innerHTML = `
    <dl class="props">
      <dt>${esc(t('appt.client'))}</dt><dd><b>${esc(a.clientName)}</b>${a.clientPhone ? ` · <a href="tel:${esc(a.clientPhone)}">${esc(a.clientPhone)}</a>` : ''}</dd>
      <dt>${esc(t('appt.service'))}</dt><dd>${esc(a.serviceName)} · ${esc(fmtMoney(a.price))}${a.isBonus ? ` · 🎁 ${esc(t('appt.bonus'))}` : ''}</dd>
      <dt>${esc(t('appt.staff'))}</dt><dd>${esc(a.staffName)}</dd>
      ${a.roomName ? `<dt>${esc(t('appt.room'))}</dt><dd>🚪 ${esc(a.roomName)}</dd>` : ''}
      <dt>${esc(t('appt.time'))}</dt><dd>${esc(fmtDayLong(dayOf(a.startsAt)))}, ${fmtTime(a.startsAt)}–${fmtTime(a.endsAt)}</dd>
      <dt>${esc(t('appt.status'))}</dt><dd><span class="status st-${esc(a.status)}">${esc(t('status.' + a.status))}</span></dd>
    </dl>
    ${field(t('common.note'), `<input id="note" maxlength="500" value="${esc(a.note)}">`)}
    <div class="row" id="btns"></div>
    <p class="err" id="err" hidden></p>`;
  const btns = /** @type {HTMLElement} */ (body.querySelector('#btns'));
  const err = /** @type {HTMLElement} */ (body.querySelector('#err'));

  const m = modal({ title: t('appt.details'), body, actions: [{ label: t('common.close') }] });

  /** Статус и заметка без сети уходят в очередь; всё остальное (перенос) — только через сеть. */
  async function patch(p, okMsg) {
    const res = await apiPatchQueued(`/api/appointments/${a.id}`, p);
    if (!res.ok) { err.textContent = res.status === 409 ? t('appt.busy') : res.error || ''; err.hidden = false; return false; }
    toast(res.queued ? t('offline.queued') : okMsg, res.queued ? 'info' : 'ok');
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
