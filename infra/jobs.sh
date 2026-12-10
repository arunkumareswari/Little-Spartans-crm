#!/usr/bin/env bash
# Daily jobs until the scheduler (pg-boss) exists. Run from /opt/little-spartans by cron, e.g.
#   30 0 * * *  cd /opt/little-spartans && ./jobs.sh >> jobs.log 2>&1
# All jobs are safe to run any number of times.
#  - sessions: extends every active batch's class sessions to the 56-day horizon (S-26). Without it the
#    calendar, attendance and coach assignment run out of future sessions.
#  - leads: open enquiries with no response for 30 days become Lost (L-06).
#  - purge-auth: deletes sign-in sessions and one-time tokens that expired, or were revoked or used, over
#    30 days ago (F-10). Active rows are never touched.
#  - purge-idempotency: deletes Idempotency-Key rows older than 48 hours (F-11).
set -euo pipefail
COMPOSE="docker compose --env-file .env.prod -f docker-compose.prod.yml"
export IMAGE_TAG="$(cat .image-tag)"
echo "$(date -u +%FT%TZ) jobs start"
$COMPOSE run --rm --no-deps api node dist/jobs/generate-sessions.js
$COMPOSE run --rm --no-deps api node dist/jobs/age-leads.js
$COMPOSE run --rm --no-deps api node dist/jobs/purge-auth.js
$COMPOSE run --rm --no-deps api node dist/jobs/purge-idempotency.js
echo "$(date -u +%FT%TZ) jobs done"
