#!/bin/sh
# R2-02: run by the one-shot `db-roles` service after `api-migrate`, as the database owner.
# Sets the password of the least-privilege role ls_app (the migration creates the role without one)
# from LS_APP_DB_PASSWORD, then checks that the API's DATABASE_URL logs in as ls_app and not as a superuser.
# Runs on every deploy, so changing LS_APP_DB_PASSWORD (and the DATABASE_URL line) and redeploying rotates it.
set -eu
: "${LS_APP_DB_PASSWORD:?LS_APP_DB_PASSWORD is not set in .env.prod}"
: "${APP_DATABASE_URL:?DATABASE_URL is not set in .env.prod}"
if [ "${#LS_APP_DB_PASSWORD}" -lt 24 ]; then
  echo "LS_APP_DB_PASSWORD must be at least 24 characters (openssl rand -hex 32)" >&2
  exit 1
fi

# \getenv keeps the password out of the command line and out of this script.
psql -v ON_ERROR_STOP=1 -q <<'SQL'
\getenv app_password LS_APP_DB_PASSWORD
ALTER ROLE ls_app WITH LOGIN PASSWORD :'app_password';
SQL

# libpq does not know Prisma's ?schema=... parameter: check the URL without its query string.
role=$(psql "${APP_DATABASE_URL%%\?*}" -v ON_ERROR_STOP=1 -tA -c "SELECT current_user || ':' || rolsuper FROM pg_roles WHERE rolname = current_user")
if [ "$role" != "ls_app:false" ]; then
  echo "DATABASE_URL must connect as ls_app (got: ${role%%:*}). The owner URL belongs in MIGRATE_DATABASE_URL." >&2
  exit 1
fi
echo "ls_app password set; the API's DATABASE_URL connects as ls_app"
