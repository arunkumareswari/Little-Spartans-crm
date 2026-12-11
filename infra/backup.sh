#!/usr/bin/env bash
# Nightly encrypted backup of the database and the uploads volume. Run from /opt/little-spartans by cron, e.g.
#   15 2 * * *  cd /opt/little-spartans && ./backup.sh >> backup.log 2>&1
#
# Files are encrypted with age (https://age-encryption.org) to BACKUP_AGE_RECIPIENT, a PUBLIC key set in .env.prod.
# The matching private key never goes on this server: keep it offline (password manager + paper copy).
# Without it the backups cannot be read, by an attacker or by you. Restore steps: docs/deployment.md §6.
#
# Keeps KEEP_DAYS days locally. A backup that lives only on this VPS is lost with it: set BACKUP_REMOTE in .env.prod
# to an rclone destination at another provider or account (e.g. offsite:little-spartans) and every run copies the
# encrypted files there. ALERT_WEBHOOK_URL, if set, is told when a backup or its off-site copy fails.
set -euo pipefail
umask 077

BACKUP_DIR="${BACKUP_DIR:-/opt/little-spartans/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
AGE="${AGE_BIN:-age}"
COMPOSE="docker compose --env-file .env.prod -f docker-compose.prod.yml"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
set -a; . ./.env.prod; set +a

# Posts {"text": ...} (Slack, Google Chat, Mattermost and most relays accept it). No data from the database is sent.
alert() {
  echo "$1" >&2
  [ -n "${ALERT_WEBHOOK_URL:-}" ] || return 0
  curl -fsS -m 20 -H 'Content-Type: application/json' -d "{\"text\":\"Little Spartans $(hostname): $1\"}" "$ALERT_WEBHOOK_URL" > /dev/null || echo "the alert could not be sent" >&2
}
WORK=""
trap 'code=$?; [ -z "$WORK" ] || rm -rf "$WORK"; [ "$code" -eq 0 ] || alert "backup FAILED (exit $code), see backup.log"' EXIT

if [ -z "${BACKUP_AGE_RECIPIENT:-}" ]; then
  echo "BACKUP_AGE_RECIPIENT is not set in .env.prod: refusing to write an unencrypted backup" >&2
  exit 1
fi
command -v "$AGE" >/dev/null || { echo "age is not installed (apt install age)" >&2; exit 1; }

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
WORK="$(mktemp -d "$BACKUP_DIR/.work.XXXXXX")"

# Custom-format dump: restore with pg_restore, one table at a time if needed.
$COMPOSE exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner > "$WORK/db.dump"
# A dump that pg_restore cannot list is not a backup. Checked before encryption, because this server cannot decrypt.
$COMPOSE exec -T postgres pg_restore --list < "$WORK/db.dump" > /dev/null

# Check-in photos live on disk, not in the database.
docker run --rm -v little-spartans_uploads:/data:ro alpine tar -czf - -C /data . > "$WORK/uploads.tar.gz"

"$AGE" -r "$BACKUP_AGE_RECIPIENT" -o "$BACKUP_DIR/db-$STAMP.dump.age" "$WORK/db.dump"
"$AGE" -r "$BACKUP_AGE_RECIPIENT" -o "$BACKUP_DIR/uploads-$STAMP.tar.gz.age" "$WORK/uploads.tar.gz"
# The plain copies in $WORK are removed by the trap.

find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.dump.age' -o -name 'uploads-*.tar.gz.age' \) -mtime +"$KEEP_DAYS" -delete
echo "$STAMP backup ok (encrypted): $(du -h "$BACKUP_DIR/db-$STAMP.dump.age" | cut -f1) database, $(du -h "$BACKUP_DIR/uploads-$STAMP.tar.gz.age" | cut -f1) uploads"

# Off-site copy. A failure is reported but does not fail the run: the local backup above is complete, and a deploy
# (which takes a backup first) must not stop because the other provider is down.
if [ -z "${BACKUP_REMOTE:-}" ]; then
  echo "warning: BACKUP_REMOTE is not set, this backup exists only on this server" >&2
elif ! command -v "${RCLONE_BIN:-rclone}" >/dev/null; then
  alert "off-site copy FAILED: rclone is not installed"
elif "${RCLONE_BIN:-rclone}" copy "$BACKUP_DIR" "$BACKUP_REMOTE" --include '*.age' --max-depth 1; then
  echo "$STAMP off-site copy ok"
else
  alert "off-site copy FAILED, see backup.log"
fi
