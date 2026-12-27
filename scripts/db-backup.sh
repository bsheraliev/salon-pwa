#!/usr/bin/env bash
# Копия базы с проверкой: снять → зашифровать → расшифровать → восстановить в чистый Postgres → сверить строки.
# Копия, из которой ни разу не восстанавливали, не считается. Запускает .github/workflows/backup.yml. Нужны Docker и gpg.
#
# Вход: DB_URL — строка подключения; BACKUP_PASSPHRASE — пароль архива (не короче 16 знаков); NAME — начало имени файла.
# Выход: backup/<NAME>-<дата>.dump.gpg. Незашифрованный файл не остаётся.
# В журнал — только число таблиц: ни строк подключения, ни содержимого.
set -euo pipefail
export LC_ALL=C

fail() { echo "::error title=Копии базы нет::$1"; exit 1; }
[ -n "${DB_URL:-}" ] || fail "Не задан секрет со строкой подключения к базе (Settings → Secrets and variables → Actions)."
[ "${#BACKUP_PASSPHRASE}" -ge 16 ] 2>/dev/null || fail "Не задан секрет BACKUP_PASSPHRASE (не короче 16 знаков). Без шифрования копия не сохраняется."
export DB_URL

IMG="${PG_IMAGE:-postgres:18-alpine}"   # читает базы своей версии и всех более старых
CT="db-backup-check"
WORK="$(mktemp -d)"
OUT="backup/${NAME:-db}-$(date -u +%Y-%m-%d_%H%M).dump.gpg"
mkdir -p backup
cleanup() { docker rm -f "$CT" >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

COUNT_SQL="SELECT format('%I.%I', schemaname, tablename) || ' ' ||
  (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', schemaname, tablename), false, true, '')))[1]::text
FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') AND schemaname NOT LIKE 'pg_temp%'
ORDER BY format('%I.%I', schemaname, tablename) COLLATE \"C\";"

docker run -d --name "$CT" -e POSTGRES_PASSWORD=check "$IMG" >/dev/null
for _ in $(seq 1 60); do docker exec "$CT" pg_isready -h 127.0.0.1 -U postgres -q && break; sleep 1; done
docker exec "$CT" createdb -U postgres restored || fail "Проверочная база не запустилась."
src_count() { docker exec -i -e DB_URL "$CT" sh -c 'exec psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -At' <<<"$COUNT_SQL"; }

for attempt in 1 2 3; do
  src_count > "$WORK/before" || fail "Не удалось подключиться к базе: проверьте секрет со строкой подключения."
  docker exec -e DB_URL "$CT" sh -c 'exec pg_dump "$DB_URL" -Fc --no-owner --no-privileges' > "$WORK/dump" || fail "pg_dump завершился с ошибкой."
  src_count > "$WORK/after"
  cmp -s "$WORK/before" "$WORK/after" && break
  [ "$attempt" -lt 3 ] || fail "Данные менялись во время каждой из трёх попыток. Запустите ещё раз."
done
tables=$(wc -l < "$WORK/before")
[ "$tables" -ge "${MIN_TABLES:-5}" ] || fail "В базе только $tables таблиц: похоже, указана не та база."

gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 \
  --output "$WORK/out.gpg" "$WORK/dump" 3<<<"$BACKUP_PASSPHRASE"
rm -f "$WORK/dump"
gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --output "$WORK/again" --decrypt "$WORK/out.gpg" 3<<<"$BACKUP_PASSPHRASE" \
  || fail "Архив не расшифровывается."

docker exec -i "$CT" pg_restore -U postgres -d restored --no-owner --no-privileges --exit-on-error < "$WORK/again" \
  || fail "Копия не восстанавливается в чистую базу."
docker exec -i "$CT" psql -U postgres -d restored -X -q -v ON_ERROR_STOP=1 -At <<<"$COUNT_SQL" > "$WORK/restored"
if ! cmp -s "$WORK/before" "$WORK/restored"; then
  echo "Расходятся таблицы:"; comm -3 "$WORK/before" "$WORK/restored" | awk '{print $1}' | sort -u
  fail "После восстановления таблицы или число строк не совпали с исходными."
fi

mv "$WORK/out.gpg" "$OUT"
echo "Готово: таблиц $tables, строки после восстановления совпали, файл $OUT ($(du -h "$OUT" | cut -f1))."
[ -z "${GITHUB_STEP_SUMMARY:-}" ] || echo "✅ Копия снята, зашифрована и проверена восстановлением. Таблиц: $tables." >> "$GITHUB_STEP_SUMMARY"
