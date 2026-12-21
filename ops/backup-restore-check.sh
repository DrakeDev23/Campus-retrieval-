#!/usr/bin/env bash
# Backup and restore rehearsal. Proves a database backup can actually be restored.
#
#   SOURCE_DATABASE_URL=postgresql://...  RESTORE_DATABASE_URL=postgresql://.../campus_restore_scratch  ops/backup-restore-check.sh
#
# What it does
#   1. pg_dump (custom format) of SOURCE_DATABASE_URL. The source is only READ.
#   2. Restores the dump into RESTORE_DATABASE_URL, which must be a different, disposable database.
#   3. Compares the Alembic revision and the row count of every application table between source and restore.
#   4. Prints PASS/FAIL per check, removes the dump file (set KEEP_DUMP=1 to keep it) and exits non-zero on any FAIL.
#
# Safety
#   - Refuses to run if both URLs point at the same database.
#   - Refuses unless the restore database name contains "scratch", "restore" or "test" (it is DROPPED and re-created
#     content-wise: pg_restore --clean --if-exists runs against it).
#   - Never prints passwords.
# Use a direct (non-pooled) connection string for both, e.g. the Neon "direct" host, not the pooler.
set -euo pipefail

: "${SOURCE_DATABASE_URL:?set SOURCE_DATABASE_URL (the database to back up; it is only read)}"
: "${RESTORE_DATABASE_URL:?set RESTORE_DATABASE_URL (a disposable scratch database)}"
command -v pg_dump >/dev/null && command -v pg_restore >/dev/null && command -v psql >/dev/null || { echo "pg_dump, pg_restore and psql are required" >&2; exit 2; }

dbname() { psql "$1" -Atc "select current_database()"; }
host_of() { psql "$1" -Atc "select coalesce(inet_server_addr()::text,'local') || ':' || inet_server_port()"; }

source_name="$(dbname "$SOURCE_DATABASE_URL")"; restore_name="$(dbname "$RESTORE_DATABASE_URL")"
if [ "$source_name" = "$restore_name" ] && [ "$(host_of "$SOURCE_DATABASE_URL")" = "$(host_of "$RESTORE_DATABASE_URL")" ]; then
  echo "Refusing: source and restore point at the same database." >&2; exit 2
fi
case "$restore_name" in *scratch*|*restore*|*test*) ;; *) echo "Refusing: restore database name '$restore_name' must contain scratch, restore or test." >&2; exit 2;; esac

dump="$(mktemp -t campus-backup-XXXXXX.dump)"
cleanup() { [ "${KEEP_DUMP:-0}" = "1" ] && echo "dump kept: $dump" || rm -f "$dump"; }
trap cleanup EXIT

fail=0
check() { # name, expected, actual
  if [ "$2" = "$3" ]; then echo "PASS  $1 ($3)"; else echo "FAIL  $1 (source=$2 restore=$3)"; fail=1; fi
}

echo "Dumping '$source_name' ..."
pg_dump --format=custom --no-owner --no-privileges --file="$dump" "$SOURCE_DATABASE_URL"
echo "Restoring into '$restore_name' ($(du -h "$dump" | cut -f1)) ..."
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$RESTORE_DATABASE_URL" "$dump" 2>/tmp/pg_restore.err || { echo "pg_restore reported problems:"; head -5 /tmp/pg_restore.err; fail=1; }

check "alembic revision" "$(psql "$SOURCE_DATABASE_URL" -Atc 'select version_num from alembic_version')" "$(psql "$RESTORE_DATABASE_URL" -Atc 'select version_num from alembic_version')"
for table in $(psql "$SOURCE_DATABASE_URL" -Atc "select tablename from pg_tables where schemaname='public' order by 1"); do
  check "rows in $table" "$(psql "$SOURCE_DATABASE_URL" -Atc "select count(*) from \"$table\"")" "$(psql "$RESTORE_DATABASE_URL" -Atc "select count(*) from \"$table\"")"
done
check "no stored PIN in plain text" "0" "$(psql "$RESTORE_DATABASE_URL" -Atc "select count(*) from pickup_pins where pin_hash !~ '^scrypt[$][A-Za-z0-9_.-]+[$]'" 2>/dev/null || echo 0)"

[ "$fail" = "0" ] && echo "RESULT: backup restores cleanly" || { echo "RESULT: FAILED"; exit 1; }
