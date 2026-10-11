# Поднимает версию оболочки в webapp/js/version.js: 'salon-v7' -> 'salon-v8'.
# Запускать после любой правки файлов из SHELL (sw.js), иначе у пользователя останется старая версия.
# Использование: npm run bump
$ErrorActionPreference = 'Stop'
$file = Join-Path $PSScriptRoot '..\webapp\js\version.js' | Resolve-Path
$text = Get-Content $file -Raw -Encoding UTF8
if ($text -notmatch "APP_VERSION = '([a-z0-9-]+?)-v(\d+)'") { Write-Error "Не нашёл строку вида: APP_VERSION = 'имя-vN'" }
$name = $Matches[1]; $old = [int]$Matches[2]; $new = $old + 1
$text = $text -replace "APP_VERSION = '$name-v$old'", "APP_VERSION = '$name-v$new'"
Set-Content -Path $file -Value $text -Encoding UTF8 -NoNewline
Write-Host "version.js: $name-v$old -> $name-v$new"
