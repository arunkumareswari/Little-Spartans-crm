# Deployment runbook and production checklist (VPS, Docker Compose, Caddy)

**Status: not yet run on a real server.** Checked locally on 2026-12-08 with the real images and `DOMAIN=localhost`: both
images build; the stack starts (migrations, API healthy); `https://localhost/api/v1/health` answers through Caddy; deep
links return the app; security headers and cache headers are as below; the seed, `jobs.sh` and `backup.sh` run; an encrypted backup was decrypted with the private key and listed by `pg_restore`, and the script refuses to run without `BACKUP_AGE_RECIPIENT`. The
GitHub workflows were not run (they run on the next push). Do the first deploy on a throw-away or staging VPS before real users.

Decision (2026-12-08, owner): everything runs on one VPS. Caddy serves the web app and proxies `/api` to the API, so the
browser sees one origin (the web app calls same-origin `/api/v1` with a cookie session). `vercel.json` in the repo is
not used for production.

## What runs where
```
GitHub ──build──▶ ghcr.io (api + web images, tagged with the commit)
                └─deploy─▶ VPS /opt/little-spartans  (Ubuntu LTS, India region)
                              ├─ postgres     (volume pgdata)
                              ├─ api-migrate  (prisma migrate deploy as the owner role, runs and exits)
                              ├─ db-roles     (sets the ls_app password, checks DATABASE_URL, exits)
                              ├─ api          (connects as ls_app; Fastify :3000, internal only; volume uploads = check-in photos)
                              └─ web          (Caddy :80/:443: HTTPS, the web app, /api → api)
```
Files: `infra/docker-compose.prod.yml`, `infra/Caddyfile`, `infra/web.Dockerfile`, `server/Dockerfile`,
`infra/.env.prod.example`, `infra/backup.sh`, `infra/jobs.sh`, `infra/db-roles.sh`, `.github/workflows/{server,web,deploy}.yml`.

