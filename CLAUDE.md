# CLAUDE.md — Запись в салон (salon-pwa)

Читать перед правками. Общие правила машины — `~/.claude/CLAUDE.md`. Состояние — `docs/STATE.md`,
план спринтов и бэклог — `docs/BACKLOG.md`, принятые решения — `docs/DECISIONS.md`,
выкатка — `docs/RUNBOOK.md`. Очередь обращений — GitHub Issues: https://github.com/bsheraliev/salon-pwa/issues.

## Что это
Запись клиентов в салон красоты (Душанбе). Салон ведёт журнал в приложении (PWA): мастера и
графики, услуги, свободное время без двойной записи, клиенты, отчёты, рассылки. Клиент
записывается через общий Telegram-бот по ссылке салона, получает напоминания. Роли: владелец,
администратор, мастер. Тарифы free / pro. Языки: русский и таджикский (черновик перевода).
Стек из шаблона «Замина»: vanilla-JS PWA без сборки + Node/Express + голый SQL (SQLite локально,
PostgreSQL в проде) + Vitest + GitHub Actions + Render. План S1–S6 в коде закрыт.
**Прод:** https://salon-api-5pjf.onrender.com — Render, сервис `salon-api` (free, Frankfurt), авто-деплой из `main`; база Neon,
проект «Appointment» (`frosty-hill-26795184`, PostgreSQL 18). Бот @AppointmentApp_bot подключён (`BOT_TOKEN` на Render).
Слияние в `main` = выкатка на прод. **Репозиторий публичный** (решение владельца 2026-12-27): код, карточки
и журналы запусков видят все. Секреты, имена и телефоны клиентов, незашифрованные копии базы сюда не класть.

## Правила
- **Версия.** При правке любого файла из `webapp/` или `contracts/` поднять номер в
  `webapp/js/version.js` (`npm run bump`) — иначе клиент получит старый код из кэша. Номер виден
  в шапке приложения; при жалобе «у меня старое» спрашивать его первым. CI проверяет на PR.
  Если bump пишет «файл занят другим процессом» — просто повторить.
