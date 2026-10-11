// @ts-check
/* Рассылки клиентам в Telegram: сегмент → текст → (когда) → отправка. Получатели считаются
   на сервере; здесь — список рассылок, счётчики и карточка с итогом по каждому получателю. */

import { t } from '../i18n.js';
import { apiGet, apiPost } from '../api.js';
import { esc, modal, toast, field, fmtTime, fmtDayLong, dayOf, confirmDialog } from '../ui.js';
import { validate } from '../../contracts/index.js';

export function pageMailings() {
  const el = document.createElement('div');
  el.innerHTML = `
    <div class="toolbar">
      <h2>${esc(t('mail.title'))}</h2>
      <span class="grow"></span>
      <button class="primary" id="add">+ ${esc(t('mail.new'))}</button>
    </div>
    <p class="hint" id="gapHint"></p>
    <div class="card"><ul class="items clickable" id="list"></ul><p class="muted" id="empty" hidden>${esc(t('mail.empty'))}</p></div>`;

  const list = /** @type {HTMLElement} */ (el.querySelector('#list'));

  async function load() {
    const r = await apiGet('/api/mailings');
    if (!r.ok) { list.innerHTML = `<li class="err">${esc(r.error)}</li>`; return; }
    /** @type {HTMLElement} */ (el.querySelector('#gapHint')).textContent = t('mail.gapHint', { n: r.data.gapDays });
    list.innerHTML = '';
    for (const m of r.data.list) {
      const li = document.createElement('li');
      li.innerHTML = `
        <span class="grow">
          <span class="title">${esc(m.title)} <small class="muted">· ${esc(segmentLabel(m.segment))}</small></span>
          <span class="muted">${esc(fmtDayLong(dayOf(m.scheduledAt)))} ${fmtTime(m.scheduledAt)} · ${esc(t('mail.counts', { sent: m.sent, skipped: m.skipped, failed: m.failed, total: m.total }))}</span>
        </span>
        <span class="status ml-${esc(m.status)}">${esc(t('mail.status.' + m.status))}</span>`;
      li.onclick = () => openDetails(m.id, load);
      list.appendChild(li);
    }
    /** @type {HTMLElement} */ (el.querySelector('#empty')).hidden = r.data.list.length > 0;
  }

  /** @type {HTMLElement} */ (el.querySelector('#add')).onclick = () => openNew(load);
  load();
  return el;
}

function segmentLabel(s) {
  if (!s) return '';
  if (s.type === 'inactive') return t('mail.seg.inactiveN', { n: s.days });
  if (s.type === 'birthday') return t('mail.seg.birthdayN', { n: s.within });
  if (s.type === 'service') return t('mail.seg.service');
  return t('mail.seg.all');
}

