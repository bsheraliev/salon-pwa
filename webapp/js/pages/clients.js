// @ts-check
/* Клиенты: поиск по имени и телефону, карточка с историей визитов, запись из карточки.
   Клиент появляется сам после первой записи; вручную заводить можно, но не обязательно. */

import { t } from '../i18n.js';
import { apiGet, apiPost, apiPatch, apiDelete } from '../api.js';
import { esc, modal, toast, field, fmtTime, fmtDayLong, dayOf, fmtMoney, todayStr, confirmDialog } from '../ui.js';
import { openNew } from './journal.js';
import { validate } from '../../contracts/index.js';

export function pageClients() {
  const el = document.createElement('div');
  el.innerHTML = `
    <div class="toolbar">
      <h2>${esc(t('clients.title'))}</h2>
      <span class="grow"></span>
      <button class="primary" id="add">+ ${esc(t('clients.new'))}</button>
    </div>
    <input id="q" class="search" placeholder="${esc(t('clients.search'))}" autocomplete="off" inputmode="search">
    <p class="offline-hint" id="cached" hidden></p>
    <div class="card"><ul class="items clickable" id="list"></ul><p class="muted" id="empty" hidden></p></div>`;

  const list = /** @type {HTMLElement} */ (el.querySelector('#list'));
  const empty = /** @type {HTMLElement} */ (el.querySelector('#empty'));
  const cached = /** @type {HTMLElement} */ (el.querySelector('#cached'));
  const q = /** @type {HTMLInputElement} */ (el.querySelector('#q'));

  async function load() {
    const r = await apiGet(`/api/clients?q=${encodeURIComponent(q.value.trim())}`);
    if (!r.ok) { list.innerHTML = `<li class="err">${esc(r.error)}</li>`; return; }
    cached.hidden = !r.cachedAt;
    if (r.cachedAt) cached.textContent = t('offline.cached', { time: fmtTime(r.cachedAt) });
    list.innerHTML = '';
    for (const c of r.data) {
      const li = document.createElement('li');
      li.innerHTML = `
        <span class="grow">
          <span class="title">${esc(c.name)}</span>
          <span class="muted">${esc(c.phone || '')}${c.phone ? ' · ' : ''}${esc(t('clients.visits'))}: ${c.visits}${c.lastVisit ? ` · ${esc(t('clients.lastVisit'))}: ${esc(fmtDayLong(dayOf(c.lastVisit)))}` : ''}${c.toBonus === 0 ? ` · 🎁 ${esc(t('clients.bonusNext'))}` : ''}</span>
        </span>
        <span class="chev">›</span>`;
      li.onclick = () => openCard(c.id, load);
      list.appendChild(li);
    }
    empty.hidden = r.data.length > 0;
    empty.textContent = q.value.trim() ? t('clients.notFound') : t('clients.empty');
  }

  let timer = 0;
  q.oninput = () => { clearTimeout(timer); timer = window.setTimeout(load, 250); };
  /** @type {HTMLElement} */ (el.querySelector('#add')).onclick = () => openNewClient(load);
  load();
  return el;
}

