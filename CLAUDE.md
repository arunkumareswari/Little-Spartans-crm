# Little Spartans CRM: instructions for Claude Code

Platform for Little Spartans (kids' sports academy, Chennai): Admin, Super Coach, Coach and Parent portals.

## Source of truth
- Requirements: `docs/requirements/LS_Requirements.pdf`, `docs/requirements/02_business_analysis.md` (requirement IDs + business rules)
- **Scope override:** `docs/requirements/04_scope_change_v1.1.md`. **B2B (schools) and online payments / invoices / fees are OUT OF SCOPE.** Do not build or extend them. Enrolment is activated manually by admin.
- Design: `docs/design/` (HLD, LLD, use cases, sequence diagrams). Analysis: `docs/analysis/`.
- If code and requirements disagree, follow the requirements and flag the difference. Don't invent features that aren't in the requirements.

## Stack
- **New frontend (`web/`):** React 18 + Vite + TypeScript + Tailwind 3 + React Router 6 + TanStack Query 5 + lucide-react. All new UI work goes here. See `web/README.md`.
- **Backend (`server/`):** Node.js 22 + TypeScript + Fastify 5 + Prisma 6 + PostgreSQL 16, Zod validation; planned: pg-boss jobs, MinIO (S3) for files, WhatsApp via a provider adapter. See `server/README.md`.
- **Legacy prototype (repo root `src/`):** the old React/JS UI prototype with localStorage data. Reference for visual design only; do not add features to it. It will be removed once `web/` covers it.
- **Deploy:** Docker Compose on a VPS behind Caddy.

## Rules
- **Security:**
  - Never hard-code passwords, demo credentials or secrets.
  - Auth and RBAC are enforced on the **server**; frontend checks are only for display.
  - Coach Aadhaar / PAN / bank details: encrypted, hidden from super coach, every access logged.
  - Children's data: DPDP Act 2023. Collect only what is needed and require parental consent.
- Every admin change to attendance, enrolment, comp or breaks needs a confirmation dialog and an **audit log** entry.
- Timezone `Asia/Kolkata`. Dates are stored in UTC.
- Business rules (comp ≥24h ahead, comp only within the enrolment period and the same age group, break only for >2 consecutive sessions and it extends the end date, lead active <14 days / lost after 30 days, only the super coach assigns coaches, coaches on leave can't be scheduled) live in **backend domain services with unit tests**, not only in the UI.
- Real program names: Multi-Sports (Graspers 1.5–2.5, Movers 2.5–3.5, Gamers 3.5–5, Teamers 5–7, Players 7–9), Little Flippers (Gymnastics), Little Yogis (Yoga), The Art of Falling (Judo). Centres: KK Nagar, Kilpauk, Anna Nagar, Mahalingapuram, Kolathur.
- Keep components small (< ~300 lines). No new logic in `src/context/CrmContext.jsx`; it is being split up.

## Skills in `.claude/skills/`
- `ui-ux-pro-max`: use for any UI design or change. Parent portal: colourful, friendly, uncluttered. Coach: mobile-first, big tap targets.
- `web-design-guidelines`: run as a review on changed UI files.
- `react-best-practices`, `composition-patterns`: follow when writing React code.

## Commands
- Database: `docker compose -f infra/docker-compose.dev.yml up -d`
- First run in `server/`: `npm ci` (its postinstall regenerates the Prisma client when `prisma/schema.prisma` exists; the Dockerfile runs npm ci before the schema is copied, so it skips there) → `npx prisma migrate deploy` → `npm run db:seed` → `npm run dev`.
- Port 5432 taken (for example by Windows PostgreSQL)? Put `LS_DB_PORT=5433` in `infra/.env` (git-ignored) and use that port in `server/.env` `DATABASE_URL`.
- `server/`: `npm run dev` · `npm test` (uses `ls_test` DB) · `npm run typecheck` · `npm run build`
- `web/`: `npm run dev` (proxies `/api` to :3000) · `npm test` · `npm run build`
- Before a commit: tests, typecheck and build must pass in every package you changed.

## Architecture rules (SOLID)
- Backend: routes (HTTP only) → services (business rules, audit) → repository **interfaces**. Only `server/src/container.ts` picks concrete classes.
- Every new endpoint: Zod schema for input **and** output, a `requirePermission()` guard, and an integration test covering allowed and denied roles.
- Frontend: one folder per feature (`web/src/features/<name>/` with `api.ts` hooks + components). Pages are registered in `web/src/app/router.tsx` `PAGES`; navigation lives in `web/src/config/navigation.ts`.

## CI/CD
- GitHub Actions: `server.yml` and `web.yml` run typecheck, tests and build on every push and pull request that touches that folder. Full suites run there, so **do not paste full test output into the conversation**.
- `deploy.yml` is manual (approval required) and was never run against a real server: see `docs/deployment.md`.

## Working efficiently (saves tokens, never skips safety)
- One module per session; `/clear` between modules. The plan file `docs/design/modules/NN_*.md` is the handoff, not the chat history.
- Plan with Opus, implement with Sonnet. Use Opus again for auth, RBAC, encryption and business-rule changes.
- While working run only the tests of what you touched (`npx vitest run <path>`) and show only the summary or failures. Run the full suite once before a push; CI runs it again.
- Read the part of a file you need (offset/limit or grep), not the whole file. Docs: see `docs/README.md` for which one is current.
- No subagents unless the user asks. Screenshots only for the final UI check.
- Never skip: permission-matrix tests, business-rule tests (one per rule ID), and a reason + audit entry for sensitive changes.

## Git
- Feature branches (`feat/...`, `fix/...`, `chore/...`). Open PRs to `main` of this fork, then upstream to the team repo `maxrindia30-vb/Little-Spartans-crm`.
