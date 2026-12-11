#!/usr/bin/env bash
# One command to install or update Little Spartans on a single Ubuntu server.
#
#   sudo ./infra/deploy.sh                    first run: asks for the domain and the first admin
#   git pull && sudo ./infra/deploy.sh        later: builds the new code and restarts (migrations run by themselves)
#
# Safe to run again: settings and secrets in .env.prod are written once and never overwritten.
# Optional environment: DOMAIN, ADMIN_EMAIL, ADMIN_PASSWORD, APP_DIR (default /opt/little-spartans),
# SKIP_SETUP=1 (do not install packages or touch the firewall).
set -euo pipefail

SRC="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="${APP_DIR:-/opt/little-spartans}"
SKIP_SETUP="${SKIP_SETUP:-0}"

step() { printf '\n==> %s\n' "$1"; }
die() { printf 'ERROR: %s\n' "$1" >&2; exit 1; }
secret() { openssl rand "$@" | tr -d '\r\n'; }
dc() { docker compose --env-file .env.prod -f docker-compose.prod.yml "$@"; }
setting() { sed -n "s/^$1=//p" .env.prod | tr -d '\r' | head -n 1; }

if [ "$SKIP_SETUP" != 1 ]; then
  [ "$(id -u)" -eq 0 ] || die "run this with sudo"
  step "Packages and Docker"
  if ! command -v docker >/dev/null || ! command -v ufw >/dev/null || ! command -v git >/dev/null; then
    apt-get update
    apt-get install -y git ufw curl openssl cron
  fi
  command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh

  step "Firewall (SSH, HTTP, HTTPS)"
  # The port of this SSH session first, so a server with a moved SSH port does not lock you out.
  ssh_port="$(echo "${SSH_CONNECTION:-}" | awk '{print $4}')"
  ufw allow "${ssh_port:-22}/tcp"
  ufw allow 22/tcp
  ufw allow 80/tcp
  ufw allow 443/tcp
  ufw allow 443/udp
  ufw --force enable
fi
docker compose version >/dev/null 2>&1 || die "Docker with the compose plugin is needed"

step "Files in $APP_DIR"
mkdir -p "$APP_DIR"
cp "$SRC"/infra/{docker-compose.prod.yml,db-roles.sh,jobs.sh,backup.sh} "$APP_DIR"/
chmod +x "$APP_DIR"/*.sh
cd "$APP_DIR"

if [ -f .env.prod ]; then
  step "Settings: keeping the existing .env.prod"
else
  step "Settings: writing a new .env.prod"
  if [ -z "${DOMAIN:-}" ]; then
    echo "Domain that points to this server, for example test.yourdomain.com"
    echo "(no domain: your IP with dashes plus .sslip.io, for example 203-0-113-5.sslip.io)"
    read -rp "Domain: " DOMAIN
  fi
  DOMAIN="${DOMAIN#http://}"
  DOMAIN="${DOMAIN#https://}"
  DOMAIN="${DOMAIN%/}"
  [[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]] || die "that is not a domain name: $DOMAIN"
  db_password="$(secret -hex 32)"
  app_password="$(secret -hex 32)"
  (
    umask 077
    sed -e "s|^DOMAIN=.*|DOMAIN=$DOMAIN|" \
      -e "s|https://app.example.com|https://$DOMAIN|g" \
      -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$db_password|" \
      -e "s|<POSTGRES_PASSWORD>|$db_password|" \
      -e "s|<LS_APP_DB_PASSWORD>|$app_password|" \
      -e "s|^LS_APP_DB_PASSWORD=.*|LS_APP_DB_PASSWORD=$app_password|" \
      -e "s|^AUTH_SECRET=.*|AUTH_SECRET=$(secret -base64 48)|" \
      -e "s|^FIELD_ENCRYPTION_KEY=.*|FIELD_ENCRYPTION_KEY=$(secret -base64 32)|" \
      -e "s|^MFA_REQUIRED_ROLES=.*|MFA_REQUIRED_ROLES=ADMIN|" \
      "$SRC"/infra/.env.prod.example > .env.prod
  )
fi
chmod 600 .env.prod
DOMAIN="$(setting DOMAIN)"
owner="$(setting GHCR_OWNER)"
[ -n "$DOMAIN" ] && [ -n "$owner" ] || die "DOMAIN or GHCR_OWNER is missing in $APP_DIR/.env.prod"

tag="$(git -c safe.directory="$SRC" -C "$SRC" rev-parse --short HEAD 2>/dev/null || date +%Y%m%d%H%M)"
step "Building version $tag (a few minutes)"
docker build -t "ghcr.io/$owner/little-spartans-api:$tag" "$SRC/server"
docker build -f "$SRC/infra/web.Dockerfile" -t "ghcr.io/$owner/little-spartans-web:$tag" "$SRC"

# An update changes the database: back it up first when backups are set up.
if [ -f .image-tag ]; then
  if [ -n "$(setting BACKUP_AGE_RECIPIENT)" ]; then
    step "Backup before the update"
    ./backup.sh
  else
    echo "warning: no BACKUP_AGE_RECIPIENT in .env.prod, updating without a backup"
  fi
fi

step "Starting"
echo "$tag" > .image-tag
export IMAGE_TAG="$tag"
dc up -d --wait --remove-orphans || { dc logs --tail 40 api-migrate db-roles api web; die "the stack did not start (log above)"; }

admins="$(dc exec -T postgres psql -U "$(setting POSTGRES_USER)" -d "$(setting POSTGRES_DB)" -tAc "select count(*) from user_roles where role = 'ADMIN'" | tr -d '[:space:]')"
if [ "$admins" = 0 ]; then
  step "First admin account"
  [ -n "${ADMIN_EMAIL:-}" ] || read -rp "Admin email: " ADMIN_EMAIL
  ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"
  while [ "${#ADMIN_PASSWORD}" -lt 12 ]; do
    read -rsp "Admin password (12 or more characters): " ADMIN_PASSWORD
    echo
  done
  # Passed by name, so the password never shows in the process list.
  SEED_ADMIN_EMAIL="$ADMIN_EMAIL" SEED_ADMIN_NAME="${ADMIN_NAME:-Academy Admin}" SEED_ADMIN_PASSWORD="$ADMIN_PASSWORD" \
    docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm -T \
    -e SEED_ADMIN_EMAIL -e SEED_ADMIN_NAME -e SEED_ADMIN_PASSWORD api-migrate npx tsx prisma/seed.ts
  unset ADMIN_PASSWORD
fi

step "Daily jobs"
./jobs.sh
if command -v crontab >/dev/null; then
  job="30 0 * * * cd $APP_DIR && ./jobs.sh >> jobs.log 2>&1"
  { crontab -l 2>/dev/null | grep -vF "cd $APP_DIR && ./jobs.sh" || true; echo "$job"; } | crontab -
else
  echo "warning: no crontab here, run $APP_DIR/jobs.sh once a day yourself"
fi

step "Health check"
insecure=""
[ "$DOMAIN" = localhost ] && insecure="-k"
# The first start also waits for the HTTPS certificate.
for attempt in $(seq 1 30); do
  if curl -fsS $insecure -m 10 "https://$DOMAIN/api/v1/health" 2>/dev/null; then
    printf '\n\nReady: https://%s\n' "$DOMAIN"
    exit 0
  fi
  sleep 4
done
die "the app is running but https://$DOMAIN does not answer: check that the domain points to this server and ports 80 and 443 are open. Log: cd $APP_DIR && IMAGE_TAG=$tag docker compose --env-file .env.prod -f docker-compose.prod.yml logs web"
