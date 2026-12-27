// @ts-check
/* Настройки: салон, пользователи (владелец), адрес сервера, выход. */

import { t } from '../i18n.js';
import { store } from '../store.js';
import { apiGet, apiPost, apiPatch, apiBase, currentUser, currentSalon, clearSession } from '../api.js';
import { esc, modal, toast, field } from '../ui.js';
import { SLOT_STEPS, LANGS, ROLES, KINDS } from '../../contracts/index.js';

export function pageSettings() {
  const user = currentUser() || {};
  const salon = currentSalon() || {};
  const canEdit = ['owner', 'admin'].includes(user.role);
  const isOwner = user.role === 'owner';
  const dis = canEdit ? '' : 'disabled';

  const el = document.createElement('div');
  el.innerHTML = `
    <h2>${esc(t('settings.title'))}</h2>

    <div class="card">
      <h3>${esc(t('settings.salon'))}</h3>
      ${field(t('settings.salonName'), `<input id="sName" maxlength="120" value="${esc(salon.name || '')}" ${dis}>`)}
      <div class="row">
        ${field(t('common.phone'), `<input id="sPhone" maxlength="32" inputmode="tel" value="${esc(salon.phone || '')}" ${dis}>`)}
        ${field(t('settings.slotStep'), `<select id="sStep" ${dis}>${SLOT_STEPS.map((s) => `<option value="${s}" ${s === salon.slotStepMin ? 'selected' : ''}>${s}</option>`).join('')}</select>`)}
      </div>
      ${field(t('settings.address'), `<input id="sAddr" maxlength="200" value="${esc(salon.address || '')}" ${dis}>`)}
      <div class="row">
        ${field(t('settings.tz'), `<input id="sTz" maxlength="64" value="${esc(salon.tz || 'Asia/Dushanbe')}" ${dis}>`)}
        ${field(t('settings.lang'), `<select id="sLang" ${dis}>${LANGS.map((l) => `<option value="${l}" ${l === (salon.lang || 'ru') ? 'selected' : ''}>${esc(t('lang.' + l))}</option>`).join('')}</select>`)}
      </div>
      ${field(t('kind.label'), `<select id="sKind" ${dis}>${KINDS.map((k) => `<option value="${k}" ${k === (salon.kind || 'salon') ? 'selected' : ''}>${esc(t('kind.' + k))}</option>`).join('')}</select>`, t('kind.hint'))}
      ${field(t('settings.bonus'), `<input id="sBonus" type="number" min="0" max="20" step="1" value="${Number(salon.bonusEvery || 0)}" ${dis}>`, t('settings.bonusHint'))}
      ${canEdit ? `<div class="row"><button class="primary" id="saveSalon">${esc(t('common.save'))}</button><span class="err" id="salonErr" hidden></span></div>` : ''}
    </div>

    <div class="card" id="tgCard">
      <h3>${esc(t('settings.telegram'))}</h3>
      <p class="muted" id="tgStatus">${esc(t('common.loading'))}</p>
      <div id="tgBody" hidden>
        ${field(t('settings.botLink'), '<div class="row"><input id="botLink" readonly style="flex:1;min-width:200px"><button class="ghost" id="copyLink">' + esc(t('settings.copy')) + '</button></div>', t('settings.botHint'))}
        <div class="field" id="qrField" hidden><span>${esc(t('settings.qr'))}</span>
          <div class="row"><div class="qr" id="qrBox"></div><button class="ghost" id="qrDownload">${esc(t('settings.qrDownload'))}</button></div>
        </div>
        ${field(t('settings.slug'), `<input id="sSlug" maxlength="40" pattern="[a-z0-9-]+" ${dis}>`, t('settings.slugHint'))}
        <label class="check"><input type="checkbox" id="sReminders" ${dis}> ${esc(t('settings.reminders'))}</label>
        <p class="muted">${esc(t('settings.staffTg'))}</p>
        ${canEdit ? `<div class="row" style="margin-top:10px"><button class="primary" id="saveTg">${esc(t('common.save'))}</button><span class="err" id="tgErr" hidden></span></div>` : ''}
      </div>
    </div>

    ${canEdit ? `<div class="card">
      <h3>${esc(t('settings.users'))}</h3>
      <p class="muted">${esc(t('settings.usersHint'))}</p>
      <ul class="items" id="users"></ul>
      ${isOwner ? `<button class="ghost" id="addUser">+ ${esc(t('settings.newUser'))}</button>` : ''}
    </div>` : ''}

    <div class="card">
      <h3>${esc(t('settings.server'))}</h3>
      ${field(t('settings.server'), `<input id="apiBase" placeholder="${esc(apiBase())}" value="${esc(store.get('apiBase', ''))}">`, t('settings.serverHint'))}
      <div class="row"><button class="ghost" id="ping">${esc(t('settings.check'))}</button><span class="muted" id="pingOut"></span></div>
    </div>

    <div class="card">
      <h3>${esc(t('settings.plan'))}</h3>
      <p><b>${esc(salon.plan === 'pro' ? t('settings.planPro') : t('settings.planFree'))}</b>${salon.plan === 'pro' && salon.planUntil ? ` · ${esc(t('settings.planUntil', { date: new Date(salon.planUntil).toLocaleDateString('ru-RU') }))}` : ''}</p>
      <div id="billing"></div>
      <p class="muted" id="planHint">${esc(t('settings.planHint'))}</p>
    </div>

    ${isOwner ? `<div class="card">
      <h3>${esc(t('settings.backup'))}</h3>
      <p class="muted">${esc(t('settings.backupHint'))}</p>
      <div class="row"><button class="ghost" id="backup">${esc(t('settings.download'))}</button><span class="muted" id="backupOut"></span></div>
    </div>` : ''}

    <div class="card">
      <h3>${esc(t('settings.account'))}</h3>
      <p><b>${esc(user.name || '')}</b> · ${esc(t('role.' + user.role))} · ${esc(user.phone || '')}</p>
      <div class="row"><button class="ghost" id="changePass">${esc(t('pwd.change'))}</button><button class="ghost danger" id="logout">${esc(t('settings.logout'))}</button></div>
      <p class="muted">${esc(t('settings.version'))}: ${esc(String(/** @type {any} */ (self).APP_VERSION || ''))} · <a href="policy.html" target="_blank" rel="noopener">${esc(t('settings.policy'))}</a></p>
    </div>`;

  const $ = (s) => /** @type {HTMLInputElement} */ (el.querySelector(s));

  // Оплата тарифа: появляется, только если владелец сервиса подключил провайдера и назначил цену.
  async function loadBilling() {
    const r = await apiGet('/api/billing');
    if (!r.ok || !r.data.enabled) return;
    const b = r.data;
    $('#planHint').hidden = true;
    const money = (n) => `${Number(n).toLocaleString('ru-RU')} ${t('common.currency')}`;
    $('#billing').innerHTML = `
      ${isOwner ? `<p class="muted">${esc(t('settings.payTitle'))}</p>
        <div class="row">${b.months.map((m) => `<button class="ghost" data-months="${m}">${esc(t('settings.payMonths', { n: m, sum: money(b.price * m) }))}</button>`).join('')}</div>
        <p class="err" id="payErr" hidden></p>` : ''}
      ${b.orders.length ? `<h4>${esc(t('settings.orders'))}</h4><ul class="items">${b.orders.map((o) => `<li><span class="grow">${esc(new Date(o.createdAt).toLocaleDateString('ru-RU'))} · ${esc(t('settings.payMonths', { n: o.months, sum: money(o.amount) }))}</span><span class="status ml-${o.status === 'paid' ? 'done' : 'pending'}">${esc(t('settings.order.' + (o.status === 'paid' ? 'paid' : 'pending')))}</span></li>`).join('')}</ul>` : ''}`;
    el.querySelectorAll('#billing [data-months]').forEach((btn) => {
      /** @type {HTMLButtonElement} */ (btn).onclick = async () => {
        const err = $('#payErr');
        err.hidden = true;
        /** @type {HTMLButtonElement} */ (btn).disabled = true;
        const c = await apiPost('/api/billing/checkout', { months: Number(/** @type {HTMLElement} */ (btn).dataset.months) });
        if (!c.ok) { /** @type {HTMLButtonElement} */ (btn).disabled = false; err.textContent = c.error || ''; err.hidden = false; return; }
        if (!c.data.simulate) { toast(t('settings.payGo'), 'info'); location.href = c.data.url; return; }
        // Локальная симуляция (PAYMENT_PROVIDER=dev): оплата «проходит» сразу.
        const p = await apiPost(`/api/billing/dev/pay/${c.data.orderId}`, {});
        if (!p.ok) { err.textContent = p.error || ''; err.hidden = false; return; }
        store.set('salon', p.data);
        toast(t('settings.payDone'), 'ok');
        // @ts-ignore
        window.go('settings');
      };
    });
  }
  if (canEdit) loadBilling();

  if (isOwner) {
    $('#backup').onclick = async () => {
      const out = $('#backupOut');
      out.textContent = t('common.loading');
      const r = await apiGet('/api/salon/export');
      if (!r.ok) { out.textContent = r.error || ''; return; }
      const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `salon-${r.data.salon.slug || 'export'}-${r.data.exportedAt.slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
      out.textContent = `${r.data.appointments.length} · ${r.data.clients.length}`;
    };
  }


  // Ссылка записи и напоминания: свежие данные с сервера (имя бота знает только он).
  async function loadTelegram() {
    const r = await apiGet('/api/salon');
    if (!r.ok) { $('#tgStatus').textContent = r.error || ''; return; }
    const s = r.data;
    store.set('salon', s);
    $('#tgStatus').textContent = s.botConfigured ? '' : t('settings.botOff');
    $('#tgStatus').hidden = !!s.botConfigured;
    $('#tgBody').hidden = false;
    $('#botLink').value = s.botLink || '';
    $('#botLink').closest('.field').hidden = !s.botLink;
    $('#sSlug').value = s.slug || '';
    $('#sReminders').checked = !!s.reminders;
    $('#qrField').hidden = true;
    if (s.botLink) {
      const q = await apiGet('/api/salon/qr');
      if (q.ok) {
        $('#qrBox').innerHTML = q.data.svg;          // SVG с нашего же сервера
        $('#qrField').hidden = false;
        $('#qrDownload').onclick = () => {
          const blob = new Blob([q.data.svg], { type: 'image/svg+xml' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `qr-${s.slug || 'salon'}.svg`;
          a.click();
          URL.revokeObjectURL(a.href);
        };
      }
    }
  }
  loadTelegram();
  $('#copyLink').onclick = async () => {
    try { await navigator.clipboard.writeText($('#botLink').value); toast(t('settings.copied'), 'ok'); }
    catch { $('#botLink').select(); }
  };
  if (canEdit) {
    $('#saveTg').onclick = async () => {
      const err = $('#tgErr');
      err.hidden = true;
      const r = await apiPatch('/api/salon', { slug: $('#sSlug').value.trim(), reminders: $('#sReminders').checked });
      if (!r.ok) { err.textContent = r.error || ''; err.hidden = false; return; }
      toast(t('common.saved'), 'ok');
      loadTelegram();
    };
  }

  if (canEdit) {
    $('#saveSalon').onclick = async () => {
      const err = $('#salonErr');
      err.hidden = true;
      const r = await apiPatch('/api/salon', {
        name: $('#sName').value.trim(), phone: $('#sPhone').value.trim(), address: $('#sAddr').value.trim(),
        tz: $('#sTz').value.trim(), lang: $('#sLang').value, slotStepMin: Number($('#sStep').value),
        bonusEvery: Number($('#sBonus').value) || 0, kind: $('#sKind').value,
      });
      if (!r.ok) { err.textContent = r.error || ''; err.hidden = false; return; }
      store.set('salon', r.data);
      dispatchEvent(new Event('salon:changed'));
      toast(t('common.saved'), 'ok');
      // @ts-ignore
      window.go('settings');
    };
    loadUsers();
  }

  async function loadUsers() {
    const ul = $('#users');
    const [u, s] = await Promise.all([apiGet('/api/users'), apiGet('/api/staff?all=1')]);
    if (!u.ok) { ul.innerHTML = `<li class="err">${esc(u.error)}</li>`; return; }
    const staffName = (id) => s.ok ? (s.data.find((x) => x.id === id)?.name || '') : '';
    ul.innerHTML = '';
    for (const x of u.data) {
      const li = document.createElement('li');
      li.style.flexWrap = 'wrap';                      // на телефоне кнопки уходят под имя
      if (!x.active) li.classList.add('done');
      li.innerHTML = `
        <span class="grow" style="flex-basis:180px">
          <span class="title">${esc(x.name)} <small class="muted">· ${esc(t('role.' + x.role))}${x.staffId ? ` · ${esc(staffName(x.staffId))}` : ''}${x.active ? '' : ` · ${esc(t('settings.disabled'))}`}</small></span>
          <span class="muted">${esc(x.phone)}</span>
        </span>
        ${isOwner && x.id !== user.id ? `<label class="check"><input type="checkbox" ${x.active ? 'checked' : ''}> ${esc(t('common.active'))}</label>` : ''}
        ${isOwner && x.role !== 'owner' ? `<button class="ghost" data-pass>${esc(t('pwd.set'))}</button>` : ''}`;
      const pass = /** @type {HTMLButtonElement|null} */ (li.querySelector('[data-pass]'));
      if (pass) pass.onclick = () => openSetPassword(x);
      const cb = li.querySelector('input[type=checkbox]');
      if (cb) /** @type {HTMLInputElement} */ (cb).onchange = async () => {
        const r = await apiPatch(`/api/users/${x.id}`, { active: /** @type {HTMLInputElement} */ (cb).checked });
        if (!r.ok) toast(r.error || '', 'err');
        loadUsers();
      };
      ul.appendChild(li);
    }
    if (isOwner) $('#addUser').onclick = () => openNewUser(s.ok ? s.data : [], loadUsers);
  }

  $('#ping').onclick = async () => {
    const out = $('#pingOut');
    out.textContent = t('common.loading');
    const r = await apiGet('/api/health');
    out.textContent = r.ok ? `OK · ${r.data.db} · ${new Date(r.data.time).toLocaleTimeString('ru-RU')}` : (r.error || '');
  };
  $('#apiBase').onchange = () => store.set('apiBase', $('#apiBase').value.trim().replace(/\/$/, ''));

  $('#changePass').onclick = openChangePassword;
  $('#logout').onclick = async () => {
    await apiPost('/api/auth/logout', {});
    clearSession();
    dispatchEvent(new Event('auth:lost'));
  };

  return el;
}

/** Окно с полями паролей. send(значения) возвращает ответ сервера. */
function passwordModal({ title, hint, withOld, done, send }) {
  const body = document.createElement('div');
  body.innerHTML = `
    ${hint ? `<p class="muted">${esc(hint)}</p>` : ''}
    ${withOld ? field(t('pwd.old'), '<input id="old" type="password" maxlength="128" autocomplete="current-password">') : ''}
    ${field(t('pwd.new'), '<input id="new" type="password" minlength="6" maxlength="128" autocomplete="new-password">', t('pwd.min'))}
    <p class="err" id="err" hidden></p>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));
  modal({
    title, body,
    actions: [
      { label: t('common.cancel') },
      { label: t('common.save'), cls: 'primary', onClick: async ({ close, button }) => {
        button.disabled = true;
        const r = await send({ oldPassword: withOld ? $('#old').value : undefined, newPassword: $('#new').value });
        button.disabled = false;
        if (!r.ok) { $('#err').textContent = r.error || ''; $('#err').hidden = false; return; }
        close();
        toast(done, 'ok');
      } },
    ],
  });
}

