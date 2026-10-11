# RUNBOOK — от репозитория до боевого

Каждый шаг заканчивается проверкой: не прошла — дальше не идти.

## 0. Локально

```bash
npm --prefix server install
```
```bash
npm run dev
```
Открыть http://localhost:8210 — сервер отдаёт и API, и приложение. База — `server/data.sqlite`
(в git не попадает). В Claude Code: `preview_start salon` (порт 8210, `.claude/launch.json`).

**Проверка:** `npm test` зелёный, `/api/health` отвечает `db: sqlite`, регистрация нового салона
проходит, в консоли браузера пусто.

## 1. Репозиторий
Создан: https://github.com/bsheraliev/salon-pwa (приватный). Ветка `main` — боевая, работа в
`claude/<тема>` через PR. CI (`.github/workflows/ci.yml`) гоняет синтаксис, тесты и проверку версии.

## 2. База данных (Neon) — владелец
1. https://console.neon.tech → New project → регион Frankfurt.
2. Скопировать строку подключения с `?sslmode=require` — это `DATABASE_URL`.

**Проверка:** локально `DATABASE_URL=... node server/src/server.js` → в логе
`[db] хранилище: postgres`, `/api/health` отвечает `db: postgres`, `npm test` при этом не трогать
(тесты всегда на SQLite).

## 3. Сервер на Render — владелец
1. https://dashboard.render.com → New → **Blueprint** → репозиторий `bsheraliev/salon-pwa`.
   Render прочитает `render.yaml` сам (сервис `salon-api`, free).
2. В панели заполнить `DATABASE_URL` (sync: false). Ключи вводит владелец, не агент.
3. `CORS_ORIGIN` оставить `*`, пока приложение живёт на том же адресе, что и API.

**Проверка:** `https://salon-api.onrender.com/api/health` → `{"ok":true,"data":{"db":"postgres",…}}`;
открыть корень — экран входа; зарегистрировать салон; версия в шапке совпадает с
`webapp/js/version.js`.

> Free-план Render засыпает после 15 минут простоя: первый запрос после паузы идёт 30–50 секунд.
> Таймаут в `webapp/js/api.js` — 20 секунд; для пилота поднять план или показывать «сервер просыпается».

## 4. PWA отдельно на GitHub Pages (опция)
Нужно, только если хочется CDN для оболочки. Pages → папка `webapp/` не выбирается напрямую —
либо деплой через Actions, либо оставить всё на Render. В Настройках приложения указать адрес API
и выставить `CORS_ORIGIN` в origin Pages.

## 5. Telegram-бот записи (S4) — владелец
Один общий бот на все салоны: клиент открывает ссылку `https://t.me/<бот>?start=<имя салона>`
и сразу попадает в запись нужного салона. Имя салона в ссылке — в Настройках → «Запись через Telegram».

1. https://t.me/BotFather → `/newbot` → имя бота (например «Запись в салон») и логин
   (`...Bot`) → скопировать токен. Там же `/setdescription` — короткий текст о боте.
2. Render → сервис `salon-api` → Environment → добавить `BOT_TOKEN` = токен → Save (сервис
   перезапустится). Публичный адрес для webhook Render подставляет сам (`RENDER_EXTERNAL_URL`).
3. В логах сервиса должна появиться строка `[bot] @ИмяБота · webhook: https://…onrender.com`.

**Проверка:** в приложении Настройки → «Запись через Telegram» показывает ссылку; открыть её
с телефона → бот показывает название салона и кнопки «Записаться» / «Мои записи»; пройти запись
до конца → она появляется в журнале с пометкой источника «bot». Напоминания уходят за сутки и за
два часа (можно проверить, записавшись на время через 1 ч 50 мин: в течение минуты придёт «через
два часа»). Напоминания отключаются галочкой в тех же настройках.

> Локально бот работает только с публичным адресом (Render). Для разработки сценарий покрыт
> тестами с поддельным Telegram (`server/test/bot.test.js`).

Mini App клиента (T-21) — позже: `/newapp` у BotFather → URL приложения → в `webapp/index.html`
подключить `telegram-web-app.js` и тему из `Telegram.WebApp.themeParams`.

## 6. Обновление боевого
1. Правки → `npm test`, `npm run check` → превью.
2. Тронул `webapp/` или `contracts/` → `npm run bump`.
3. PR → слияние владельцем в `main` → Render деплоит сам (2–3 минуты).

**Проверка после деплоя:** открыть боевой адрес, обновить дважды (первый раз ставится новый
service worker, второй — применяется), версия в шапке сменилась, `/api/health` отвечает.

## 7. Резервные копии и мониторинг (T-29)
- **Ежедневная копия базы** — задача GitHub Actions «Резервная копия базы»
  (`.github/workflows/backup.yml`): каждую ночь в 02:30 по Душанбе снимает `pg_dump` и кладёт
  файл `salon-ГГГГ-ММ-ДД.dump` в артефакты репозитория на 30 дней. Включается одним шагом
  (владелец): https://github.com/bsheraliev/salon-pwa/settings/secrets/actions → New repository
  secret → имя `DATABASE_URL`, значение — та же строка Neon, что в Render. Без секрета задача
  зелёная и ничего не делает. Копия прямо сейчас: https://github.com/bsheraliev/salon-pwa/actions
  → «Резервная копия базы» → Run workflow.
  **Проверка:** в запуске есть строка «Таблиц с данными в копии: N» и артефакт `salon-db-…`.
  > GitHub отключает расписание, если в репозитории 60 дней не было коммитов, и присылает письмо —
  > тогда нажать «Enable workflow» на странице задачи.
- **Восстановление из копии:** скачать артефакт со страницы запуска, распаковать и залить в
  пустую базу (новая ветка или проект Neon), затем переключить `DATABASE_URL` в Render:
  ```bash
  pg_restore --no-owner --no-privileges --clean --if-exists -d "<строка новой базы>" salon-ГГГГ-ММ-ДД.dump
  ```
- **История Neon:** point-in-time recovery 6 часов на free-плане и 7 дней на платном —
  восстановление из консоли Neon, быстрее копии, если ошибка замечена сразу.
- **Копия салона:** владелец салона в Настройках → «Резервная копия» скачивает JSON со всеми
  своими данными (`GET /api/salon/export`).
- **Мониторинг:** `GET /api/health` (Render дёргает его сам как health check); необработанные
  ошибки пишутся в логи Render с пометками `[unhandled]` / `[uncaught]`. Бесплатная внешняя
  проверка доступности — UptimeRobot на `/api/health` раз в 5 минут (заодно не даёт сервису
  засыпать).

## 8. Тарифы и раздел владельца сервиса (T-30)
Новый салон — тариф **free**: один работающий мастер, без рассылок. **pro** — без ограничений.
Переключает владелец сервиса (не салона) по токену `ADMIN_TOKEN` из окружения Render:

```bash
curl -H "Authorization: Bearer <ADMIN_TOKEN>" https://salon-api.onrender.com/api/admin/salons
```
```bash
curl -X POST -H "Authorization: Bearer <ADMIN_TOKEN>" -H "content-type: application/json" -d "{\"plan\":\"pro\"}" https://salon-api.onrender.com/api/admin/salons/<id салона>/plan
```
Приём оплаты (Alif и др.) — отдельная задача после пилота; пока тариф включается руками.
