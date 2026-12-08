# Little Spartans API (`server/`)

Node.js 22 · TypeScript · Fastify 5 · Prisma 6 · PostgreSQL 16 · Zod

## Run locally
```bash
docker compose -f ../infra/docker-compose.dev.yml up -d   # Postgres (ls_dev + ls_test)
cp .env.example .env                                     # then edit
npm install
npx prisma migrate deploy
SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_PASSWORD='<8+ chars>' npm run db:seed
npm run dev                                              # http://localhost:3000/api/v1/health
```

Tests (uses the `ls_test` database, never `ls_dev`): `npm test`. The Redis rate-limit test (`test/rate-limit-redis.int.test.ts`) runs only when `TEST_REDIS_URL` is set, e.g. `docker run -d --name ls-redis -p 127.0.0.1:6380:6379 redis:7-alpine` and `TEST_REDIS_URL=redis://localhost:6380/15`.

## Architecture
```
routes (HTTP: validation, auth guard, status codes)
  → services (business rules, audit, transactions; no HTTP, no Prisma)
    → repositories (interfaces; Prisma implementations)
```
- `src/container.ts` is the **composition root**: the only file that picks concrete classes.
- Services receive interfaces through constructors (dependency inversion), so they are unit-tested with in-memory fakes (`test/fakes.ts`).
- `UnitOfWork<R>` runs a business action and its audit entry in one transaction; each service asks only for the repositories it needs.
- RBAC is data-driven (`role_permissions`, seeded from `src/core/permissions.ts`) and enforced server-side via `requirePermission()`.
- Errors are RFC 9457 `application/problem+json`. Sensitive mutations require `{ confirm: true, reason }` and are audited.
- `audit_logs` is append-only (a DB trigger blocks UPDATE/DELETE).

## Adding a module
`src/modules/<name>/`: `<name>.repository.ts` (interface + Prisma impl) → `<name>.service.ts` (+ `.test.ts`) → `<name>.routes.ts` (Zod schemas) → wire it in `container.ts` and `app.ts`. API paths follow `docs/design/02_LLD.md` §2.

## Endpoints so far
| Method | Path | Access |
|---|---|---|
| GET | `/api/v1/health` | public |
| POST | `/api/v1/auth/login` | public. Returns `AUTHENTICATED` or `MFA_REQUIRED` (rate-limited, account lockout) |
| POST | `/api/v1/auth/mfa/verify` | public, needs the short-lived `ls_mfa` challenge cookie |
| POST | `/api/v1/auth/mfa/setup`, `/mfa/enable` | signed in (authenticator app enrolment) |
| POST | `/api/v1/auth/otp/request`, `/otp/verify` | public (parent sign-in with a WhatsApp code) |
| POST | `/api/v1/auth/invite/inspect`, `/invite/accept` | public (single-use invite link) |
| POST | `/api/v1/auth/password/forgot`, `/password/reset` | public (single-use reset link) |
| POST | `/api/v1/auth/logout`, GET `/auth/me` | signed in (works while a gate is pending) |
| GET/POST/PATCH | `/api/v1/users`, `/users/:id`, POST `/users/:id/resend-invite` | `user:manage` (admin) |
| GET/POST | `/api/v1/legal-documents`; GET `/pending`, `/:id`; POST `/:id/accept` | publish: `legal:publish`; read/accept: any signed-in user |
| GET | `/api/v1/centers`, `/centers/:id` | signed in |
| POST/PATCH/DELETE | `/api/v1/centers…` | `master:write` (admin) |
| GET | `/api/v1/programs?ageMonths=`, `/programs/:id` | signed in |
| POST/PATCH/DELETE | `/api/v1/programs…` | `master:write` (admin) |
| GET | `/api/v1/batches`, `/batches/:id` | `schedule:read` (admin, super coach) |
| POST/PATCH, POST `/batches/:id/close` | `/api/v1/batches…` | `master:write` (admin); edits and close need `{confirm, reason}` |
| GET | `/api/v1/sessions?from&to` (max 62 days), `/sessions/:id` | `schedule:read` |
| POST | `/api/v1/sessions/:id/cancel`, `/reschedule` | `session:event` (admin), `{confirm, reason}` |
| GET | `/api/v1/holidays?from&to` | any signed-in user |
| POST/DELETE | `/api/v1/holidays` (`dryRun` previews), `/holidays/:id` | `master:write` (admin) |

## Scheduling (Module 1)
Plan and rule IDs (S-01 … S-54): `docs/design/modules/01_batches_sessions.md`.
- Business time is IST (fixed +05:30). Dates are `YYYY-MM-DD` strings; see `src/lib/time-ist.ts`.
- Batches generate dated sessions 56 days ahead. Run the top-up daily: `npm run job:sessions` (Module 7 will schedule it).
- Every parent-facing change (cancel, reschedule, holiday, schedule change) also writes a row to `domain_events` in the
  same transaction. Module 7 turns those rows into WhatsApp messages.
- `SessionDependencies` (in `modules/scheduling`) is where later modules declare what attaches to a session
  (demos, rosters, attendance); such sessions are cancelled instead of deleted when a schedule changes.

## Access gates
A signed-in session can be restricted until a step is done. While a gate is pending, every endpoint except
`/auth/me`, `/auth/logout`, `/auth/mfa/*` and `/legal-documents` answers `403` with the gate as `code`:
- `MFA_SETUP_REQUIRED`: roles in `MFA_REQUIRED_ROLES` (default admin and super coach) must enable an authenticator app.
- `TERMS_PENDING`: the latest Terms / Do's & Don'ts for the user's role must be accepted (BR-10).

## Secrets (never commit)
`AUTH_SECRET` (hashes one-time codes and links) and `FIELD_ENCRYPTION_KEY` (encrypts 2FA secrets; later coach KYC).
Generate with the commands in `.env.example`. Until Module 7 adds WhatsApp/email delivery, OTPs and invite links are
printed in the server log outside production (`LogNotifier`); invite links are also shown to the admin in the app.
