# Deployment runbook and production checklist (VPS, Docker Compose, Caddy)

**Status: not yet run on a real server.** Checked locally on 2026-12-08: `docker compose config`, `caddy validate`,
`bash -n infra/backup.sh`. Image builds not yet checked. Do the first deploy on a throw-away or staging VPS before real users.

Decision (2026-12-08, owner): everything runs on one VPS. Caddy serves the web app and proxies `/api` to the API, so the
browser sees one origin (the web app calls same-origin `/api/v1` with a cookie session). `vercel.json` in the repo is
not used for production.

## What runs where
```
GitHub ──build──▶ ghcr.io (api + web images, tagged with the commit)
                └─deploy─▶ VPS /opt/little-spartans  (Ubuntu LTS, India region)
                              ├─ postgres     (volume pgdata)
                              ├─ api-migrate  (prisma migrate deploy, runs and exits)
                              ├─ api          (Fastify :3000, internal only; volume uploads = check-in photos)
                              └─ web          (Caddy :80/:443: HTTPS, the web app, /api → api)
```
Files: `infra/docker-compose.prod.yml`, `infra/Caddyfile`, `infra/web.Dockerfile`, `server/Dockerfile`,
`infra/.env.prod.example`, `infra/backup.sh`.

## 1. Server (once)
- [ ] Ubuntu LTS VPS in an India region (Mumbai/Chennai: kids' data stays in India, DPDP). 2 vCPU / 4 GB is enough to start.
- [ ] DNS `A` record for the app domain (e.g. `app.<domain>`) pointing at the VPS.
- [ ] Firewall: only 22, 80, 443 open (`ufw allow OpenSSH 80/tcp 443/tcp 443/udp`). Postgres is never published.
- [ ] Docker Engine + compose plugin. A `deploy` user in the `docker` group; SSH key login only, password login off.
- [ ] Automatic security updates (`unattended-upgrades`).
- [ ] `mkdir -p /opt/little-spartans`; copy `infra/docker-compose.prod.yml` and `infra/backup.sh` there.

## 2. Secrets and settings (once)
- [ ] Create `/opt/little-spartans/.env.prod` from `infra/.env.prod.example`; `chmod 600 .env.prod`.
- [ ] `AUTH_SECRET` = `openssl rand -base64 48`; `FIELD_ENCRYPTION_KEY` = `openssl rand -base64 32`;
      a long random `POSTGRES_PASSWORD` (same value inside `DATABASE_URL`).
- [ ] **Store `FIELD_ENCRYPTION_KEY` and the Postgres password outside the server** (password manager). Losing the key
      loses every encrypted field and everyone's 2FA.
- [ ] `DOMAIN`, `WEB_ORIGINS`, `APP_BASE_URL` all use the real `https://` domain (origin check and invite links depend on it).
- [ ] `MFA_REQUIRED_ROLES` keeps `ADMIN` (the API refuses to start in production without it).
- [ ] Rate limits: defaults are fine (sign-in 10/min per IP, 300/min per user, 1200/min per IP). `REDIS_URL` only if you
      run more than one API process (then uncomment the `redis` service).

## 3. Build and first start
Images (from the repository root, or let CI do it once the workflow is restored, see "Not done yet"):
```bash
docker build -t ghcr.io/<owner>/little-spartans-api:<sha> server
docker build -f infra/web.Dockerfile -t ghcr.io/<owner>/little-spartans-web:<sha> .
docker push ghcr.io/<owner>/little-spartans-api:<sha>; docker push ghcr.io/<owner>/little-spartans-web:<sha>
```
On the server:
```bash
cd /opt/little-spartans
echo <sha> > .image-tag
IMAGE_TAG=$(cat .image-tag) docker compose --env-file .env.prod -f docker-compose.prod.yml up -d
```
- [ ] Migrations run by themselves (`api-migrate`) before the API starts. `docker compose ... ps` shows `api` healthy.
- [ ] First admin, permissions, centres and programs, once:
```bash
IMAGE_TAG=$(cat .image-tag) docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm \
  -e SEED_ADMIN_EMAIL=<admin email> -e SEED_ADMIN_NAME="<name>" -e SEED_ADMIN_PASSWORD='<12+ chars>' \
  api npx tsx prisma/seed.ts
```
  Type the password on the server only; do not keep it in shell history (`HISTCONTROL=ignorespace` and a leading space).
- [ ] Open `https://<domain>`, sign in on *Coach / Staff*, set up 2FA, create the Super Coach and coaches.

## 4. Smoke test after every deploy
- [ ] `https://<domain>/api/v1/health` → 200 with the database up.
- [ ] Sign in as Admin, Super Coach and Coach; each portal loads its data.
- [ ] On a phone: coach check-in asks for the camera and location and saves the photo (needs HTTPS; the Caddyfile allows
      camera and geolocation for this site only).
- [ ] A wrong password 11 times in a minute gives 429 (rate limit is live behind Caddy).

## 5. Backups (before real data)
- [ ] `infra/backup.sh` nightly by cron: Postgres dump (custom format, checked with `pg_restore --list`) plus the uploads
      volume, kept 14 days in `/opt/little-spartans/backups`.
      `15 2 * * * cd /opt/little-spartans && ./backup.sh >> backup.log 2>&1`
- [ ] **Off-site copy**: sync `backups/` to storage at another provider or account (e.g. `rclone` to an S3 bucket with
      versioning). A backup only on the VPS is lost with the VPS.
- [ ] **Restore drill** before go-live, then every quarter: restore the latest dump into a scratch database
      (`pg_restore -d <scratch> db-<stamp>.dump`) and the uploads tar into a scratch volume; sign in against it.
- [ ] Later (HLD §5 target): WAL archiving for point-in-time recovery (RPO 15 min). Not set up.

## 6. Monitoring
- [ ] Uptime check on `https://<domain>/api/v1/health` every minute, alert to phone/WhatsApp/email.
- [ ] Disk space alert (Postgres, uploads and backups share the disk): warn at 80 %.
- [ ] Logs: `docker compose logs api` (JSON, pino). Docker log rotation: set `max-size`/`max-file` in
      `/etc/docker/daemon.json`, or logs fill the disk.
- [ ] Error tracking (Sentry or similar): not wired yet.

## Later deploys and rollback
- Deploy = build and push new images, write the new sha to `.image-tag`, `docker compose ... up -d`. Migrations run first.
- Rollback = the previous sha in `.image-tag` and `up -d`. **Migrations are not rolled back**: write them so the previous
  version still works (add columns first, remove them in a later release). Take a backup before a deploy with a migration.

## Known gaps before real users
- **CI/CD workflows** (`.github/workflows`: tests on push, approval-gated deploy to GHCR + SSH) exist only on branch
  `reference/backend-and-new-web` (commit 6e4fc10); they build the old `web/` folder and need updating for the current
  layout (`infra/web.Dockerfile`). Until then, build and deploy by hand as above.
- **WhatsApp / email delivery** (Communication module, on hold): OTP codes and invite links are only written to the API log
  (masked in production). Parents cannot sign in by OTP, and invite links must be passed on by hand.
- **Check-in photos on local disk** (`uploads` volume): fine for one server. More than one API server needs object storage.
- **Stock images** from `images.unsplash.com` are loaded by the current UI (allowed in the CSP). Replace them with
  the academy's own photos, served from `/assets`, then remove that host from the CSP.
- Off-site backup target, restore drill and uptime monitor are not set up (see 5 and 6).
