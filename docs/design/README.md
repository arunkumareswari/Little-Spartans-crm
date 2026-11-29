# Little Spartans: Design Documents

System design for the Little Spartans platform (a kids' sports coaching academy in Chennai). It covers the public website and the Admin, Super Coach, Coach and Parent portals.

**Stack:** React 18 + Vite SPA (portals), a Node.js TypeScript backend (Fastify + Prisma + PostgreSQL 16), pg-boss background jobs, MinIO object storage, WhatsApp through a provider adapter (AiSensy/Interakt), a separate Next.js public site, and Docker Compose on a VPS behind Caddy.

**Scope:** `docs/requirements/04_scope_change_v1.1.md` applies. **B2B schools and online payments/invoicing are out of scope.** An admin activates enrolment manually ("Mark as Enrolled"). Break and MOBAK fees are collected offline. Requirement and rule IDs (`LEAD-01`, `BR-15`, …) refer to `docs/requirements/02_business_analysis.md`.

All diagrams are Mermaid and render on GitHub. All 43 diagrams were checked with the Mermaid 11 parser.

| # | Document | Summary |
|---|---|---|
| 1 | [01_HLD.md](01_HLD.md) | **High-Level Design.** Covers goals and constraints, the system context (C4 level 1), and the container view (C4 level 2: Caddy, Next.js public site, SPA, Fastify API, pg-boss worker, PostgreSQL, MinIO, WhatsApp BSP). It also has the module map of the 14 bounded contexts with their domain events, the VPS / Docker Compose deployment diagram, and the cross-cutting decisions: OTP and invite-link auth, mandatory MFA for staff, table-driven RBAC with scope predicates and DTO projections, the append-only audit log, private buckets with short-lived signed URLs, Asia/Kolkata time handling, transactional job enqueueing, WhatsApp templates and DPDP privacy. Ends with a short note on future extensions (payments, B2B). |
| 2 | [02_LLD.md](02_LLD.md) | **Low-Level Design.** Six ER diagrams by domain, with real fields, types and enums. They reuse and correct the model in `03_architecture.md`: payment and B2B tables are dropped, and `enrolments.source = MANUAL` and `enrolments.payment_note` are added. It also has a catalogue of **227 REST endpoints** under `/api/v1`, grouped by module with roles and purpose, plus a table reconciling them with the endpoints the existing `src/services/*.js` files document. There are 12 state machines (Lead, Demo, Enrolment, Comp request, Comp credit, Break, Coach leave, Equipment request, Media, Milestone, Ticket, MOBAK), the domain-rule table, the RBAC permission matrix, 18 background jobs with triggers and timings, and the `server/` folder structure. |
| 3 | [03_use_cases.md](03_use_cases.md) | **Use cases.** Six use-case-style diagrams, one per actor (Visitor/Parent, Admin ×2, Super Coach, Coach, System and WhatsApp provider). Then a catalogue of **74 use cases** (UC-01 to UC-74), each with actor, preconditions, main flow, alternative flows, and the BA business-rule and requirement IDs it implements. |
| 4 | [04_sequence_diagrams.md](04_sequence_diagrams.md) | **Sequence diagrams.** 15 end-to-end interactions: website enquiry → lead; demo booking (web and admin) with WhatsApp confirmation; demo attendance → 4–5 h follow-up job; Mark as Enrolled → onboarding; first login with forced T&C; comp booking with the 24 h rule and admin confirmation; break approval → freeze and extend; coach leave two-step approval → scheduling exclusion; super coach assignment; attendance marking and audited admin override; media approval → view-only signed URL; milestone confirmation → badges; MOBAK → PDF; nightly lead ageing; ticket lifecycle. |

## Assumptions to confirm with the client
1. **Comp credits:** one credit per regular absence. LS-cancelled sessions grant a credit only when the admin ticks "grant comp" while cancelling. Unconfirmed requests are auto-rejected 24 h before the session. Unused credits expire at the enrolment end date (no carry-over on renewal).
2. **Break:** at least 3 *consecutive scheduled* sessions, with holidays skipped. The end date is extended by the same number of sessions on the batch calendar. The admin can revoke a break before it starts. The fee table is shown for information only.
3. **Lead ageing:** "active" is measured from `created_at` (14 days). "Lost" is measured from `last_activity_at` (30 days without a response). A lost lead that re-engages is reopened.
4. **Mark as Enrolled** can be done from any open lead stage (normally `DEMO_ATTENDED`) and sets the lead to `CONVERTED` in the same transaction.
5. **Parent login** uses OTP or an invite link instead of the PDF's name + birth-year password (security, BA §5.3).
6. **"Head coach" / "admin coach"** in the PDF means the Super Coach role. Equipment fulfilment is done by Admin.
