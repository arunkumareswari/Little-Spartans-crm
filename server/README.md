# Little Spartans API (`server/`)

Node.js 22 · TypeScript · Fastify 5 · Prisma 6 · PostgreSQL 16 · Zod

## Run locally
```bash
docker compose -f ../infra/docker-compose.dev.yml up -d   # Postgres (ls_dev + ls_test)
cp .env.example .env                                     # then edit
npm install
npx prisma migrate deploy
SEED_ADMIN_EMAIL=you@example.com SEED_ADMIN_PASSWORD='<12+ chars>' npm run db:seed
npm run dev                                              # http://localhost:3000/api/v1/health
```

Tests (uses the `ls_test` database, never `ls_dev`): `npm test`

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
| POST | `/api/v1/auth/login` | public (rate-limited, account lockout) |
| POST | `/api/v1/auth/logout` | signed in |
| GET | `/api/v1/auth/me` | signed in |
| GET | `/api/v1/centers`, `/centers/:id` | signed in |
| POST/PATCH/DELETE | `/api/v1/centers…` | `master:write` (admin) |
| GET | `/api/v1/programs?ageMonths=` , `/programs/:id` | signed in |
| POST/PATCH/DELETE | `/api/v1/programs…` | `master:write` (admin) |
