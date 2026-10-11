// Проверка синтаксиса всех JS-файлов приложения без браузера: node --check на каждый.
// Запуск: npm run check (локально и в CI).
import { execFileSync } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dirs = ['contracts', 'webapp/js', 'webapp/js/pages', 'webapp/client', 'server/src', 'server/src/routes'];
const files = [path.join(root, 'webapp/sw.js')];
for (const d of dirs) {
  for (const f of readdirSync(path.join(root, d))) {
    const p = path.join(root, d, f);
    if (f.endsWith('.js') && statSync(p).isFile()) files.push(p);
  }
}
let bad = 0;
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
  catch (e) { bad++; console.error(`✗ ${path.relative(root, f)}\n${e.stderr}`); }
}
console.log(`${files.length - bad}/${files.length} файлов — синтаксис в порядке`);
process.exit(bad ? 1 : 0);