async function openNew(onSaved) {
  const svc = await apiGet('/api/services');
  const services = svc.ok ? svc.data : [];
  const body = document.createElement('div');
  body.innerHTML = `
    ${field(t('mail.name'), '<input id="title" maxlength="120">')}
    ${field(t('mail.segment'), `<select id="seg">
      <option value="all">${esc(t('mail.seg.all'))}</option>
      <option value="inactive">${esc(t('mail.seg.inactive'))}</option>
      <option value="birthday">${esc(t('mail.seg.birthday'))}</option>
      <option value="service">${esc(t('mail.seg.service'))}</option>
    </select>`)}
    <div class="row">
      <div class="field" id="fDays" hidden><span>${esc(t('mail.days'))}</span><input id="days" type="number" min="1" max="730" value="60"></div>
      <div class="field" id="fWithin" hidden><span>${esc(t('mail.within'))}</span><input id="within" type="number" min="0" max="60" value="7"></div>
      <div class="field" id="fService" hidden><span>${esc(t('appt.service'))}</span><select id="svc">${services.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></div>
    </div>
    <div class="row"><button class="ghost" id="count">${esc(t('mail.count'))}</button><span class="muted" id="countOut"></span></div>
    ${field(t('mail.text'), '<textarea id="text" rows="4" maxlength="2000"></textarea>', t('mail.textHint'))}
    <label class="check"><input type="checkbox" id="later"> ${esc(t('mail.later'))}</label>
    <div class="field" id="fWhen" hidden><span>${esc(t('mail.when'))}</span><input id="when" type="datetime-local"></div>
    <p class="err" id="err" hidden></p>`;
  const $ = (s) => /** @type {HTMLInputElement} */ (body.querySelector(s));
  const err = $('#err');

  const segment = () => {
    const type = $('#seg').value;
    if (type === 'inactive') return { type, days: Number($('#days').value) };
    if (type === 'birthday') return { type, within: Number($('#within').value) };
    if (type === 'service') return { type, serviceId: $('#svc').value };
    return { type: 'all' };
  };
  $('#seg').onchange = () => {
    const type = $('#seg').value;
    $('#fDays').hidden = type !== 'inactive';
    $('#fWithin').hidden = type !== 'birthday';
    $('#fService').hidden = type !== 'service';
    $('#countOut').textContent = '';
  };
  $('#later').onchange = () => { $('#fWhen').hidden = !$('#later').checked; };
  $('#count').onclick = async () => {
    $('#countOut').textContent = t('common.loading');
    const r = await apiPost('/api/mailings/preview', { segment: segment() });
    $('#countOut').textContent = r.ok
      ? t('mail.countOut', { n: r.data.count }) + (r.data.sample.length ? `: ${r.data.sample.join(', ')}${r.data.count > r.data.sample.length ? '…' : ''}` : '')
      : (r.error || '');
  };

  modal({
    title: t('mail.new'), body, wide: true,
    actions: [
      { label: t('common.cancel') },
      { label: t('mail.send'), cls: 'primary', onClick: async ({ close, button }) => {
        err.hidden = true;
        const payload = { title: $('#title').value.trim(), text: $('#text').value.trim(), segment: segment() };
        if ($('#later').checked) {
          if (!$('#when').value) { err.textContent = t('mail.when') + ': ' + t('common.required'); err.hidden = false; return; }
          payload.scheduledAt = new Date($('#when').value).toISOString();
        }
        const problems = validate('mailing', payload);
        if (problems.length) { err.textContent = problems.join('; '); err.hidden = false; return; }
        if (!(await confirmDialog(t('mail.confirm')))) return;
        button.disabled = true;
        const r = await apiPost('/api/mailings', payload);
        button.disabled = false;
        if (!r.ok) { err.textContent = r.error || ''; err.hidden = false; return; }
        close();
        toast(t('mail.created', { n: r.data.total }), 'ok');
        onSaved();
      } },
    ],
  });
}

async function openDetails(id, onChange) {
  const r = await apiGet(`/api/mailings/${id}`);
  if (!r.ok) return toast(r.error || '', 'err');
  const m = r.data;
  const body = document.createElement('div');
  body.innerHTML = `
    <dl class="props">
      <dt>${esc(t('mail.segment'))}</dt><dd>${esc(segmentLabel(m.segment))}</dd>
      <dt>${esc(t('mail.when'))}</dt><dd>${esc(fmtDayLong(dayOf(m.scheduledAt)))} ${fmtTime(m.scheduledAt)}</dd>
      <dt>${esc(t('appt.status'))}</dt><dd><span class="status ml-${esc(m.status)}">${esc(t('mail.status.' + m.status))}</span> · ${esc(t('mail.counts', { sent: m.sent, skipped: m.skipped, failed: m.failed, total: m.total }))}</dd>
    </dl>
    <p class="mail-text">${esc(m.text)}</p>
    <h4>${esc(t('mail.recipients'))}</h4>
    <ul class="items visits">${m.items.map((i) => `<li><span class="grow">${esc(i.clientName)}${i.reason ? ` <span class="muted">· ${esc(i.reason)}</span>` : ''}</span><span class="status ml-${esc(i.status)}">${esc(t('mail.item.' + i.status))}</span></li>`).join('')}</ul>`;
  const actions = [{ label: t('common.close') }];
  if (m.status === 'scheduled' || m.status === 'sending') {
    actions.unshift({ label: t('mail.cancel'), cls: 'ghost danger', onClick: async ({ close }) => {
      if (!(await confirmDialog(t('mail.cancelConfirm')))) return;
      const x = await apiPost(`/api/mailings/${m.id}/cancel`, {});
      if (!x.ok) return toast(x.error || '', 'err');
      close();
      toast(t('common.saved'), 'ok');
      onChange();
    } });
  }
  modal({ title: m.title, body, wide: true, actions });
}
