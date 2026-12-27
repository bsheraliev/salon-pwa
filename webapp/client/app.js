// @ts-check
/* Приложение клиента внутри Telegram (Mini App): тот же сценарий, что в боте, но экраном.
   Вход — подпись Telegram (initData), салон — из ссылки (?salon=<имя>). Отдельный маленький
   шелл: меню и ролей здесь нет, service worker основного приложения эту папку не трогает. */

// @ts-ignore — SDK подключён тегом <script> в index.html
const tg = window.Telegram?.WebApp;
const initData = tg?.initData || '';
const slug = new URLSearchParams(location.search).get('salon') || tg?.initDataUnsafe?.start_param || '';
const app = /** @type {HTMLElement} */ (document.getElementById('app'));

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Тексты. Таджикский — черновик до проверки носителем (как в основном приложении и в боте). */
const TEXTS = {
  ru: {
    openInTg: 'Это приложение открывается из Telegram: нажмите кнопку «Открыть приложение» в боте салона.',
    noSalon: 'Салон не найден. Откройте приложение по ссылке салона.',
    book: 'Записаться', my: 'Мои записи', noAppts: 'Ближайших записей нет.', cancel: 'Отменить',
    cancelAsk: 'Отменить эту запись?', cancelled: 'Запись отменена',
    pickService: 'Выберите услугу', pickStaff: 'К кому записать?', anyStaff: 'Любой мастер', anyStaffSub: 'покажем всё свободное время',
    pickTime: 'Выберите день и время', noSlots: 'На этот день свободного времени нет.', loading: 'загружаю…',
    consent: 'Согласен на обработку имени и телефона для записи, напоминаний и связи со мной.', policy: 'Политика обработки данных', needConsent: 'Нужно ваше согласие на обработку данных',
    contact: 'Как с вами связаться', name: 'Ваше имя', phone: 'Телефон', phoneHint: 'Девять цифр без кода или с +992', next: 'Дальше',
    needName: 'Укажите имя', needPhone: 'Укажите номер телефона',
    confirmTitle: 'Проверьте запись', service: 'Услуга', staff: 'Мастер', when: 'Когда', price: 'Цена', confirm: 'Подтвердить',
    booked: 'Вы записаны! Напоминание придёт в Telegram.', taken: 'Это время только что заняли — выберите другое.',
    back: '‹ Назад', min: 'мин', som: 'сом.', free: 'бесплатно', at: 'в',
    bonusNext: '🎁 Ваш следующий визит — бесплатный', bonusLeft: (n) => `🎁 До бесплатного визита: ${n}`, bonusThis: '🎁 бонусный визит',
    wd: ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'], error: 'Не получилось. Попробуйте ещё раз.',
  },
  tg: {
    openInTg: 'Ин барнома аз Telegram кушода мешавад: дар боти салон тугмаи «Кушодани барнома»-ро пахш кунед.',
    noSalon: 'Салон ёфт нашуд. Барномаро бо пайванди салон кушоед.',
    book: 'Қайд шудан', my: 'Қайдҳои ман', noAppts: 'Қайдҳои наздик нест.', cancel: 'Бекор кардан',
    cancelAsk: 'Ин қайдро бекор кунем?', cancelled: 'Қайд бекор шуд',
    pickService: 'Хизматро интихоб кунед', pickStaff: 'Ба кӣ қайд кунем?', anyStaff: 'Ҳар усто', anyStaffSub: 'ҳамаи вақти холиро нишон медиҳем',
    pickTime: 'Рӯз ва вақтро интихоб кунед', noSlots: 'Дар ин рӯз вақти холӣ нест.', loading: 'бор мешавад…',
    consent: 'Ба коркарди ном ва телефон барои қайд, хотиррасонӣ ва тамос бо ман розӣ ҳастам.', policy: 'Сиёсати коркарди маълумот', needConsent: 'Розигии шумо ба коркарди маълумот лозим аст',
    contact: 'Бо шумо чӣ тавр тамос гирем', name: 'Номи шумо', phone: 'Телефон', phoneHint: 'Нӯҳ рақам бе код ё бо +992', next: 'Давом',
    needName: 'Номро нависед', needPhone: 'Рақами телефонро нависед',
    confirmTitle: 'Қайдро санҷед', service: 'Хизмат', staff: 'Усто', when: 'Кай', price: 'Нарх', confirm: 'Тасдиқ',
    booked: 'Шумо қайд шудед! Хотиррасонӣ ба Telegram меояд.', taken: 'Ин вақтро ҳозир банд карданд — дигареро интихоб кунед.',
    back: '‹ Бозгашт', min: 'дақ.', som: 'сомонӣ', free: 'ройгон', at: 'соати',
    bonusNext: '🎁 Ташрифи навбатии шумо — ройгон', bonusLeft: (n) => `🎁 То ташрифи ройгон: ${n}`, bonusThis: '🎁 ташрифи бонусӣ',
    wd: ['яш', 'дш', 'сш', 'чш', 'пш', 'ҷм', 'шб'], error: 'Нашуд. Бори дигар кӯшиш кунед.',
  },
};
/** Клиника (salon.kind = 'clinic'): врач вместо мастера. Пока салон не загружен — общие тексты. */
const CLINIC = {
  ru: { anyStaff: 'Любой врач', staff: 'Врач',
    consent: 'Согласен на обработку имени, телефона, заметок врача и снимков для приёма, напоминаний и связи со мной. За ребёнка соглашается родитель.' },
  tg: { anyStaff: 'Ҳар духтур', staff: 'Духтур',
    consent: 'Ба коркарди ном, телефон, қайдҳои духтур ва аксҳо барои қабул, хотиррасонӣ ва тамос бо ман розӣ ҳастам. Барои кӯдак волидайн розигӣ медиҳад.' },
};
let L = TEXTS.ru;
const LANG_KEY = 'salon-client-lang';
const savedLang = () => { try { return localStorage.getItem(LANG_KEY) || ''; } catch { return ''; } };
/** Язык клиента: выбранный им самим, иначе язык салона. */
function applyLang(code) {
  const l = TEXTS[code] ? code : 'ru';
  L = home?.salon?.kind === 'clinic' ? { ...TEXTS[l], ...CLINIC[l] } : TEXTS[l];
  document.documentElement.lang = l;
  return l;
}

