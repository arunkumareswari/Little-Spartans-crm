# Little Spartans CRM: instructions for Claude Code

Platform for Little Spartans (kids' sports academy, Chennai): Admin, Super Coach, Coach and Parent portals.

## Source of truth
- Requirements: `docs/requirements/LS_Requirements.pdf`, `docs/requirements/02_business_analysis.md` (requirement IDs + business rules)
- **Scope override:** `docs/requirements/04_scope_change_v1.1.md`. **B2B (schools) and online payments / invoices / fees are OUT OF SCOPE.** Do not build or extend them. Enrolment is activated manually by admin.
- Design: `docs/design/` (HLD, LLD, use cases, sequence diagrams). Analysis: `docs/analysis/`.
- If code and requirements disagree, follow the requirements and flag the difference. Don't invent features that aren't in the requirements.

## Stack
- **Frontend (this repo root, for now):** React 18 + Vite + Tailwind 3 + lucide-react. Migrating to: React Router (URL per page), TanStack Query (server data), TypeScript (new files in `.tsx`), lazy-loaded portals.
- **Backend (planned, `server/`):** Node.js 22 + TypeScript + Fastify + Prisma + PostgreSQL 16, Zod validation, pg-boss jobs, MinIO (S3) for files, WhatsApp via a provider adapter.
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
- `npm run dev`: dev server · `npm run build`: production build
- Before a commit: `npm run build` must pass.

## Git
- Feature branches (`feat/...`, `fix/...`, `chore/...`). Open PRs to `main` of this fork, then upstream to the team repo `maxrindia30-vb/Little-Spartans-crm`.
