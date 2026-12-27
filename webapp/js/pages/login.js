// @ts-check
/* Экран входа и регистрации нового салона. Пароль нигде не сохраняется — только токен. */

import { t } from '../i18n.js';
import { apiGet, apiPost, clearSession, saveSession } from '../api.js';
import { esc, field } from '../ui.js';
import { validate, KINDS } from '../../contracts/index.js';

/** @param {{onDone: () => void}} p */
export function pageLogin({ onDone }) {
  const el = document.createElement('div');
  el.className = 'auth-wrap';
  el.innerHTML = `
    <div class="card auth-card">
      <h2>${esc(t('app.name'))}</h2>
      <div class="tabs">
        <button class="tab active" data-tab="login">${esc(t('login.title'))}</button>
        <button class="tab" data-tab="register">${esc(t('login.register'))}</button>
      </div>

      <form id="fLogin" autocomplete="on">
        ${field(t('login.phone'), '<input id="lPhone" inputmode="tel" autocomplete="username" placeholder="9xx xxx xxx" required>', t('login.hint'))}
        ${field(t('login.password'), '<input id="lPass" type="password" autocomplete="current-password" required>')}
        <button class="primary wide" type="submit">${esc(t('login.submit'))}</button>
        <button class="ghost wide" type="button" id="forgot" style="margin-top:8px">${esc(t('pwd.forgot'))}</button>
        <div id="forgotBox" hidden>
          <p class="muted">${esc(t('pwd.forgotStaff'))}</p>
          <p class="muted">${esc(t('pwd.forgotBot'))} <a id="forgotBot" target="_blank" rel="noopener" hidden>${esc(t('pwd.openBot'))}</a></p>
        </div>
      </form>

      <form id="fReg" hidden autocomplete="on">
        ${field(t('login.salonName'), '<input id="rSalon" maxlength="120" required>')}
        ${field(t('kind.label'), `<select id="rKind">${KINDS.map((k) => `<option value="${k}">${esc(t('kind.' + k))}</option>`).join('')}</select>`)}
        ${field(t('login.yourName'), '<input id="rName" maxlength="120" autocomplete="name" required>')}
        ${field(t('login.phone'), '<input id="rPhone" inputmode="tel" autocomplete="username" placeholder="9xx xxx xxx" required>', t('login.hint'))}
        ${field(t('login.password'), '<input id="rPass" type="password" autocomplete="new-password" minlength="6" required>')}
        <p class="muted">${esc(t('login.regHint'))} ${esc(t('login.regPolicy'))} <a href="policy.html" target="_blank" rel="noopener">${esc(t('settings.policy'))}</a>.</p>
        <button class="primary wide" type="submit">${esc(t('login.create'))}</button>
      </form>

      <p class="err" id="err" hidden></p>
      <p class="muted" style="text-align:center;margin-top:12px"><a href="guide.html">${esc(t('nav.guide'))}</a> · <a href="policy.html" target="_blank" rel="noopener">${esc(t('settings.policy'))}</a></p>
    </div>`;

  const $ = (s) => /** @type {HTMLInputElement} */ (el.querySelector(s));
  const err = $('#err');
  const showErr = (m) => { err.textContent = m; err.hidden = false; };

  el.querySelectorAll('.tab').forEach((b) => {
    /** @type {HTMLElement} */ (b).onclick = () => {
      el.querySelectorAll('.tab').forEach((x) => x.classList.remove('active'));
      b.classList.add('active');
      const reg = /** @type {HTMLElement} */ (b).dataset.tab === 'register';
      $('#fLogin').hidden = reg;
      $('#fReg').hidden = !reg;
      err.hidden = true;
    };
  });

  async function submit(path, schema, body, form) {
    err.hidden = true;
    const problems = validate(schema, body);          // тот же контракт, что и на сервере
    if (problems.length) return showErr(problems.join('; '));
    const btn = /** @type {HTMLButtonElement} */ (form.querySelector('button[type=submit]'));
    btn.disabled = true;
    const r = await apiPost(path, body);
    btn.disabled = false;
    if (!r.ok) return showErr(r.error || t('common.error'));
    saveSession(r.data);
    onDone();
  }

  $('#fLogin').onsubmit = (e) => {
    e.preventDefault();
    submit('/api/auth/login', 'login', { phone: $('#lPhone').value.trim(), password: $('#lPass').value }, $('#fLogin'));
  };
  $('#forgot').onclick = async () => {
    const box = $('#forgotBox');
    box.hidden = !box.hidden;
    if (box.hidden) return;
    const r = await apiGet('/api/auth/recover');
    const a = /** @type {any} */ ($('#forgotBot'));
    if (r.ok && r.data.bot) { a.href = `https://t.me/${r.data.bot}`; a.hidden = false; }
  };
  $('#fReg').onsubmit = (e) => {
    e.preventDefault();
    submit('/api/auth/register', 'register', {
      salonName: $('#rSalon').value.trim(), name: $('#rName').value.trim(),
      phone: $('#rPhone').value.trim(), password: $('#rPass').value, kind: $('#rKind').value,
    }, $('#fReg'));
  };

  return el;
}

/** Новый пароль по ссылке из бота (#reset=…). @param {{token: string, onDone: () => void}} p */
export function pageReset({ token, onDone }) {
  const el = document.createElement('div');
  el.className = 'auth-wrap';
  el.innerHTML = `
    <div class="card auth-card">
      <h2>${esc(t('pwd.resetTitle'))}</h2>
      <p class="muted">${esc(t('pwd.resetHint'))}</p>
      <form id="fReset">
        ${field(t('pwd.new'), '<input id="nPass" type="password" autocomplete="new-password" minlength="6" maxlength="128" required>', t('pwd.min'))}
        <button class="primary wide" type="submit">${esc(t('pwd.save'))}</button>
      </form>
      <p class="err" id="err" hidden></p>
    </div>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (el.querySelector(s));
  $('#fReset').onsubmit = async (e) => {
    e.preventDefault();
    const btn = /** @type {HTMLButtonElement} */ (el.querySelector('button[type=submit]'));
    $('#err').hidden = true;
    btn.disabled = true;
    const r = await apiPost('/api/auth/reset', { token, newPassword: $('#nPass').value });
    btn.disabled = false;
    if (!r.ok) { $('#err').textContent = r.error || t('common.error'); $('#err').hidden = false; return; }
    clearSession();                 // на устройстве мог быть открыт другой вход
    saveSession(r.data);
    onDone();
  };
  return el;
}
