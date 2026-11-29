# Deployment runbook (VPS, Docker Compose, Caddy)

**Status: written but never run.** CI is verified on GitHub; the deploy path (Dockerfiles, Caddyfile, compose, deploy
workflow) was only checked statically (`docker compose config`, YAML parse). Do the first deploy on a staging server
or a throw-away VPS before using it for real.

## What runs where
```
GitHub Actions ──build──▶ ghcr.io (api + web images, tagged with the commit)
                └─deploy─▶ VPS /opt/little-spartans
                              ├─ postgres        (volume pgdata)
                              ├─ api-migrate     (prisma migrate deploy, runs and exits)
                              ├─ api             (Fastify, internal only)
                              └─ web             (Caddy: HTTPS, static site, /api → api)
```

## One-time server setup
1. Ubuntu LTS VPS (Mumbai region for DPDP), a DNS `A` record for the domain, ports 80 and 443 open.
2. Install Docker Engine and the compose plugin. Create a `deploy` user in the `docker` group; key-only SSH.
3. `mkdir -p /opt/little-spartans && cd /opt/little-spartans`, then create `.env.prod` from `infra/.env.prod.example`
   (generate `AUTH_SECRET` and `FIELD_ENCRYPTION_KEY` with the `openssl` commands in that file; `chmod 600 .env.prod`).
   **Back up `FIELD_ENCRYPTION_KEY` somewhere safe: losing it disables everyone's 2FA and any encrypted data.**

## GitHub setup (Settings)
- **Environments → production**: turn on *Required reviewers* (you). Add variable `APP_DOMAIN`.
- **Secrets**: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` (private key of the deploy user), `VPS_KNOWN_HOSTS`
  (output of `ssh-keyscan -t ed25519 <host>` checked against the real fingerprint), `GHCR_PULL_USER`, `GHCR_PULL_TOKEN`
  (a personal access token with only `read:packages`).

## First deploy
1. Actions → **Deploy** → Run workflow (ref `main`, or the branch you want). Approve when asked.
2. Create the first admin and reference data once, on the server:
   ```bash
   cd /opt/little-spartans
   IMAGE_TAG=$(cat .image-tag) docker compose --env-file .env.prod -f docker-compose.prod.yml run --rm \
     -e SEED_ADMIN_EMAIL=you@example.com -e SEED_ADMIN_NAME="Your Name" -e SEED_ADMIN_PASSWORD='<12+ chars>' \
     api npx tsx prisma/seed.ts
   ```
3. Open the domain, sign in on the *Coach / Staff* tab, set up 2FA.

## Later deploys and rollback
- Deploy = run the workflow again. Migrations run automatically before the API starts.
- **After a release that adds permissions** (Module 3 added `customer:list`, `child_sensitive:read/write`), run the seed command above once without the `SEED_ADMIN_*` variables. It is idempotent. Until then admins get 403 on the new pages.
- Rollback = run the workflow with an older commit as `ref`. **Database migrations are not rolled back**; write
  migrations so the previous version still works (add columns first, remove them in a later release).

## Not done yet (before real users)
- **Backups** of Postgres and encrypted off-site copies, plus a restore drill (HLD §deployment). Nothing backs up the database today.
- **Monitoring**: uptime check on `/api/v1/health`, error tracking, log shipping.
- **WhatsApp/email delivery** (Module 7): until then OTP codes and invite emails are only written to the API log
  (production masks them). Parents cannot sign in by OTP in production until a provider is connected.
- Pin third-party GitHub Actions by commit SHA.
