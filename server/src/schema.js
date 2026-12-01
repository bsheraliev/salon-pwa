// @ts-check
/* Схема БД и миграции. SQL общий для SQLite и PostgreSQL — поэтому только простые типы:
   TEXT, INTEGER. Время — TEXT в ISO 8601 UTC («2026-10-12T04:00:00.000Z»): строки одной
   длины сравниваются как даты в обоих движках. Флаги — INTEGER 0/1.

   Новая версия = новый элемент массива. Применённые версии не редактировать — только добавлять. */

export const MIGRATIONS = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS salons (
         id            TEXT PRIMARY KEY,
         name          TEXT NOT NULL,
         tz            TEXT NOT NULL DEFAULT 'Asia/Dushanbe',
         phone         TEXT NOT NULL DEFAULT '',
         address       TEXT NOT NULL DEFAULT '',
         lang          TEXT NOT NULL DEFAULT 'ru',
         slot_step_min INTEGER NOT NULL DEFAULT 15,
         created_at    TEXT NOT NULL
       )`,
      `CREATE TABLE IF NOT EXISTS users (
         id            TEXT PRIMARY KEY,
         salon_id      TEXT NOT NULL REFERENCES salons(id),
         name          TEXT NOT NULL,
         phone         TEXT NOT NULL,
         password_hash TEXT NOT NULL,
         role          TEXT NOT NULL,
         staff_id      TEXT,
         active        INTEGER NOT NULL DEFAULT 1,
         created_at    TEXT NOT NULL
       )`,
      // Телефон — логин, поэтому уникален во всей базе, а не внутри салона.
      `CREATE UNIQUE INDEX IF NOT EXISTS users_phone ON users(phone)`,
      `CREATE TABLE IF NOT EXISTS sessions (
         token_hash TEXT PRIMARY KEY,
         user_id    TEXT NOT NULL REFERENCES users(id),
         created_at TEXT NOT NULL,
         expires_at TEXT NOT NULL
       )`,
      `CREATE TABLE IF NOT EXISTS staff (
         id         TEXT PRIMARY KEY,
         salon_id   TEXT NOT NULL REFERENCES salons(id),
         name       TEXT NOT NULL,
         phone      TEXT NOT NULL DEFAULT '',
         color      TEXT NOT NULL DEFAULT '',
         active     INTEGER NOT NULL DEFAULT 1,
         sort       INTEGER NOT NULL DEFAULT 0,
         created_at TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS staff_salon ON staff(salon_id)`,
      // Недельный график: минуты от полуночи по времени салона. Нет строки — выходной.
      `CREATE TABLE IF NOT EXISTS staff_schedule (
         staff_id  TEXT NOT NULL REFERENCES staff(id),
         weekday   INTEGER NOT NULL,
         start_min INTEGER NOT NULL,
         end_min   INTEGER NOT NULL,
         PRIMARY KEY (staff_id, weekday)
       )`,
      `CREATE TABLE IF NOT EXISTS staff_day_off (
         staff_id TEXT NOT NULL REFERENCES staff(id),
         day      TEXT NOT NULL,
         reason   TEXT NOT NULL DEFAULT '',
         PRIMARY KEY (staff_id, day)
       )`,
      `CREATE TABLE IF NOT EXISTS services (
         id           TEXT PRIMARY KEY,
         salon_id     TEXT NOT NULL REFERENCES salons(id),
         name         TEXT NOT NULL,
         duration_min INTEGER NOT NULL,
         price        INTEGER NOT NULL DEFAULT 0,
         active       INTEGER NOT NULL DEFAULT 1,
         sort         INTEGER NOT NULL DEFAULT 0,
         created_at   TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS services_salon ON services(salon_id)`,
      // search — имя и телефон в нижнем регистре для поиска: LOWER() в SQLite не знает кириллицу.
      `CREATE TABLE IF NOT EXISTS clients (
         id         TEXT PRIMARY KEY,
         salon_id   TEXT NOT NULL REFERENCES salons(id),
         name       TEXT NOT NULL,
         phone      TEXT NOT NULL DEFAULT '',
         note       TEXT NOT NULL DEFAULT '',
         search     TEXT NOT NULL DEFAULT '',
         created_at TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS clients_salon_phone ON clients(salon_id, phone)`,
      `CREATE TABLE IF NOT EXISTS appointments (
         id         TEXT PRIMARY KEY,
         salon_id   TEXT NOT NULL REFERENCES salons(id),
         staff_id   TEXT NOT NULL REFERENCES staff(id),
         service_id TEXT NOT NULL REFERENCES services(id),
         client_id  TEXT NOT NULL REFERENCES clients(id),
         starts_at  TEXT NOT NULL,
         ends_at    TEXT NOT NULL,
         status     TEXT NOT NULL DEFAULT 'booked',
         price      INTEGER NOT NULL DEFAULT 0,
         note       TEXT NOT NULL DEFAULT '',
         source     TEXT NOT NULL DEFAULT 'app',
         created_by TEXT,
         created_at TEXT NOT NULL,
         updated_at TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS appts_staff_time ON appointments(staff_id, starts_at)`,
      `CREATE INDEX IF NOT EXISTS appts_salon_time ON appointments(salon_id, starts_at)`,
      // Страховка от двойной записи на уровне базы: у мастера не может быть двух живых
      // записей с одним началом. Пересечения по длительности ловит транзакция в repo.js.
      `CREATE UNIQUE INDEX IF NOT EXISTS appts_no_double
         ON appointments(staff_id, starts_at) WHERE status <> 'cancelled'`,
    ],
  },
  {
    // S4: Telegram-бот записи. slug — имя салона в ссылке; у клиента — связь с Telegram;
    // у записи — отметки отправленных напоминаний; bot_sessions — где в диалоге каждый чат.
    version: 2,
    statements: [
      `ALTER TABLE salons ADD COLUMN slug TEXT`,
      `ALTER TABLE salons ADD COLUMN reminders INTEGER NOT NULL DEFAULT 1`,
      `CREATE UNIQUE INDEX IF NOT EXISTS salons_slug ON salons(slug)`,
      `ALTER TABLE clients ADD COLUMN tg_user_id TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE clients ADD COLUMN tg_chat_id TEXT NOT NULL DEFAULT ''`,
      `CREATE INDEX IF NOT EXISTS clients_tg ON clients(salon_id, tg_user_id)`,
      `ALTER TABLE appointments ADD COLUMN reminded24 INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE appointments ADD COLUMN reminded2 INTEGER NOT NULL DEFAULT 0`,
      `CREATE TABLE IF NOT EXISTS bot_sessions (
         chat_id    TEXT PRIMARY KEY,
         salon_id   TEXT NOT NULL REFERENCES salons(id),
         tg_user_id TEXT NOT NULL DEFAULT '',
         state      TEXT NOT NULL DEFAULT 'menu',
         data       TEXT NOT NULL DEFAULT '{}',
         updated_at TEXT NOT NULL
       )`,
    ],
  },
  {
    // S5: рассылки. У клиента — день рождения, согласие на рассылки и дата последней рассылки
    // (лимит частоты). Рассылка — снимок получателей на момент создания, отправка пачками.
    version: 3,
    statements: [
      `ALTER TABLE clients ADD COLUMN birthday TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE clients ADD COLUMN marketing_ok INTEGER NOT NULL DEFAULT 1`,
      `ALTER TABLE clients ADD COLUMN last_mailing_at TEXT NOT NULL DEFAULT ''`,
      `CREATE TABLE IF NOT EXISTS mailings (
         id           TEXT PRIMARY KEY,
         salon_id     TEXT NOT NULL REFERENCES salons(id),
         title        TEXT NOT NULL,
         text         TEXT NOT NULL,
         segment      TEXT NOT NULL DEFAULT '{}',
         status       TEXT NOT NULL DEFAULT 'scheduled',
         scheduled_at TEXT NOT NULL,
         created_by   TEXT,
         created_at   TEXT NOT NULL,
         finished_at  TEXT NOT NULL DEFAULT '',
         total        INTEGER NOT NULL DEFAULT 0,
         sent         INTEGER NOT NULL DEFAULT 0,
         skipped      INTEGER NOT NULL DEFAULT 0,
         failed       INTEGER NOT NULL DEFAULT 0
       )`,
      `CREATE INDEX IF NOT EXISTS mailings_salon ON mailings(salon_id, created_at)`,
      `CREATE TABLE IF NOT EXISTS mailing_items (
         id         TEXT PRIMARY KEY,
         mailing_id TEXT NOT NULL REFERENCES mailings(id),
         client_id  TEXT NOT NULL REFERENCES clients(id),
         status     TEXT NOT NULL DEFAULT 'pending',
         reason     TEXT NOT NULL DEFAULT '',
         sent_at    TEXT NOT NULL DEFAULT ''
       )`,
      `CREATE INDEX IF NOT EXISTS mailing_items_m ON mailing_items(mailing_id, status)`,
    ],
  },
  {
    // S6: тариф салона. free — один мастер, без рассылок; pro — без ограничений.
    version: 4,
    statements: [
      `ALTER TABLE salons ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'`,
    ],
  },
  {
    // T-27: бонусные визиты. bonus_every = N — каждый N-й состоявшийся визит бесплатный (0 — выкл).
    version: 5,
    statements: [
      `ALTER TABLE salons ADD COLUMN bonus_every INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE appointments ADD COLUMN is_bonus INTEGER NOT NULL DEFAULT 0`,
    ],
  },
  {
    // T-30: оплата тарифа. plan_until — до какого момента оплачен «Про» ('' — без срока, выдан вручную).
    version: 6,
    statements: [
      `ALTER TABLE salons ADD COLUMN plan_until TEXT NOT NULL DEFAULT ''`,
      `CREATE TABLE IF NOT EXISTS orders (
         id           TEXT PRIMARY KEY,
         salon_id     TEXT NOT NULL REFERENCES salons(id),
         plan         TEXT NOT NULL DEFAULT 'pro',
         months       INTEGER NOT NULL,
         amount       INTEGER NOT NULL,
         currency     TEXT NOT NULL DEFAULT 'TJS',
         status       TEXT NOT NULL DEFAULT 'pending',
         provider     TEXT NOT NULL,
         provider_ref TEXT NOT NULL DEFAULT '',
         created_by   TEXT,
         created_at   TEXT NOT NULL,
         paid_at      TEXT NOT NULL DEFAULT ''
       )`,
      `CREATE INDEX IF NOT EXISTS orders_salon ON orders(salon_id, created_at)`,
    ],
  },
  {
    // T-31: согласие клиента на обработку данных (когда и где получено) и удаление данных по требованию.
    version: 7,
    statements: [
      `ALTER TABLE clients ADD COLUMN consent_at TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE clients ADD COLUMN consent_src TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE clients ADD COLUMN deleted_at TEXT NOT NULL DEFAULT ''`,
    ],
  },
  {
    // Тип заведения: salon | clinic. Меняет только слова в интерфейсе и боте.
    version: 8,
    statements: [
      `ALTER TABLE salons ADD COLUMN kind TEXT NOT NULL DEFAULT 'salon'`,
    ],
  },
  {
    // #30 (клиника): кабинеты как ресурс, повторный визит по услуге, снимки и фото пациента.
    version: 9,
    statements: [
      `CREATE TABLE IF NOT EXISTS rooms (
         id         TEXT PRIMARY KEY,
         salon_id   TEXT NOT NULL REFERENCES salons(id),
         name       TEXT NOT NULL,
         active     INTEGER NOT NULL DEFAULT 1,
         sort       INTEGER NOT NULL DEFAULT 0,
         created_at TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS rooms_salon ON rooms(salon_id)`,
      // Кабинет врача по умолчанию: запись к нему занимает этот кабинет. '' — без кабинета.
      `ALTER TABLE staff ADD COLUMN room_id TEXT NOT NULL DEFAULT ''`,
      `ALTER TABLE appointments ADD COLUMN room_id TEXT NOT NULL DEFAULT ''`,
      // Второй уровень защиты от двойной записи — как appts_no_double, но по кабинету.
      `CREATE UNIQUE INDEX IF NOT EXISTS appts_room_no_double
         ON appointments(room_id, starts_at) WHERE status <> 'cancelled' AND room_id <> ''`,
      `CREATE INDEX IF NOT EXISTS appts_room ON appointments(room_id, starts_at)`,
      // Через сколько месяцев после услуги позвать на повторный визит (0 — не звать) и отметка «позвали».
      `ALTER TABLE services ADD COLUMN recall_months INTEGER NOT NULL DEFAULT 0`,
      `ALTER TABLE appointments ADD COLUMN recalled INTEGER NOT NULL DEFAULT 0`,
      // Снимки и фото пациента. Картинка — base64 в TEXT: SQL общий для SQLite и PostgreSQL.
      `CREATE TABLE IF NOT EXISTS client_files (
         id         TEXT PRIMARY KEY,
         salon_id   TEXT NOT NULL REFERENCES salons(id),
         client_id  TEXT NOT NULL REFERENCES clients(id),
         kind       TEXT NOT NULL,
         note       TEXT NOT NULL DEFAULT '',
         mime       TEXT NOT NULL,
         size       INTEGER NOT NULL,
         data       TEXT NOT NULL,
         created_by TEXT,
         created_at TEXT NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS client_files_client ON client_files(client_id, created_at)`,
    ],
  },
];

/** Применяет недостающие версии. Вызывается при старте сервера и в тестах. */
export async function migrate(db) {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
                   version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL)`);
  const done = new Set((await db.all('SELECT version FROM schema_migrations')).map((r) => Number(r.version)));
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    for (const sql of m.statements) await db.exec(sql);
    await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)',
      [m.version, new Date().toISOString()]);
    console.log(`[db] миграция ${m.version} применена`);
  }
}