/** Карточка клиента: данные, заметка, история визитов, кнопка «Записать». */
async function openCard(id, onChange) {
  const r = await apiGet(`/api/clients/${id}`);
  if (!r.ok) return toast(r.error || '', 'err');
  const c = r.data;
  const visits = [...c.visits].sort((a, b) => (a.startsAt < b.startsAt ? 1 : -1));

  const body = document.createElement('div');
  body.innerHTML = `
    ${field(t('common.name'), `<input id="name" maxlength="120" value="${esc(c.name)}">`)}
    ${field(t('common.phone'), `<input id="phone" maxlength="32" inputmode="tel" value="${esc(c.phone)}">`)}
    ${field(t('common.note'), `<input id="note" maxlength="500" value="${esc(c.note)}">`)}
    <div class="row">
      ${field(t('clients.birthday'), `<input id="bd" type="date" value="${esc(/^\d{4}-\d{2}-\d{2}$/.test(c.birthday) ? c.birthday : '')}">`)}
      <label class="check" style="margin-top:18px"><input type="checkbox" id="mk" ${c.marketingOk ? 'checked' : ''}> ${esc(t('clients.marketing'))}</label>
    </div>
    <p class="muted">${esc(c.tgChatId ? t('clients.tg') : t('clients.noTg'))}</p>
    ${c.consentAt
      ? `<p class="muted">${esc(t('clients.consentAt', { date: new Date(c.consentAt).toLocaleDateString('ru-RU'), src: t('clients.consentSrc.' + (c.consentSrc || 'salon')) }))}</p>`
      : `<label class="check"><input type="checkbox" id="consent"> ${esc(t('clients.consentAsk'))}</label>`}
    ${c.toBonus === null || c.toBonus === undefined ? '' : `<p class="muted">🎁 ${esc(c.bonusNext ? t('clients.bonusNext') : c.toBonus === 0 ? t('clients.bonusPending') : t('clients.bonusLeft', { n: c.toBonus }))}</p>`}
    <p class="err" id="err" hidden></p>
    <h4>${esc(t('clients.history'))} (${visits.length})</h4>
    <ul class="items visits">${visits.length ? visits.map((v) => `
      <li>
        <span class="grow">
          <span class="title">${esc(fmtDayLong(dayOf(v.startsAt)))}, ${fmtTime(v.startsAt)} · ${esc(v.serviceName)}</span>
          <span class="muted">${esc(v.staffName)} · ${esc(fmtMoney(v.price))}</span>
        </span>
        <span class="status st-${esc(v.status)}">${esc(t('status.' + v.status))}</span>
      </li>`).join('') : `<li class="muted">${esc(t('clients.noVisits'))}</li>`}
    </ul>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));

  modal({
    title: t('clients.edit'), body, wide: true,
    actions: [
      { label: t('clients.erase'), cls: 'ghost danger', onClick: async ({ close }) => {
        if (!(await confirmDialog(t('clients.eraseConfirm')))) return;
        const res = await apiDelete(`/api/clients/${c.id}`);
        if (!res.ok) return toast(res.error || '', 'err');
        close();
        toast(t('clients.erased'), 'ok');
        onChange();
      } },
      { label: t('clients.book'), onClick: ({ close }) => {
        close();
        openNew({ day: todayStr(), clientName: $('#name').value.trim(), clientPhone: $('#phone').value.trim() },
          // @ts-ignore — go() объявлен в app.js глобально
          () => window.go('journal'));
      } },
      { label: t('common.save'), cls: 'primary', onClick: async ({ close, button }) => {
        const payload = { name: $('#name').value.trim(), phone: $('#phone').value.trim(), note: $('#note').value.trim(),
          birthday: $('#bd').value, marketingOk: $('#mk').checked };
        if ($('#consent')?.checked) payload.consent = true;
        const problems = validate('client', payload);
        if (problems.length) { $('#err').textContent = problems.join('; '); $('#err').hidden = false; return; }
        button.disabled = true;
        const res = await apiPatch(`/api/clients/${c.id}`, payload);
        button.disabled = false;
        if (!res.ok) { $('#err').textContent = res.error || ''; $('#err').hidden = false; return; }
        close();
        toast(t('common.saved'), 'ok');
        onChange();
      } },
    ],
  });
}

function openNewClient(onSaved) {
  const body = document.createElement('div');
  body.innerHTML = `
    ${field(t('common.name'), '<input id="name" maxlength="120">')}
    ${field(t('common.phone'), '<input id="phone" maxlength="32" inputmode="tel" placeholder="9xx xxx xxx">')}
    ${field(t('common.note'), '<input id="note" maxlength="500">')}
    <p class="err" id="err" hidden></p>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));

  modal({
    title: t('clients.new'), body,
    actions: [
      { label: t('common.cancel') },
      { label: t('common.save'), cls: 'primary', onClick: async ({ close, button }) => {
        const payload = { name: $('#name').value.trim(), phone: $('#phone').value.trim(), note: $('#note').value.trim() };
        const problems = validate('client', payload);
        if (problems.length) { $('#err').textContent = problems.join('; '); $('#err').hidden = false; return; }
        button.disabled = true;
        const r = await apiPost('/api/clients', payload);
        button.disabled = false;
        if (!r.ok) { $('#err').textContent = r.error || ''; $('#err').hidden = false; return; }
        close();
        toast(t('common.saved'), 'ok');
        onSaved();
      } },
    ],
  });
}
