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

## 5. Telegram-бот и Mini App (S4)
1. @BotFather → `/newbot` → токен (хранит владелец, в панели Render как `BOT_TOKEN`).
2. `/newapp` → URL приложения → короткое имя.
3. В `webapp/index.html` подключить `telegram-web-app.js` и тему из `Telegram.WebApp.themeParams`.

## 6. Обновление боевого
1. Правки → `npm test`, `npm run check` → превью.
2. Тронул `webapp/` или `contracts/` → `npm run bump`.
3. PR → слияние владельцем в `main` → Render деплоит сам (2–3 минуты).

**Проверка после деплоя:** открыть боевой адрес, обновить дважды (первый раз ставится новый
service worker, второй — применяется), версия в шапке сменилась, `/api/health` отвечает.

## 7. Резервные копии (T-29, до пилота)
Neon хранит point-in-time recovery 7 дней на free-плане. Дополнительно — ночной `pg_dump` в
Google Drive через Apps Script или задачу Windows; решить до S6.
