#!/usr/bin/env bash
# Переносит записи, появившиеся в старой базе (Vercel/Neon) после SINCE,
# в базу на сервере. Только добавляет недостающие строки и обновляет те,
# что в старой базе новее. Адреса Vercel Blob заменяются на /files/.
# В лог идут только числа (репозиторий публичный).
#
#   db-carry.sh SOURCE_URL TARGET_URL "2026-12-07 14:30" check|carry
set -euo pipefail
SRC="$1"; DST="$2"; SINCE="$(printf '%s' "$3" | tr -cd '0-9: -')"; MODE="$4"
[ -n "$SINCE" ] || { echo "Нет времени"; exit 1; }

# Порядок важен: сначала то, на что ссылаются.
TABLES="User Product Request RequestFile RequestMaterialLine ManagerNote CuttingWorkflow ProductionPlan Order OrderItem Notification SiteSetting"

SQL=carry.sql
: > "$SQL"
echo '\set ON_ERROR_STOP 1' >> "$SQL"
echo 'begin;' >> "$SQL"
TOTAL=0
for T in $TABLES; do
  # Столбцы, которые есть в обеих базах.
  psql "$SRC" -tA -c "select column_name from information_schema.columns where table_schema='public' and table_name='$T' order by ordinal_position" > src-cols.txt
  [ -s src-cols.txt ] || continue
  psql "$DST" -tA -F '|' -c "select column_name, data_type from information_schema.columns where table_schema='public' and table_name='$T' order by ordinal_position" > dst-cols.txt
  grep -qx 'id' src-cols.txt || continue
  COLS=""; TEXTCOLS=""; HAS_UPD=0; HAS_CRT=0
  while IFS='|' read -r c t; do
    grep -qx "$c" src-cols.txt || continue
    COLS="$COLS${COLS:+,}\"$c\""
    case "$t" in text|"character varying") TEXTCOLS="$TEXTCOLS $c:t";; json|jsonb) TEXTCOLS="$TEXTCOLS $c:$t";; esac
    [ "$c" = updatedAt ] && HAS_UPD=1
    [ "$c" = createdAt ] && HAS_CRT=1
  done < dst-cols.txt
  COND=""
  [ "$HAS_CRT" = 1 ] && COND="\"createdAt\" >= '$SINCE'"
  [ "$HAS_UPD" = 1 ] && COND="$COND${COND:+ or }\"updatedAt\" >= '$SINCE'"
  [ -n "$COND" ] || continue
  psql "$SRC" -v ON_ERROR_STOP=1 -q -c "\\copy (select $COLS from public.\"$T\" where $COND) to '$T.csv' csv"
  N=$(wc -l < "$T.csv" | tr -d ' ')
  # Строки со многострочным текстом дают больше строк файла, это не страшно:
  # число только для лога.
  [ -s "$T.csv" ] || continue
  TOTAL=$((TOTAL + N))
  {
    echo "create temp table \"t_$T\" (like public.\"$T\" including defaults) on commit drop;"
    echo "\\copy \"t_$T\"($COLS) from '$T.csv' csv"
    for ct in $TEXTCOLS; do
      c="${ct%%:*}"; t="${ct#*:}"
      if [ "$t" = t ]; then
        echo "update \"t_$T\" set \"$c\" = regexp_replace(\"$c\", 'https://[a-z0-9]+\\.public\\.blob\\.vercel-storage\\.com/', '/files/', 'g') where \"$c\" like '%.public.blob.vercel-storage.com/%';"
      else
        echo "update \"t_$T\" set \"$c\" = regexp_replace(\"$c\"::text, 'https://[a-z0-9]+\\.public\\.blob\\.vercel-storage\\.com/', '/files/', 'g')::$t where \"$c\"::text like '%.public.blob.vercel-storage.com/%';"
      fi
    done
    if [ "$T" = Request ]; then
      # Номер мог уже занять новый заказ на сервере.
      echo "update \"t_Request\" r set number = r.number || '-В' where r.number is not null and exists (select 1 from public.\"Request\" q where q.number = r.number and q.id <> r.id);"
    fi
    echo "with ins as (insert into public.\"$T\"($COLS) select $COLS from \"t_$T\" on conflict do nothing returning 1) select '$T: добавлено ' || count(*) from ins;"
    if [ "$HAS_UPD" = 1 ]; then
      echo "with upd as (update public.\"$T\" d set ($COLS) = (select $COLS from \"t_$T\" s where s.id = d.id) where d.id in (select s.id from \"t_$T\" s where s.\"updatedAt\" > d.\"updatedAt\") returning 1) select '$T: обновлено ' || count(*) from upd;"
    fi
  } >> "$SQL"
done

if [ "$TOTAL" = 0 ]; then
  echo "Переносить нечего."
  exit 0
fi
if [ "$MODE" = carry ]; then echo 'commit;' >> "$SQL"; else echo 'rollback;' >> "$SQL"; fi
psql "$DST" -tA -q -f "$SQL" | grep -v '^$'
[ "$MODE" = carry ] && echo "Перенесено." || echo "Проверка: ничего не изменено."
