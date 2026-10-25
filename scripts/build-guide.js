// Собирает webapp/guide.html (страница внутри приложения) из docs/guide.html (исходник, он же
// публикуется как страница-проводник). Исходник без <!doctype>/<head>: его шапку (title, meta, шрифты)
// переносим в <head>, остальное — в <body>, плюс ссылка «← В приложение».
// Запуск: npm run guide. Править только docs/guide.html, потом пересобрать и поднять версию (npm run bump).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = readFileSync(path.join(root, 'docs', 'guide.html'), 'utf8');
const cut = src.indexOf('<style>');
if (cut < 0) throw new Error('docs/guide.html: не найден <style>');
const headPart = src.slice(0, cut).trim();
const bodyPart = src.slice(cut).trim();

const out = `<!doctype html>
<!-- Сгенерировано scripts/build-guide.js из docs/guide.html — вручную не править. -->
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#120a0e">
<link rel="icon" href="icons/icon-192.png">
${headPart}
<style>html{color-scheme:light}body{margin:0;font:14px system-ui,sans-serif}img{max-width:100%}[hidden]{display:none!important}</style>
</head>
<body>
<a class="backapp" id="backapp" href="./">← В приложение</a>
<style>.backapp{display:inline-block;margin:14px max(16px,env(safe-area-inset-left,0px)) 0;font:600 14px var(--font-body);color:var(--accent);text-decoration:none;padding:8px 0}.backapp:focus-visible{outline:2px solid var(--accent);outline-offset:2px}</style>
<script>if(window.self!==window.top)document.getElementById("backapp").hidden=true;</script>
${bodyPart}
</body>
</html>
`;
writeFileSync(path.join(root, 'webapp', 'guide.html'), out.replace(/\r\n/g, '\n'));
console.log('webapp/guide.html собран из docs/guide.html');
