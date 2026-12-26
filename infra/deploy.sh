#!/usr/bin/env bash
# One command to install or update Little Spartans on a single Ubuntu server.
#
#   sudo ./infra/deploy.sh                    first run: asks for the domain and the first admin
#   git pull && sudo ./infra/deploy.sh        later: builds the new code and restarts (migrations run by themselves)
#
# Safe to run again: settings and secrets in .env.prod are written once and never overwritten.
# Optional environment: DOMAIN, ADMIN_EMAIL, ADMIN_PASSWORD, APP_DIR (default /opt/little-spartans),
# SKIP_SETUP=1 (do not install packages or touch the firewall).
# Behind a proxy that already gives the site its own https address (a sandbox with published ports): DOMAIN=:80
# makes Caddy serve plain HTTP on port 80, and PUBLIC_URL=https://that-address tells the app its own address
# (set it on any run, also later when the address is known). HTTP_PORT=8080 publishes Caddy on that host port
# instead of 80 (a host that only allows ports above 1023). ADMIN_PASSWORD_FILE=<path>: make a random admin
# password and write it to that file instead of typing one.
# BEHIND_PROXY=1 (with DOMAIN=:80, PUBLIC_URL and HTTP_PORT): another proxy on this server owns 80 and 443 and reaches
# the app as "crm-web" on the Docker network "web".
set -euo pipefail

SRC="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="${APP_DIR:-/opt/little-spartans}"
SKIP_SETUP="${SKIP_SETUP:-0}"

step() { printf '\n==> %s\n' "$1"; }
die() { printf 'ERROR: %s\n' "$1" >&2; exit 1; }
secret() { openssl rand "$@" | tr -d '\r\n'; }
dc() {
  local extra=()
  [ "$(setting BEHIND_PROXY)" = 1 ] && extra=(-f docker-compose.behind-proxy.yml)
  docker compose --env-file .env.prod -f docker-compose.prod.yml "${extra[@]}" "$@"
}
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
cp "$SRC"/infra/{docker-compose.prod.yml,docker-compose.behind-proxy.yml,db-roles.sh,jobs.sh,backup.sh} "$APP_DIR"/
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
  [[ "$DOMAIN" =~ ^(:[0-9]+|[A-Za-z0-9.-]+)$ ]] || die "that is not a domain name or a :port: $DOMAIN"
  site_url="https://$DOMAIN"
  [[ "$DOMAIN" == :* ]] && site_url="${PUBLIC_URL:-http://127.0.0.1}"
  db_password="$(secret -hex 32)"
  app_password="$(secret -hex 32)"
  (
    umask 077
    sed -e "s|^DOMAIN=.*|DOMAIN=$DOMAIN|" \
      -e "s|https://app.example.com|${site_url%/}|g" \
      -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$db_password|" \
      -e "s|<POSTGRES_PASSWORD>|$db_password|" \
      -e "s|<LS_APP_DB_PASSWORD>|$app_password|" \
      -e "s|^LS_APP_DB_PASSWORD=.*|LS_APP_DB_PASSWORD=$app_password|" \
      -e "s|^AUTH_SECRET=.*|AUTH_SECRET=$(secret -base64 48)|" \
      -e "s|^FIELD_ENCRYPTION_KEY=.*|FIELD_ENCRYPTION_KEY=$(secret -base64 32)|" \
      -e "s|^MFA_REQUIRED_ROLES=.*|MFA_REQUIRED_ROLES=|" \
      "$SRC"/infra/.env.prod.example > .env.prod
  )
fi
chmod 600 .env.prod
env_changed=0
if [ -n "${PUBLIC_URL:-}" ]; then
  public="${PUBLIC_URL%/}"
  if [ "$(setting WEB_ORIGINS)" != "$public" ] || [ "$(setting APP_BASE_URL)" != "$public" ]; then
    sed -i -e "s|^WEB_ORIGINS=.*|WEB_ORIGINS=$public|" -e "s|^APP_BASE_URL=.*|APP_BASE_URL=$public|" .env.prod
    env_changed=1
    echo "Settings: the app address is now $public"
  fi
fi
if [ -n "${HTTP_PORT:-}" ] && [ "$(setting HTTP_PORT)" != "$HTTP_PORT" ]; then
  sed -i '/^HTTP_PORT=/d' .env.prod
  echo "HTTP_PORT=$HTTP_PORT" >> .env.prod
  env_changed=1
  echo "Settings: the web port on this host is now $HTTP_PORT"
fi
if [ -n "${BEHIND_PROXY:-}" ] && [ "$(setting BEHIND_PROXY)" != "$BEHIND_PROXY" ]; then
  sed -i '/^BEHIND_PROXY=/d' .env.prod
  echo "BEHIND_PROXY=$BEHIND_PROXY" >> .env.prod
  env_changed=1
fi
if [ "$(setting BEHIND_PROXY)" = 1 ]; then
  docker network inspect web >/dev/null 2>&1 || docker network create web >/dev/null
fi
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
recreate=""
[ "$env_changed" = 1 ] && recreate="--force-recreate"
dc up -d --wait --remove-orphans $recreate || { dc logs --tail 40 api-migrate db-roles api web; die "the stack did not start (log above)"; }

# New permissions come with new code, so every update applies them (the first install does it below, with the admin).
step "Permissions and rate card"
dc run --rm -T api-migrate npx tsx prisma/seed.ts --update

admins="$(dc exec -T postgres psql -U "$(setting POSTGRES_USER)" -d "$(setting POSTGRES_DB)" -tAc "select count(*) from user_roles where role = 'ADMIN'" | tr -d '[:space:]')"
if [ "$admins" = 0 ]; then
  step "First admin account"
  [ -n "${ADMIN_EMAIL:-}" ] || read -rp "Admin email: " ADMIN_EMAIL
  ADMIN_PASSWORD="${ADMIN_PASSWORD:-}"
  if [ -z "$ADMIN_PASSWORD" ] && [ -n "${ADMIN_PASSWORD_FILE:-}" ]; then
    ADMIN_PASSWORD="$(secret -base64 15 | tr '/+' 'AB')"
    (umask 077; printf '%s\n' "$ADMIN_PASSWORD" > "$ADMIN_PASSWORD_FILE")
    echo "Admin password written to $ADMIN_PASSWORD_FILE"
  fi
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
health_url="https://$DOMAIN"
[[ "$DOMAIN" == :* ]] && health_url="http://127.0.0.1:$(setting HTTP_PORT || true)"
[ "$health_url" = "http://127.0.0.1:" ] && health_url="http://127.0.0.1:80"
# The first start also waits for the HTTPS certificate.
for attempt in $(seq 1 30); do
  if curl -fsS $insecure -m 10 "$health_url/api/v1/health" 2>/dev/null; then
    printf '\n\nReady: %s\n' "${PUBLIC_URL:-$health_url}"
    exit 0
  fi
  sleep 4
done
die "the app is running but $health_url does not answer: check that the domain points to this server and ports 80 and 443 are open. Log: cd $APP_DIR && IMAGE_TAG=$tag docker compose --env-file .env.prod -f docker-compose.prod.yml logs web"
