#!/usr/bin/env bash
# Отвечает ли сервис и видит ли он базу. Использование: scripts/uptime.sh <адрес сервиса>
# Сон бесплатного сервера — не падение: на пробуждение даём до 90 секунд, попыток три.
set -u
url="$1/api/health?deep=1"
for i in 1 2 3; do
  body=$(curl -sS --max-time "${WAIT:-90}" "$url" 2>&1)
  echo "попытка $i: ${body:0:200}"
  case "$body" in *'"ok":true'*'"db":"postgres"'*) exit 0 ;; esac
  [ "$i" -lt 3 ] && sleep "${PAUSE:-15}"
done
echo "::error::Запись в салон не отвечает или не видит базу"
exit 1