/** @type {any} ответ GET /api/client/<slug>: салон, услуги, мастера, дни, я, мои записи */
let home = null;
/** Что уже выбрано по ходу записи. */
const pick = { service: null, staffId: '', day: '', slot: null, staffName: '', name: '', phone: '', consent: false };

/**
 * @param {string} [path]
 * @param {{method?:string, body?:any}} [opts]
 * @returns {Promise<{ok:boolean, status:number, data?:any, error?:string}>}
 */
async function api(path = '', { method = 'GET', body = undefined } = {}) {
  try {
    const res = await fetch(`../api/client/${encodeURIComponent(slug)}${path}`, {
      method,
      headers: { 'content-type': 'application/json', 'x-telegram-init-data': initData },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => null);
    return res.ok ? { ok: true, status: res.status, data: json?.data } : { ok: false, status: res.status, error: json?.error || `HTTP ${res.status}` };
  } catch {
    return { ok: false, status: 0, error: L.error };
  }
}

function toast(msg, kind = 'ok') {
  const box = document.getElementById('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

/** Показать экран. back — куда ведёт «Назад» (и кнопка Telegram), null — это первый экран. */
let backFn = null;
function view(html, back = null) {
  backFn = back;
  app.innerHTML = (back ? `<button class="c-back" id="back">${esc(L.back)}</button>` : '') + html;
  const b = document.getElementById('back');
  if (b) b.onclick = () => back();
  if (tg?.BackButton) { if (back) tg.BackButton.show(); else tg.BackButton.hide(); }
  window.scrollTo(0, 0);
}
const each = (sel, fn) => app.querySelectorAll(sel).forEach((el) => { /** @type {HTMLElement} */ (el).onclick = () => fn(/** @type {HTMLElement} */ (el)); });
const money = (n) => (n ? `${n} ${L.som}` : L.free);
const dayLabel = (date) => { const d = home.days.find((x) => x.date === date); return `${L.wd[d ? d.weekday : new Date(date).getUTCDay()]} ${Number(date.slice(8))}.${date.slice(5, 7)}`; };

// ───────── Экраны

function showHome() {
  const me = home.me;
  const bonus = me.bonusNext ? L.bonusNext : (me.toBonus > 0 ? L.bonusLeft(me.toBonus) : '');
  const cur = document.documentElement.lang === 'tg' ? 'tg' : 'ru';
  view(`
    <button class="c-lang" id="lang" type="button">${cur === 'ru' ? 'Тоҷикӣ' : 'Русский'}</button>
    <h1>${esc(home.salon.name)}</h1>
    <p class="c-sub">${esc([home.salon.address, home.salon.phone].filter(Boolean).join(' · '))}</p>
    <button class="primary wide" id="book">${esc(L.book)}</button>
    ${bonus ? `<p class="c-bonus">${esc(bonus)}</p>` : ''}
    <h2>${esc(L.my)}</h2>
    ${home.appointments.length ? `<div class="c-list">${home.appointments.map((a) => `
      <div class="c-card c-appt">
        <span class="grow"><b>${esc(dayLabel(a.day))} ${esc(L.at)} ${esc(a.time)}</b><br>
          <small class="muted">${esc(a.serviceName)} · ${esc(a.staffName)} · ${esc(a.isBonus ? L.bonusThis : money(a.price))}</small></span>
        <button class="ghost danger" data-cancel="${esc(a.id)}">${esc(L.cancel)}</button>
      </div>`).join('')}</div>` : `<p class="muted">${esc(L.noAppts)}</p>`}`);
  /** @type {HTMLElement} */ (document.getElementById('book')).onclick = startBooking;
  /** @type {HTMLElement} */ (document.getElementById('lang')).onclick = () => {
    const next = cur === 'ru' ? 'tg' : 'ru';
    try { localStorage.setItem(LANG_KEY, next); } catch { /* не сохранится — не страшно */ }
    applyLang(next);
    showHome();
  };
  each('[data-cancel]', async (el) => {
    const go = () => cancel(el.dataset.cancel);
    if (tg?.showConfirm) tg.showConfirm(L.cancelAsk, (yes) => { if (yes) go(); }); else if (confirm(L.cancelAsk)) go();
  });
}

async function cancel(id) {
  const r = await api(`/appointments/${id}/cancel`, { method: 'POST', body: {} });
  if (!r.ok) return toast(r.error || L.error, 'err');
  toast(L.cancelled);
  await reload();
  showHome();
}

/* Где выбора нет — выбор не предлагаем: одна услуга и один мастер подставляются сами, а «Назад»
   ведёт на последний экран, который клиент действительно видел. */
const oneService = () => home.services.length === 1;
const oneStaff = () => home.staff.length === 1;

function startBooking() {
  if (!oneService()) return showServices();
  pick.service = home.services[0];
  afterService();
}

function afterService() {
  if (!oneStaff()) return showStaff();
  pick.staffId = home.staff[0].id;
  pick.day = pick.day || home.days[0].date;
  showTime();
}

function showServices() {
  view(`<h1>${esc(L.pickService)}</h1><div class="c-list">${home.services.map((s) => `
    <button class="c-item" data-id="${esc(s.id)}"><span class="grow"><b>${esc(s.name)}</b><small>${s.durationMin} ${esc(L.min)}</small></span><span>${esc(money(s.price))}</span></button>`).join('')}</div>`, showHome);
  each('.c-item', (el) => { pick.service = home.services.find((s) => s.id === el.dataset.id); afterService(); });
}

function showStaff() {
  view(`<h1>${esc(L.pickStaff)}</h1><div class="c-list">
    <button class="c-item" data-id=""><span class="grow"><b>${esc(L.anyStaff)}</b><small>${esc(L.anyStaffSub)}</small></span></button>
    ${home.staff.map((s) => `<button class="c-item" data-id="${esc(s.id)}"><span class="grow"><b>${esc(s.name)}</b></span></button>`).join('')}</div>`, oneService() ? showHome : showServices);
  each('.c-item', (el) => { pick.staffId = el.dataset.id || ''; pick.day = pick.day || home.days[0].date; showTime(); });
}

async function showTime() {
  // Что именно записываем — строкой под заголовком: при пропущенных шагах клиент этого ещё не видел.
  const staffName = pick.staffId ? (home.staff.find((s) => s.id === pick.staffId)?.name || '') : '';
  const what = [pick.service.name, `${pick.service.durationMin} ${L.min}`, money(pick.service.price), staffName].filter(Boolean).join(' · ');
  view(`<h1>${esc(L.pickTime)}</h1>
    <p class="c-sub">${esc(what)}</p>
    <div class="c-days">${home.days.map((d) => `<button class="c-day${d.date === pick.day ? ' on' : ''}" data-day="${esc(d.date)}"><small>${esc(L.wd[d.weekday])}</small>${Number(d.date.slice(8))}</button>`).join('')}</div>
    <div id="slots"><p class="muted">${esc(L.loading)}</p></div>`, !oneStaff() ? showStaff : !oneService() ? showServices : showHome);
  each('.c-day', (el) => { pick.day = el.dataset.day || pick.day; showTime(); });
  const day = pick.day;
  const r = await api(`/slots?date=${day}&serviceId=${pick.service.id}${pick.staffId ? `&staffId=${pick.staffId}` : ''}`);
  const box = document.getElementById('slots');
  if (!box || day !== pick.day) return;            // пока ждали ответ, выбрали другой день или ушли с экрана
  if (!r.ok) { box.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
  if (!r.data.length) { box.innerHTML = `<p class="muted">${esc(L.noSlots)}</p>`; return; }
  box.innerHTML = r.data.map((g) => `<div class="slot-group">${pick.staffId ? '' : `<div class="muted">${esc(g.staffName)}</div>`}
    <div class="chips">${g.slots.map((s) => `<button class="chip" data-staff="${esc(g.staffId)}" data-name="${esc(g.staffName)}" data-at="${esc(s.startsAt)}" data-time="${esc(s.time)}">${esc(s.time)}</button>`).join('')}</div></div>`).join('');
  each('.chip', (el) => {
    pick.slot = { staffId: el.dataset.staff, startsAt: el.dataset.at, time: el.dataset.time };
    pick.staffName = el.dataset.name || '';
    if (home.me.known) showConfirm(); else showContact();
  });
}

function showContact() {
  view(`<h1>${esc(L.contact)}</h1>
    <label class="field"><span>${esc(L.name)}</span><input id="name" maxlength="120" value="${esc(pick.name || home.me.name || '')}"></label>
    <label class="field"><span>${esc(L.phone)}</span><input id="phone" maxlength="32" inputmode="tel" placeholder="9xx xxx xxx" value="${esc(pick.phone)}"><small class="muted">${esc(L.phoneHint)}</small></label>
    <label class="check c-consent"><input type="checkbox" id="consent"${pick.consent ? ' checked' : ''}> <span>${esc(L.consent)} <a href="../policy.html" target="_blank" rel="noopener">${esc(L.policy)}</a></span></label>
    <p class="err" id="err" hidden></p>
    <button class="primary wide" id="next">${esc(L.next)}</button>`, showTime);
  /** @type {HTMLElement} */ (document.getElementById('next')).onclick = () => {
    const name = /** @type {HTMLInputElement} */ (document.getElementById('name')).value.trim();
    const phone = /** @type {HTMLInputElement} */ (document.getElementById('phone')).value.trim();
    const err = /** @type {HTMLElement} */ (document.getElementById('err'));
    if (name.length < 2) { err.textContent = L.needName; err.hidden = false; return; }
    if (phone.replace(/\D/g, '').length < 9) { err.textContent = L.needPhone; err.hidden = false; return; }
    if (!(/** @type {HTMLInputElement} */ (document.getElementById('consent')).checked)) { err.textContent = L.needConsent; err.hidden = false; return; }
    pick.name = name; pick.phone = phone; pick.consent = true;
    showConfirm();
  };
}

function showConfirm() {
  const free = home.me.bonusNext;
  view(`<h1>${esc(L.confirmTitle)}</h1>
    <div class="c-card"><dl>
      <dt>${esc(L.service)}</dt><dd>${esc(pick.service.name)} · ${pick.service.durationMin} ${esc(L.min)}</dd>
      <dt>${esc(L.staff)}</dt><dd>${esc(pick.staffName)}</dd>
      <dt>${esc(L.when)}</dt><dd>${esc(dayLabel(pick.day))} ${esc(L.at)} ${esc(pick.slot.time)}</dd>
      <dt>${esc(L.price)}</dt><dd>${esc(free ? `${L.free} · ${L.bonusThis}` : money(pick.service.price))}</dd>
    </dl></div>
    <p class="err" id="err" hidden></p>
    <button class="primary wide" id="ok">${esc(L.confirm)}</button>`, home.me.known ? showTime : showContact);
  const btn = /** @type {HTMLButtonElement} */ (document.getElementById('ok'));
  btn.onclick = async () => {
    btn.disabled = true;
    const r = await api('/appointments', { method: 'POST', body: {
      serviceId: pick.service.id, staffId: pick.slot.staffId, startsAt: pick.slot.startsAt,
      name: pick.name || undefined, phone: pick.phone || undefined, consent: pick.consent || undefined,
    } });
    btn.disabled = false;
    if (!r.ok) {
      if (r.status === 409) { toast(L.taken, 'err'); return showTime(); }
      const err = /** @type {HTMLElement} */ (document.getElementById('err'));
      err.textContent = r.error || L.error; err.hidden = false;
      return;
    }
    tg?.HapticFeedback?.notificationOccurred?.('success');
    toast(L.booked);
    pick.slot = null;
    await reload();
    showHome();
  };
}

// ───────── Запуск

async function reload() {
  const r = await api();
  if (r.ok) home = r.data;
  return r;
}

async function start() {
  tg?.ready?.();
  tg?.expand?.();
  tg?.BackButton?.onClick?.(() => { if (backFn) backFn(); });
  if (!initData) return view(`<p class="c-sub">${esc(L.openInTg)}</p>`);
  const r = await reload();
  if (!r.ok) return view(`<p class="c-sub">${esc(r.status === 404 ? L.noSalon : r.status === 401 ? L.openInTg : (r.error || L.error))}</p>`);
  applyLang(savedLang() || home.salon.lang);
  document.title = home.salon.name;
  showHome();
}

start();
