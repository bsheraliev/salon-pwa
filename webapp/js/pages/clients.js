// @ts-check
/* Клиенты: поиск по имени и телефону, карточка с историей визитов, запись из карточки.
   Клиент появляется сам после первой записи; вручную заводить можно, но не обязательно. */

import { t } from '../i18n.js';
import { apiGet, apiPost, apiPatch, apiDelete, currentUser } from '../api.js';
import { esc, modal, toast, field, fmtTime, fmtDayLong, dayOf, fmtMoney, todayStr, confirmDialog } from '../ui.js';
import { openNew } from './journal.js';
import { validate, FILE_KINDS, FILE_MIMES } from '../../contracts/index.js';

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
    </ul>
    <div class="toolbar"><h4>${esc(t('files.title'))}</h4><span class="grow"></span>
      <button class="ghost" id="addFile" type="button">${esc(t('files.add'))}</button></div>
    <div class="thumbs" id="files"><span class="muted">${esc(t('common.loading'))}</span></div>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));
  const filesBox = /** @type {HTMLElement} */ (body.querySelector('#files'));
  loadFiles(c.id, filesBox);
  /** @type {HTMLElement} */ (body.querySelector('#addFile')).onclick = () => openAddFile(c, () => loadFiles(c.id, filesBox));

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

// ───────── Снимки и фото (#30)

/** Миниатюры файлов клиента. Сами картинки приходят по одной (JSON с base64): <img> не умеет Bearer. */
async function loadFiles(clientId, box) {
  const r = await apiGet(`/api/clients/${clientId}/files`);
  if (!r.ok) { box.innerHTML = `<span class="err">${esc(r.error || '')}</span>`; return; }
  if (!r.data.length) { box.innerHTML = `<span class="muted">${esc(t('files.empty'))}</span>`; return; }
  box.innerHTML = '';
  for (const f of r.data) {
    const fig = document.createElement('figure');
    fig.className = 'thumb';
    fig.innerHTML = `<div class="ph"></div><figcaption><b>${esc(t('files.kind.' + f.kind))}</b> · ${esc(new Date(f.createdAt).toLocaleDateString('ru-RU'))}${f.note ? `<br>${esc(f.note)}` : ''}</figcaption>`;
    box.appendChild(fig);
    apiGet(`/api/files/${f.id}`).then((x) => {
      if (!x.ok) return;
      const img = document.createElement('img');
      img.src = `data:${x.data.mime};base64,${x.data.data}`;
      img.alt = t('files.kind.' + f.kind);
      img.loading = 'lazy';
      /** @type {HTMLElement} */ (fig.querySelector('.ph')).replaceWith(img);
      fig.onclick = () => openFile(x.data, img.src, () => loadFiles(clientId, box));
    });
  }
}

/** Просмотр снимка во весь экран; владелец и администратор могут удалить. */
function openFile(f, src, onChange) {
  const body = document.createElement('div');
  body.innerHTML = `<img class="full" src="${src}" alt="${esc(t('files.kind.' + f.kind))}"><p class="muted">${esc(t('files.kind.' + f.kind))} · ${esc(new Date(f.createdAt).toLocaleString('ru-RU'))}${f.note ? ` · ${esc(f.note)}` : ''}</p>`;
  const canDelete = ['owner', 'admin'].includes(currentUser()?.role);
  modal({
    title: t('files.title'), body, wide: true,
    actions: [
      ...(canDelete ? [{ label: t('common.delete'), cls: 'ghost danger', onClick: async ({ close }) => {
        if (!(await confirmDialog(t('files.deleteConfirm')))) return;
        const r = await apiDelete(`/api/files/${f.id}`);
        if (!r.ok) return toast(r.error || '', 'err');
        close();
        toast(t('files.deleted'), 'ok');
        onChange();
      } }] : []),
      { label: t('common.close') },
    ],
  });
}

/**
 * Уменьшает картинку до 1600 px по длинной стороне и сжимает в JPEG: снимок с телефона весит 3–8 МБ,
 * после — 200–500 КБ. PNG оставляем как есть, если он и так маленький (рентген часто в PNG).
 * @returns {Promise<{mime:string, data:string}>}
 */
async function shrink(file) {
  if (!FILE_MIMES.includes(file.type)) throw new Error(t('files.bad'));
  if (file.type === 'image/png' && file.size < 1_500_000) return { mime: file.type, data: await toBase64(file) };
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * k);
  canvas.height = Math.round(bmp.height * k);
  /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')).drawImage(bmp, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  return { mime: 'image/jpeg', data: await toBase64(/** @type {Blob} */ (blob)) };
}

const toBase64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1] || '');
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

function openAddFile(client, onSaved) {
  const body = document.createElement('div');
  body.innerHTML = `
    ${field(t('files.pick'), '<input id="file" type="file" accept="image/jpeg,image/png,image/webp">')}
    ${field(t('files.kind'), `<select id="kind">${FILE_KINDS.map((k) => `<option value="${k}">${esc(t('files.kind.' + k))}</option>`).join('')}</select>`)}
    ${field(t('files.note'), '<input id="note" maxlength="200">')}
    ${client.consentAt ? '' : `<label class="check"><input type="checkbox" id="agree"> ${esc(t('files.consent'))}</label>`}
    <p class="err" id="err" hidden></p>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));
  const err = (m) => { $('#err').textContent = m; $('#err').hidden = false; };
  modal({
    title: t('files.title'), body,
    actions: [
      { label: t('common.cancel') },
      { label: t('common.save'), cls: 'primary', onClick: async ({ close, button }) => {
        const file = $('#file').files?.[0];
        if (!file) return err(t('files.pick'));
        if (!client.consentAt && !$('#agree').checked) return err(t('files.needConsent'));
        button.disabled = true;
        button.textContent = t('files.uploading');
        try {
          const img = await shrink(file);
          const r = await apiPost(`/api/clients/${client.id}/files`, { kind: $('#kind').value, note: $('#note').value.trim(), consent: client.consentAt ? undefined : true, ...img });
          if (!r.ok) throw new Error(r.error || '');
          client.consentAt ||= new Date().toISOString();
          close();
          toast(t('files.added'), 'ok');
          onSaved();
        } catch (e) {
          err(String(/** @type {any} */ (e)?.message || e));
          button.disabled = false;
          button.textContent = t('common.save');
        }
      } },
    ],
  });
}