const openChangePassword = () => passwordModal({
  title: t('pwd.change'), hint: '', withOld: true, done: t('pwd.changed'),
  send: (v) => apiPost('/api/auth/password', v),
});

const openSetPassword = (u) => passwordModal({
  title: t('pwd.setFor', { name: u.name }), hint: t('pwd.setHint'), withOld: false, done: t('pwd.setDone'),
  send: (v) => apiPost(`/api/users/${u.id}/password`, v),
});

function openNewUser(staff, onSaved) {
  const body = document.createElement('div');
  body.innerHTML = `
    ${field(t('common.name'), '<input id="name" maxlength="120">')}
    ${field(t('common.phone'), '<input id="phone" maxlength="32" inputmode="tel" placeholder="9xx xxx xxx">')}
    ${field(t('login.password'), '<input id="pass" type="password" minlength="6" maxlength="128" autocomplete="new-password">')}
    ${field(t('settings.role'), `<select id="role">${ROLES.filter((r) => r !== 'owner').map((r) => `<option value="${r}">${esc(t('role.' + r))}</option>`).join('')}</select>`)}
    ${field(t('settings.linkStaff'), `<select id="staff"><option value="">${esc(t('settings.noLink'))}</option>${staff.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select>`)}
    <p class="err" id="err" hidden></p>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));

  modal({
    title: t('settings.newUser'), body,
    actions: [
      { label: t('common.cancel') },
      { label: t('common.save'), cls: 'primary', onClick: async ({ close, button }) => {
        button.disabled = true;
        const r = await apiPost('/api/users', {
          name: $('#name').value.trim(), phone: $('#phone').value.trim(), password: $('#pass').value,
          role: $('#role').value, staffId: $('#staff').value || undefined,
        });
        button.disabled = false;
        if (!r.ok) { $('#err').textContent = r.error || ''; $('#err').hidden = false; return; }
        close();
        toast(t('common.saved'), 'ok');
        onSaved();
      } },
    ],
  });
}
