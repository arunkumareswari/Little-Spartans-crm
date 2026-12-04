# Little Spartans CRM: instructions for Claude Code

Platform for Little Spartans (kids' sports academy, Chennai): Admin, Super Coach, Coach and Parent portals (ZenConnect).

## The one rule above all: the UI design is frozen
- The existing React UI in `src/` (ZenConnect design: teal sidebar, orange active pill, pastel cards, login card) is **the product design**. Never redesign, re-theme, rename or move existing screens, colours, layout or copy on your own.
- **UI changes only on the owner's explicit instruction.** When the owner asks for a UI change, do exactly what was asked and nothing more. Never change the UI by yourself, not even "small improvements", cleanups or fixes you think look better. If a feature seems to need a UI change, ask the owner first.
- Work is **page by page**: keep the page exactly as it looks, replace its fake/localStorage data with real API calls.
- Use `ui-ux-pro-max` / `web-design-guidelines` only for a **new** screen that does not exist yet, and match the existing look. Never to "improve" an existing one.

## Source of truth
- Requirements: `docs/requirements/LS_Requirements.pdf`, `docs/requirements/02_business_analysis.md` (requirement IDs + business rules).
- **Scope override:** `docs/requirements/04_scope_change_v1.1.md`. **B2B (schools) and online payments / invoices / fees are OUT OF SCOPE.** Do not build or extend them. Enrolment is activated manually by admin. (The old UI still shows some of these screens: leave them, do not wire them.)
- Design: `docs/design/01_HLD.md`, `02_LLD.md` (ER, API, RBAC, jobs), `03_use_cases.md`, `04_sequence_diagrams.md`. Analysis: `docs/analysis/`.
- **Engineering rules (read before writing code): `docs/engineering/`**: SOLID layering, database rules, transactions and ACID, API and security, testing and workflow.
- If code and requirements disagree, follow the requirements and flag the difference. Don't invent features that aren't in the requirements.

## Stack
- **Frontend (repo root `src/`):** React 18 + Vite + JavaScript + Tailwind, data currently in `src/context/CrmContext.jsx` (localStorage). It is being wired to the API page by page. **No new logic in `CrmContext.jsx`**; put API calls in `src/services/` (one file per feature) and use TanStack Query where a page is migrated.
- **Backend (`server/`, to be built):** Node.js 22 + TypeScript + Fastify 5 + Prisma 6 + PostgreSQL 16, Zod validation, pg-boss jobs (in Postgres, no Redis), MinIO (S3) for files, WhatsApp via a provider adapter. Layout and rules: `docs/engineering/`.
- **Deploy:** Docker Compose on a VPS behind Caddy.

## Rules
- **Security:**
  - Never hard-code passwords, demo credentials or secrets. (Demo passwords that exist in the old UI are removed when its login is wired to the API.)
  - Auth and RBAC are enforced on the **server**; frontend checks are only for display.
  - Coach Aadhaar / PAN / bank details: encrypted, hidden from super coach, every access logged.
  - Children's data: DPDP Act 2023. Collect only what is needed and require parental consent.
  - Password: minimum 8 characters for every role, easy passwords refused; 2FA (TOTP) for Admin and Super Coach.
- Every admin change to attendance, enrolment, comp or breaks needs a confirmation dialog and an **audit log** entry.
- Timezone `Asia/Kolkata`. Dates are stored in UTC (calendar dates as `date`).
- Business rules (comp ≥24h ahead, comp only within the enrolment period and the same age group, break only for >2 consecutive sessions and it extends the end date, lead active <14 days / lost after 30 days, only the super coach assigns coaches, coaches on leave can't be scheduled) live in **backend domain services with unit tests**, not only in the UI.
- Real program names: Multi-Sports (Graspers 1.5–2.5, Movers 2.5–3.5, Gamers 3.5–5, Teamers 5–7, Players 7–9), Little Flippers (Gymnastics), Little Yogis (Yoga), The Art of Falling (Judo). Centres: KK Nagar, Kilpauk, Anna Nagar, Mahalingapuram, Kolathur. Branches are data (add/close in future), never hard-coded lists.
- Keep components and files small (< ~300 lines).

## Architecture rules (summary; details in `docs/engineering/01_architecture_solid.md`)
- Backend: routes (HTTP only) → services (business rules, audit) → repository **interfaces**. Only `server/src/container.ts` picks concrete classes. Pure functions for rules.
- Every new endpoint: Zod schema for input **and** output, a `requirePermission()` guard, and an integration test covering allowed and denied roles.
- Every business operation is **one database transaction**: the change, its audit entry and its outbox event commit together (`docs/engineering/03_transactions_acid.md`).
- Database changes only through migrations; constraints live in the database, not only in code (`docs/engineering/02_database_rules.md`).

## Page-by-page workflow (one page per branch)
1. Read the page's requirement IDs and the LLD sections for its API and tables.
2. Write the API contract (endpoints, request/response) in the PR description.
3. Migration + repository + service (+ unit tests per rule ID) + route (+ integration tests incl. denied roles).
4. Wire the **unchanged** page to the API (`src/services/<feature>.js`). Show loading, empty and error states in the existing style.
5. Checklist in `docs/engineering/05_testing_and_workflow.md` passes, then PR.

## Skills in `.claude/skills/`
- `react-best-practices`, `composition-patterns`: follow when writing React code.
- `ui-ux-pro-max`, `web-design-guidelines`: only for new screens, see the first rule.

## Commands
- Frontend (repo root): `npm ci` · `npm run dev` · `npm run build`
- Database (once `infra/` exists): `docker compose -f infra/docker-compose.dev.yml up -d`. Port 5432 taken (for example by Windows PostgreSQL)? Use another host port through a git-ignored `infra/.env`.
- Backend (once `server/` exists): `npm ci` → `npx prisma migrate deploy` → `npm run db:seed` → `npm run dev`; `npm test` · `npm run typecheck` · `npm run build`.
- Before a commit: tests, typecheck and build must pass in every package you changed.

## Working efficiently (saves tokens, never skips safety)
- One page or module per session; the plan in `docs/design/modules/` or the PR description is the handoff, not the chat history.
- Plan with Opus, implement with Sonnet. Use Opus again for auth, RBAC, encryption, transactions and business-rule changes.
- While working run only the tests of what you touched and show only the summary or failures. Never paste full test output.
- Read the part of a file you need (grep, offset/limit), not the whole file. Docs: see `docs/README.md`.
- No subagents unless the user asks. Screenshots only for the final UI check.
- Never skip: permission-matrix tests, business-rule tests (one per rule ID), and a reason + audit entry for sensitive changes.

## Git
- Feature branches (`feat/...`, `fix/...`, `chore/...`). Open PRs to `main` of the fork, then upstream to the team repo `maxrindia30-vb/Little-Spartans-crm`.
- Never commit `.env` files or secrets. Never force-push `main`. Do not merge without the owner's go-ahead.
