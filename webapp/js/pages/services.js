// @ts-check
/* Услуги: название, длительность, цена. Скрытые не предлагаются при записи. */

import { t } from '../i18n.js';
import { apiGet, apiPost, apiPatch } from '../api.js';
import { esc, modal, toast, field, fmtMoney } from '../ui.js';
import { validate } from '../../contracts/index.js';

export function pageServices() {
  const el = document.createElement('div');
  el.innerHTML = `
    <div class="toolbar">
      <h2>${esc(t('services.title'))}</h2>
      <span class="grow"></span>
      <label class="check"><input type="checkbox" id="showAll"> ${esc(t('services.showInactive'))}</label>
      <button class="primary" id="add">+ ${esc(t('services.new'))}</button>
    </div>
    <div class="card"><ul class="items" id="list"></ul><p class="muted" id="empty" hidden>${esc(t('common.empty'))}</p></div>`;

  const list = /** @type {HTMLElement} */ (el.querySelector('#list'));
  const showAll = /** @type {HTMLInputElement} */ (el.querySelector('#showAll'));

  async function load() {
    const r = await apiGet('/api/services?all=1');
    if (!r.ok) { list.innerHTML = `<li class="err">${esc(r.error)}</li>`; return; }
    const rows = r.data.filter((s) => showAll.checked || s.active);
    list.innerHTML = '';
    for (const s of rows) {
      const li = document.createElement('li');
      if (!s.active) li.classList.add('done');
      li.innerHTML = `
        <span class="grow">
          <span class="title">${esc(s.name)}</span>
          <span class="muted">${s.durationMin} ${esc(t('common.minutes'))} · ${esc(fmtMoney(s.price))}</span>
        </span>
        <button class="ghost" data-act="edit">${esc(t('common.edit'))}</button>`;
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

function openEdit(svc, onSaved) {
  const body = document.createElement('div');
  body.innerHTML = `
    ${field(t('common.name'), `<input id="name" maxlength="120" value="${esc(svc?.name || '')}">`)}
    <div class="row">
      ${field(t('services.duration'), `<input id="dur" type="number" min="5" max="600" step="5" value="${svc?.durationMin ?? 60}">`)}
      ${field(t('services.price'), `<input id="price" type="number" min="0" step="1" value="${svc?.price ?? 0}">`)}
    </div>
    ${field(t('services.recall'), `<input id="recall" type="number" min="0" max="36" step="1" value="${svc?.recallMonths ?? 0}">`, t('services.recallHint'))}
    ${svc ? `<label class="check"><input type="checkbox" id="active" ${svc.active ? 'checked' : ''}> ${esc(t('common.active'))}</label>
      <p class="muted">${esc(t('services.activeHint'))}</p>` : ''}
    <p class="err" id="err" hidden></p>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));

  modal({
    title: svc ? t('services.edit') : t('services.new'), body,
    actions: [
      { label: t('common.cancel') },
      { label: t('common.save'), cls: 'primary', onClick: async ({ close, button }) => {
        const payload = { name: $('#name').value.trim(), durationMin: Number($('#dur').value), price: Number($('#price').value),
          recallMonths: Number($('#recall').value) || 0 };
        if (svc) payload.active = $('#active').checked;
        const problems = validate('service', payload);   // тот же контракт, что и на сервере
        if (problems.length) { $('#err').textContent = problems.join('; '); $('#err').hidden = false; return; }
        button.disabled = true;
        const r = svc ? await apiPatch(`/api/services/${svc.id}`, payload) : await apiPost('/api/services', payload);
        button.disabled = false;
        if (!r.ok) { $('#err').textContent = r.error || ''; $('#err').hidden = false; return; }
        close();
        toast(t('common.saved'), 'ok');
        onSaved();
      } },
    ],
  });
}