## 1. Server (once)
- [ ] Ubuntu LTS VPS in an India region (Mumbai/Chennai: kids' data stays in India, DPDP). 2 vCPU / 4 GB is enough to start.
- [ ] DNS `A` record for the app domain (e.g. `app.<domain>`) pointing at the VPS.
- [ ] Firewall: only 22, 80, 443 open (`ufw allow OpenSSH 80/tcp 443/tcp 443/udp`). Postgres is never published.
- [ ] Docker Engine + compose plugin. A `deploy` user in the `docker` group; SSH key login only, password login off.
- [ ] Automatic security updates (`unattended-upgrades`).
- [ ] `mkdir -p /opt/little-spartans` owned by `deploy`. The Deploy workflow copies the compose file and scripts there.

## 2. Secrets and settings (once)
- [ ] Create `/opt/little-spartans/.env.prod` from `infra/.env.prod.example`; `chmod 600 .env.prod`.
- [ ] `AUTH_SECRET` = `openssl rand -base64 48`; `FIELD_ENCRYPTION_KEY` = `openssl rand -base64 32`;
      `POSTGRES_PASSWORD` and `LS_APP_DB_PASSWORD` = `openssl rand -hex 32` each (hex: no escaping in the URLs).
      Put them into `MIGRATE_DATABASE_URL` and `DATABASE_URL` as in the example (see "Database roles" below).
- [ ] **Store `FIELD_ENCRYPTION_KEY` and the Postgres password outside the server** (password manager). Losing the key
      loses every encrypted field and everyone's 2FA.
- [ ] **Backup key pair**, made on your own computer (not the server): `age-keygen -o little-spartans-backup.key`.
      Put its `public key: age1…` value in `BACKUP_AGE_RECIPIENT`. Keep the `.key` file offline (password manager and a
      paper copy). Without it no backup can be restored; with it, anyone can read every backup.
- [ ] `sudo apt install age` on the server (the backup script encrypts with it and refuses to run unencrypted).
- [ ] `DOMAIN`, `WEB_ORIGINS`, `APP_BASE_URL` all use the real `https://` domain (origin check and invite links depend on it).
- [ ] `MFA_REQUIRED_ROLES` is empty: sign-in is email + password only (argon2id hashed, minimum 8 characters). List roles here (for example `ADMIN`) to make the authenticator code mandatory for them again.
- [ ] Rate limits: defaults are fine (sign-in 10/min per IP, 300/min per user, 1200/min per IP). `REDIS_URL` only if you
      run more than one API process (then uncomment the `redis` service).

## 3. CI/CD (GitHub Actions)
- **Server** workflow (on push/PR touching `server/`): typecheck, all tests with Postgres and Redis, build, API image build.
- **Web** workflow (on push/PR touching the web app): build, `caddy validate`, web image build. The web app has no tests yet.
- **Deploy** workflow: manual only (Actions → Deploy → Run workflow, pick the branch/commit). It builds and pushes both
  images to GHCR, waits for approval, backs up the database (from the second deploy on), copies the compose file and
  scripts, pulls, restarts (migrations first) and waits for `/api/v1/health`.
- Actions are pinned by commit SHA; Dependabot proposes updates weekly.

GitHub settings, once:
- [ ] **Environments → production**: *Required reviewers* = you. Variable `APP_DOMAIN` (e.g. `app.<domain>`).
- [ ] **Secrets**: `VPS_HOST`, `VPS_USER` (`deploy`), `VPS_SSH_KEY` (that user's private key, made only for this),
      `VPS_KNOWN_HOSTS` (`ssh-keyscan -t ed25519 <host>`, compared with the fingerprint shown on the VPS console),
      `GHCR_PULL_USER` and `GHCR_PULL_TOKEN` (a token with only `read:packages`).
- [ ] The Deploy input defaults to `main`; type `merge-upstream` (or a commit) while work is on that branch.

## 4. First start
The Deploy workflow does this. By hand instead (from the repository root):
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
  api-migrate npx tsx prisma/seed.ts
```
  The seed runs in `api-migrate` because it needs the owner role. Type the password on the server only; do not keep it in shell history (`HISTCONTROL=ignorespace` and a leading space).
- [ ] Open `https://<domain>`, sign in on *Coach / Staff*, set up 2FA, create the Super Coach and coaches.
- [ ] **Daily jobs** by cron (until the scheduler exists): `infra/jobs.sh` extends every batch's sessions to 56 days
      ahead and marks 30-day-silent enquiries as Lost. **Without it, classes stop appearing after 56 days.**
      `30 0 * * * cd /opt/little-spartans && ./jobs.sh >> jobs.log 2>&1` (00:30 server time; safe to run again).

## 5. Smoke test after every deploy
- [ ] `https://<domain>/api/v1/health` → 200 with the database up.
- [ ] Sign in as Admin, Super Coach and Coach; each portal loads its data.
- [ ] On a phone: coach check-in asks for the camera and location and saves the photo (needs HTTPS; the Caddyfile allows
      camera and geolocation for this site only).
- [ ] A wrong password 11 times in a minute gives 429 (rate limit is live behind Caddy).

## 6. Backups (before real data)
- [ ] `infra/backup.sh` nightly by cron: Postgres dump (custom format, checked with `pg_restore --list` before it is
      encrypted) plus the uploads volume, each **encrypted with age** to `BACKUP_AGE_RECIPIENT` (`*.age`), kept 14 days
      in `/opt/little-spartans/backups`. No plain copy stays on disk. The server holds only the public key, so a stolen
      server or backup bucket does not expose kids' data.
      `15 2 * * * cd /opt/little-spartans && ./backup.sh >> backup.log 2>&1`
- [ ] **Off-site copy**: `sudo apt install rclone`, then `rclone config` for storage at another provider or account
      (e.g. an S3 bucket with versioning) and set `BACKUP_REMOTE=<name>:<path>` in `.env.prod`. `backup.sh` copies the
      encrypted files there after each run and reports a failed copy; check `backup.log` says `off-site copy ok`.
- [ ] **Restore drill** before go-live, then every quarter, on a machine that has the private key:
      `age -d -i little-spartans-backup.key -o db.dump db-<stamp>.dump.age`, then on a Postgres that has never run this
      app first `psql -c "CREATE ROLE ls_app LOGIN"` (roles are not in the dump; without it every grant fails and the
      API cannot read anything), then `pg_restore --no-owner -d <scratch db> db.dump`;
      `age -d -i little-spartans-backup.key uploads-<stamp>.tar.gz.age | tar -xz -C <scratch dir>`. Sign in against it,
      then delete the decrypted copies.
- [ ] **Recovery onto a new server:** start only `postgres`, create `ls_app` as above, `pg_restore --no-owner` into the
      empty `POSTGRES_DB`, restore the uploads volume, then `up -d` (`db-roles` sets the role's password).
- [ ] Later (HLD §5 target): WAL archiving for point-in-time recovery (RPO 15 min). Not set up.

## 7. Monitoring
- [ ] Uptime check on `https://<domain>/api/v1/health` every minute, alert to phone/WhatsApp/email.
- [ ] Disk space alert (Postgres, uploads and backups share the disk): warn at 80 %.
- [ ] Logs: `docker compose logs api` (JSON, pino). Docker log rotation: set `max-size`/`max-file` in
      `/etc/docker/daemon.json`, or logs fill the disk.
- [ ] Failed backups and daily jobs: set `ALERT_WEBHOOK_URL` in `.env.prod` (any webhook that accepts `{"text": "..."}`),
      then check it once: `ALERT_WEBHOOK_URL=<url> ./jobs.sh` with Docker stopped should send a message.
- [ ] Error tracking (Sentry or similar): not wired yet.

## Database roles (R2-02)
Two Postgres roles; the API never connects as the owner.

| Role | Who uses it | Rights |
|---|---|---|
| Owner (`POSTGRES_USER`, e.g. `ls`) | `api-migrate` (migrations), the seed, `backup.sh` (`pg_dump`), `db-roles` | owns every table; superuser in the postgres image |
| `ls_app` | the API and `jobs.sh` | only what the code uses: no TRUNCATE anywhere, `audit_logs` INSERT and SELECT only, no DELETE on tables the code never deletes from, no CREATE, cannot grant itself rights |

- The role and its grants come from migration `20261221100000_app_role_least_privilege` (no password in it).
  `infra/db-roles.sh` sets the password from `LS_APP_DB_PASSWORD` on every deploy, then fails the deploy unless
  `DATABASE_URL` logs in as `ls_app` (not as a superuser). In `.env.prod`: `DATABASE_URL` = ls_app,
  `MIGRATE_DATABASE_URL` = owner. The API container gets the owner values blanked.
- **A migration that adds a table must grant ls_app on it explicitly** (default privileges give nothing).
  `server/test/db-privileges.int.test.ts` fails until the new table is in its plan and the grant matches.
- **Rotate the ls_app password:** a new `openssl rand -hex 32` in `LS_APP_DB_PASSWORD` and inside `DATABASE_URL`, then
  `docker compose --env-file .env.prod -f docker-compose.prod.yml up -d` (db-roles sets it, the API restarts with it).
- **Rotate the owner password:** `docker compose ... exec postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"`, then
  `\password <owner>`; put the new value in `POSTGRES_PASSWORD` and `MIGRATE_DATABASE_URL` and run `up -d`.
  (`POSTGRES_PASSWORD` only sets the password when the data volume is first created.)
- Restoring a backup: restore as the owner; the dump keeps the grants, and `up -d` sets the ls_app password again.
- Local development: `infra/docker-compose.dev.yml` binds Postgres to `127.0.0.1` only. `server/.env` may keep the owner;
  the tests run the API as ls_app with a random password per run (`server/test/global-setup.ts`).

## Later deploys and rollback
- Deploy = run the Deploy workflow (or by hand: push new images, new sha in `.image-tag`, `docker compose ... up -d`). Migrations run first.
- Rollback = the previous sha in `.image-tag` and `up -d`. **Migrations are not rolled back**: write them so the previous
  version still works (add columns first, remove them in a later release). Take a backup before a deploy with a migration.

## Known gaps before real users
- **Scheduler**: the daily jobs run from cron (`jobs.sh`), not pg-boss. Check `jobs.log` once a week.
- **The web app has no automated tests**; CI only proves it builds.
- **WhatsApp / email delivery** (Communication module, on hold): OTP codes and invite links are only written to the API log
  (masked in production). Parents cannot sign in by OTP, and invite links must be passed on by hand.
- **Check-in photos on local disk** (`uploads` volume): fine for one server. More than one API server needs object storage.
- **Stock images** from `images.unsplash.com` are loaded by the current UI (allowed in the CSP). Replace them with
  the academy's own photos, served from `/assets`, then remove that host from the CSP.
- Off-site backup target (`BACKUP_REMOTE`), alert webhook, restore drill and uptime monitor are not set up (see 6 and 7).