- **Работа через ветку и PR.** Ветка `claude/<тема>` от свежего `origin/main` → PR → слияние
  владельцем. **База PR — всегда `main`**, даже если ветка стоит поверх ещё не слитой: PR с базой
  на другую ветку владелец сливает позже, и коммит остаётся вне `main` (так было с PR #5).
- **Время.** В базе всё в UTC (ISO 8601, TEXT). График, слоты и журнал считаются в зоне салона
  (`salons.tz`, по умолчанию Asia/Dushanbe) — только через `server/src/tz.js`. В браузере минуты
  приходят уже посчитанными; свои расчёты дат в интерфейсе не заводить.
- **Двойная запись невозможна** — главный инвариант. Создание и перенос записи только через
  `repo.createAppointment` / `repo.updateAppointment` (транзакция + проверка пересечений + частичный
  уникальный индекс) — и из API, и из бота. Тест «десять одновременных запросов» обязан быть зелёным.
  Пересечения проверяются и у мастера, и в кабинете (`room_id`); блокировки — всегда «мастер → кабинет».
- **Офлайн.** Без сети читается кэш (журнал, клиенты, справочники), в очередь уходят только статус
  и заметка записи. Новую запись и перенос без сети не делать никогда — см. DECISIONS.
- **Схема БД.** `server/src/schema.js`: применённые версии не редактировать, только добавлять новую.
  SQL общий для SQLite и PostgreSQL: типы TEXT/INTEGER, плейсхолдеры `?`, без диалектных функций
  (LOWER для кириллицы в SQLite не работает — см. `clients.search`).
- **Контракты.** Форма данных клиент↔сервер — только `contracts/index.js`. Поменял поле — там.
- **Тексты.** Интерфейс — `webapp/js/i18n.js` (RU и TG), бот — `TEXTS` в `server/src/bot.js`.
  Новая строка — сразу в оба языка; таджикский помечен черновиком до проверки носителем.
  Строка со словом «салон» или «мастер» — ещё и в словарь клиники (`CLINIC_RU`/`CLINIC_TG`,
  `CLINIC_TEXTS`, `CLINIC` в приложении клиента): у `salons.kind = 'clinic'` там «клиника» и «врач».
- **Зависимости.** Новая строка в `package.json` — отдельно обоснованная (решение в DECISIONS.md).
  Сейчас их три: express, pg, qrcode.
- **Секреты** (`DATABASE_URL`, `BOT_TOKEN`, `ADMIN_TOKEN`, `ALIF_TOKEN`, `ALIF_SECRET`) и цену тарифа
  (`PRO_PRICE_TJS`) вводит владелец в панели Render и в
  секретах GitHub; в код, чат и заметки не копировать. Тестовые входы — только на локальной базе.
- **Безопасность.** Правка входа, ролей, данных клиентов или заголовков — сверить с `docs/SECURITY-PRELAUNCH.md`.
  Скрипты внутри HTML (`<script>…</script>`, `onclick=`) не работают: запрещены заголовком CSP.
- **Обращения.** Слова клиента сначала — карточкой в Issues (дословно, дата, имя), потом работа.

## Ворота (прогнать до слова «готово» и до PR)
CI гоняет тесты дважды: на SQLite и на PostgreSQL 18 (как в проде). Локально — только SQLite;
правку SQL считать проверенной после зелёного CI на PR.
```bash
npm test
```
```bash
npm run check
```
Плюс превью: `preview_start salon` → http://localhost:8210 (сервер отдаёт и API, и приложение),
**открыть каждую изменённую страницу** — тесты интерфейс не покрывают (так пропустили падение
«Настроек» из-за обращения к `$` до объявления). Консоль без ошибок, `selfCheck()` молчит.
Сервер превью без `--watch`: после правок в `server/` — `preview_stop` и снова `preview_start`.
На localhost service worker работает «сначала сеть»; в проде — из кэша, обновление в фоне.
Офлайн проверяется руками: `preview_stop` → обновить страницу → действие → `preview_start`.
Приложение клиента (Mini App) без Telegram: `preview_start salon-tma` (порт 8211; нужен
`server/.env.local` с `BOT_TOKEN=test-token`, `PORT=8211`, `SQLITE_PATH=<копия демо-базы>`, для симуляции
оплаты ещё `PAYMENT_PROVIDER=dev` и `PRO_PRICE_TJS=100` — файл не в git), затем открыть ссылку из `node scripts/tma-link.js <имя салона>`.

## Где что
| Что | Где |
|---|---|
| Вход, меню, роли, версия, очередь офлайна | `webapp/index.html` → `webapp/js/app.js`, `version.js` |
| Экраны | `webapp/js/pages/` — `login`, `journal` (день, неделя, запись, карточка, перенос), `clients`, `staff` (график, выходные), `services`, `mailings`, `reports`, `settings` (салон, Telegram и QR, пользователи, тариф, копия) |
| Сеть, сеанс, отложенные правки | `webapp/js/api.js`, `webapp/js/store.js` |
| Кэш оболочки и чтения API | `webapp/sw.js` |
| Проводник (инструкция) | исходник `docs/guide.html` → `npm run guide` → `webapp/guide.html`; при новых экранах и кнопках обновлять шаги |
| Тексты RU/TG | `webapp/js/i18n.js`; политика данных — `webapp/policy.html`; сверка с законом РТ — `docs/LEGAL-TJ.md` |
| API | `server/src/server.js` → `routes/auth` (вход, лимит попыток), `salon` (настройки, пользователи, QR), `catalog` (мастера, графики, услуги, лимит тарифа), `booking` (слоты, журнал, записи, клиенты), `mailings`, `reports` (отчёт, копия салона), `telegram` (webhook), `admin` (владелец сервиса: салоны, тарифы) |
| Данные | `server/src/repo.js` (весь SQL), `schema.js` (миграции v1–v9), `db.js` → `db.sqlite.js` / `db.pg.js` |
| Время и слоты | `server/src/tz.js`, `slots.js`, `booking.js` (общий расчёт для API и бота) |
| Бот | `server/src/telegram.js` (клиент Bot API, сеть подменяется в тестах), `bot.js` (сценарий и тексты), `reminders.js`, `slug.js` |
| Приложение клиента в Telegram | `webapp/client/` (свой шелл и тексты), `server/src/routes/client.js`, `server/src/tma.js` (подпись initData), `scripts/tma-link.js` |
| Рассылки и отчёты | `server/src/segments.js`, `mailings.js`, `reports.js` |
| Кабинеты | `routes/catalog.js` (`/rooms`), `repo.hasRoomClash`, экран — `pages/staff.js` |
| Снимки и фото клиента | `routes/files.js` (свой предел JSON 5 МБ в `server.js`), `repo.addClientFile`, экран — `pages/clients.js` |
| Повторный визит | `services.recall_months`, `tickRecalls` в `reminders.js`, кнопка `rb:` в `bot.js` |
| Оплата тарифа | `server/src/payments.js` (адаптер Alif / dev), `routes/billing.js` (раздел салона и вебхук), `repo.payOrder` (срок `plan_until`) |
| Пароли, сеансы, лимит входа | `server/src/auth.js`, `ratelimit.js` |
| Тесты | `server/test/*.test.js` (`helpers.js` поднимает сервер на своей SQLite, салон сразу на тарифе pro) |
| Деплой и копии | `render.yaml`, `.github/workflows/ci.yml`, `.github/workflows/backup.yml`, `docs/RUNBOOK.md` |
