// Ссылка для локальной проверки приложения клиента (Mini App) без Telegram.
// Подписывает данные запуска тестовым токеном из server/.env.local — так же, как это делает
// Telegram, — и печатает адрес, который можно открыть в браузере или в превью.
// Запуск: node scripts/tma-link.js <имя салона в ссылке> [порт=8211] [id пользователя=555000]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { signInitData } from '../server/src/tma.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [slug = 'sitora', port = '8211', userId = '555000'] = process.argv.slice(2);

let token = process.env.BOT_TOKEN || '';
if (!token) {
  try {
    const env = readFileSync(path.join(root, 'server', '.env.local'), 'utf8');
    token = /^BOT_TOKEN=(.+)$/m.exec(env)?.[1].trim() || '';
  } catch { /* файла нет — скажем ниже */ }
}
if (!token) {
  console.error('Нет BOT_TOKEN: задайте переменную или создайте server/.env.local (см. CLAUDE.md, «Ворота»).');
  process.exit(1);
}

const initData = signInitData({
  query_id: 'local-preview',
  user: { id: Number(userId), first_name: 'Тест', last_name: 'Клиент', language_code: 'ru' },
  auth_date: String(Math.floor(Date.now() / 1000)),
}, token);

// SDK Telegram читает данные запуска из #tgWebAppData — ровно так их передаёт сам Telegram.
console.log(`http://localhost:${port}/client/?salon=${encodeURIComponent(slug)}#tgWebAppData=${encodeURIComponent(initData)}&tgWebAppVersion=7.10&tgWebAppPlatform=web`);
