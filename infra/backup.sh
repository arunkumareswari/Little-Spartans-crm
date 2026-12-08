#!/usr/bin/env bash
# Nightly backup of the database and the uploads volume. Run from /opt/little-spartans by cron, e.g.
#   15 2 * * *  cd /opt/little-spartans && ./backup.sh >> backup.log 2>&1
# Keeps KEEP_DAYS days locally. Copy BACKUP_DIR off the server as well (another provider or account):
# a backup that lives only on this VPS is lost with it.
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/opt/little-spartans/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
COMPOSE="docker compose --env-file .env.prod -f docker-compose.prod.yml"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
set -a; . ./.env.prod; set +a

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

# Custom-format dump: restore with pg_restore, one table at a time if needed.
$COMPOSE exec -T postgres pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner \
  > "$BACKUP_DIR/db-$STAMP.dump"

# Check-in photos live on disk, not in the database.
docker run --rm -v little-spartans_uploads:/data:ro alpine tar -czf - -C /data . > "$BACKUP_DIR/uploads-$STAMP.tar.gz"

# A dump that pg_restore cannot list is not a backup.
$COMPOSE exec -T postgres pg_restore --list < "$BACKUP_DIR/db-$STAMP.dump" > /dev/null

find "$BACKUP_DIR" -type f \( -name 'db-*.dump' -o -name 'uploads-*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete
echo "$STAMP backup ok: $(du -h "$BACKUP_DIR/db-$STAMP.dump" | cut -f1) database, $(du -h "$BACKUP_DIR/uploads-$STAMP.tar.gz" | cut -f1) uploads"
