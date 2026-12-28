# 01 · High-Level Design (HLD)

**Product:** Little Spartans platform: public website, plus Admin, Super Coach, Coach and Parent portals
**Version:** 1.0 · **Date:** 28 Nov 2026 · **Owner:** Solution Architect
**Inputs:** `docs/requirements/LS_Requirements.pdf`, `02_business_analysis.md` (IDs such as `LEAD-01` and `BR-15`), `03_architecture.md` (data model baseline), and **`04_scope_change_v1.1.md`, which overrides the others**.

> **Scope guard (v1.1):** B2B (schools) and online payments, invoicing and financials are **out of scope**. Enrolment is activated by an admin ("Mark as Enrolled"). Break fees and MOBAK fees are collected **offline**. The system only records requests, approvals and an optional free-text note. See §8 for future extensions.

---

## 1. Goals and constraints

| # | Driver | Design consequence |
|---|---|---|
| G1 | Keep the existing React 18 + Vite portals (polished UI, see `05_code_review_existing_frontend.md`) | The SPA stays as it is. It gets URL routing and TanStack Query, and calls a real REST API instead of `localStorage`. |
| G2 | Run the B2C business end to end with a 1–2 developer team | A **modular monolith** API (one Fastify process) and **one worker process** sharing the same codebase and database. No microservices. |
| G3 | Time-based automation: 4–5 h demo follow-up, nightly lead ageing, enrolment expiry | **pg-boss** queue in PostgreSQL. No extra infrastructure. |
| G4 | Children's data (DPDP Act 2023) and coach KYC | Server-side RBAC, field-level projections, encrypted columns, private object storage, signed URLs, append-only audit log |
| G5 | Low ops cost, self-hosted | **Docker Compose on a single VPS** (India region) behind **Caddy** (automatic TLS) |
| G6 | SEO for the marketing site | A separate **Next.js** public site that uses the same API's public endpoints |
| C1 | Business timezone is IST | Times are stored in UTC (`timestamptz`). All business rules and cron schedules run in `Asia/Kolkata`. |

---

## 2. System context (C4 level 1)

```mermaid
flowchart TB
  visitor["Website visitor / prospective parent<br/>(anonymous)"]
  parent["Parent<br/>(enrolled family, multi-child)"]
  coach["Coach<br/>(mobile, at the venue)"]
  supercoach["Super Coach<br/>(coaching lead)"]
  admin["Admin<br/>(back office)"]

  lsp["Little Spartans Platform<br/>Lead CRM, demos, enrolment, scheduling,<br/>attendance, comp/breaks, coaching, child progress"]

  wa["WhatsApp Business provider<br/>(AiSensy / Interakt BSP)"]
  mail["Email service<br/>(SMTP / SES)"]
  insta["Instagram<br/>(DMs read by admin, entered manually in Phase 1)"]

  visitor -- "enquiry, demo booking" --> lsp
  parent -- "dashboard, comp booking, break request, progress, tickets" --> lsp
  coach -- "schedule, attendance, milestones, media, leave" --> lsp
  supercoach -- "coach assignment, approvals, training, lesson plans" --> lsp
  admin -- "leads, enrolment, masters, messaging, overrides, BI" --> lsp

  lsp -- "template messages" --> wa
  wa -- "inbound messages, delivery status (webhook)" --> lsp
  wa -- "WhatsApp messages" --> parent
  lsp -- "invites, password reset" --> mail
  insta -. "admin copies lead details" .-> admin

  classDef person fill:#08427b,color:#fff,stroke:#052e56
  classDef system fill:#1168bd,color:#fff,stroke:#0b4884
  classDef ext fill:#999,color:#fff,stroke:#6b6b6b
  class visitor,parent,coach,supercoach,admin person
  class lsp system
  class wa,mail,insta ext
```

**External actors**
- **System / Scheduler:** internal time-based actor (pg-boss cron and delayed jobs) for lead ageing, follow-ups, expiry and session generation.
- **WhatsApp provider:** sends template messages, delivers inbound messages and status callbacks to `POST /api/v1/webhooks/whatsapp`.

---

## 3. Containers (C4 level 2)

```mermaid
flowchart LR
  subgraph users["Users"]
    vis["Visitor"]
    stf["Parent / Coach /<br/>Super Coach / Admin"]
  end

  subgraph vps["VPS · Docker Compose"]
    caddy["Caddy<br/>reverse proxy, TLS, HSTS,<br/>static file server"]
    site["Public site<br/>Next.js (SSR/ISR)<br/>www.littlespartans.in"]
    spa["Portals SPA<br/>React 18 + Vite build (static)<br/>app.littlespartans.in"]
    api["API<br/>Node 22 + Fastify + Prisma + Zod<br/>/api/v1/*"]
    worker["Worker<br/>same codebase, pg-boss consumers,<br/>cron, PDF, media processing"]
    pg[("PostgreSQL 16<br/>business data, pg-boss schema,<br/>audit log, sessions")]
    minio[("MinIO<br/>S3-compatible private buckets")]
  end

  wa["WhatsApp BSP<br/>(AiSensy / Interakt)"]
  smtp["Email (SMTP/SES)"]

  vis -- HTTPS --> caddy
  stf -- HTTPS --> caddy
  caddy -- "www.*" --> site
  caddy -- "app.* static files" --> spa
  caddy -- "app.*/api/*" --> api
  caddy -- "files.* (signed URLs only)" --> minio
  site -- "public endpoints<br/>(server side)" --> api
  api -- "SQL (Prisma)" --> pg
  api -- "enqueue jobs" --> pg
  worker -- "poll jobs, SQL" --> pg
  api -- "presign PUT/GET" --> minio
  worker -- "read/write objects" --> minio
  worker -- "send template (REST)" --> wa
  wa -- "webhook" --> caddy
  worker -- SMTP --> smtp
```

| Container | Tech | Responsibility | Scales by |
|---|---|---|---|
| **Caddy** | Caddy 2 | TLS (Let's Encrypt), routing by host, security headers, serving the SPA build, rate limiting on `/api/v1/public/*` and `/api/v1/auth/*` | single instance |
| **Public site** | Next.js 15 | Marketing pages, program and centre pages, enquiry form and demo booking form (with captcha). It calls `GET /api/v1/public/*` and `POST /api/v1/public/*` only. | stateless replicas |
| **Portals SPA** | React 18, Vite, Tailwind, React Router, TanStack Query | All four portals, lazy-loaded per role. Only for display: every rule is enforced again on the server. | static |
| **API** | Fastify, Prisma, Zod, `@fastify/cookie`, `@fastify/rate-limit` | REST API, auth, RBAC, domain services, audit, presigned URLs, webhook intake. Enqueues jobs. | stateless replicas (sessions live in the DB) |
| **Worker** | Same TS package, `worker.ts` entrypoint, pg-boss | Delayed and scheduled jobs, WhatsApp sends with retry and throttling, media processing (sharp/ffmpeg), PDF generation, BI refresh | 1–2 replicas |
| **PostgreSQL** | 16 | System of record. Also holds the pg-boss queue tables and the `audit_logs` partitions. | vertical, plus PITR backups |
| **MinIO** | S3 API | Private buckets: `media-originals`, `media-derived`, `documents`, `kyc-vault` (encrypted with an app-level key), `reports` | single node + off-site sync |
| **WhatsApp BSP** | External | Template sends, inbound messages, delivery receipts, shared team inbox for admins | n/a |

---

## 4. Module / bounded-context map

The API is a **modular monolith**. Each module owns its tables and exposes a service interface. Other modules call that interface, or react to **domain events** (published in-process and, when they must be durable or delayed, through pg-boss). They never write to another module's tables directly.

```mermaid
flowchart TB
  subgraph core["Core business"]
    LD["Leads & Demos<br/>leads, lead_activities, demo_bookings"]
    EC["Enrolment & Customers<br/>parents, children, guardianships, enrolments, consents"]
    CS["Classes & Scheduling<br/>centers, programs, batches, sessions,<br/>holidays, coach_assignments"]
    AT["Attendance<br/>attendance, coach_attendance"]
    CB["Compensation & Breaks<br/>compensation_credits, compensation_bookings,<br/>break_requests, break_fee_slabs"]
  end

  subgraph coaching["Coaching quality"]
    CO["Coaching<br/>coaches, coach_sensitive, coach_leaves,<br/>trainings, coach_levels, lesson_plans, dossier, ratings"]
    CP["Child Progress<br/>badges, milestones, child_milestones,<br/>observations, mobak_tests, certificates, monthly_reviews"]
    ME["Media<br/>media, media_children"]
    EQ["Equipment<br/>equipment_items, center_equipment,<br/>equipment_requests, equipment_audits"]
    FT["Feedback, Tickets & Complaints<br/>feedback, session_reports, tickets"]
  end

  subgraph platform["Platform"]
    IA["Identity & Access<br/>users, user_roles, auth_sessions,<br/>legal_documents, role_permissions"]
    MS["Messaging<br/>message_templates, notifications,<br/>announcements, wa_inbound_messages"]
    AU["Audit<br/>audit_logs (append-only)"]
    BI["BI<br/>read-only SQL views"]
  end

  LD -- "LeadConverted (Mark as Enrolled)" --> EC
  EC -- "EnrolmentActivated: create roster rows" --> AT
  CS -- "SessionsGenerated / SessionCancelled" --> AT
  AT -- "RegularAbsenceMarked: +1 credit" --> CB
  CB -- "CompConfirmed: add roster row<br/>BreakApproved: freeze rows, extend end date" --> AT
  CB -- "extend end date" --> EC
  CO -- "CoachLeaveApproved: exclude from assignment" --> CS
  AT -- "DemoAttendanceMarked" --> LD
  CP -- "uses sessions, children" --> CS
  ME -- "media linked to sessions, tagged children" --> CS
  LD & EC & CS & CB & CO & CP & ME & EQ & FT -- "notify(templateKey, recipients)" --> MS
  LD & EC & AT & CB & CO & CP & ME & EQ & FT -. "audit(action, before, after)" .-> AU
  IA -. "authN / authZ for every module" .-> core
  BI -. "reads views" .-> core
```

| Context | Owns (aggregates) | Key requirements |
|---|---|---|
| **Leads & Demos** | Lead, DemoBooking | LEAD-01..08, DEMO-01..09, BR-01..07 |
| **Enrolment & Customers** | Parent, Child, Enrolment, Consent | CUST-01..07 (manual activation per v1.1), BR-08..13, BR-36 |
| **Classes & Scheduling** | Center, Program, Batch, Session, Holiday, CoachAssignment | CLS-01..04, SESS-05..08, BR-23, BR-24, BR-27 |
| **Attendance** | Attendance, CoachAttendance | SESS-01..04, SESS-09..11, BR-14 |
| **Compensation & Breaks** | CompensationCredit, CompensationBooking, BreakRequest | COMP-01..10, BR-15..22 |
| **Messaging** | MessageTemplate, Notification, Announcement | MSG-01..05, DEMO-04, DEMO-07 |
| **Coaching** | Coach (+ sensitive KYC), CoachLeave, Training, CoachLevel, LessonPlan, Dossier, CoachRating | COACH-01..07, TRN-01..04, CURR-01..03, BR-25, BR-26, BR-34, BR-35 |
| **Child Progress** | Badge, Milestone, ChildMilestone, Observation, MobakTest, Certificate, MonthlyReview | PROG-01..07, CURR-05..06, BR-29, BR-31, BR-33 |
| **Media** | Media | CURR-07, BR-28 |
| **Equipment** | EquipmentItem, CenterEquipment, EquipmentRequest, EquipmentAudit | EQP-01..04 |
| **Feedback, Tickets & Complaints** | Feedback, SessionReport, Ticket | FDBK-01..04, BR-30 |
| **Identity & Access** | User, UserRole, AuthSession, LegalDocument acceptance | PLAT-01, CUST-02, CUST-06, BR-10 |
| **Audit** | AuditLog | PLAT-02, PLAT-03, BR-14, BR-37 |
| **BI** | (views only) | BI-01, BI-02, SESS-10 |

---

## 5. Deployment

```mermaid
flowchart TB
  subgraph internet["Internet"]
    browser["Browsers / PWA<br/>(parents, coaches, staff, visitors)"]
    bsp["WhatsApp BSP"]
  end

  subgraph vps["VPS (India region, e.g. Mumbai/Chennai) · Ubuntu LTS · Docker Engine"]
    direction TB
    subgraph net_edge["network: edge"]
      caddy["caddy:2<br/>:80 :443<br/>volumes: caddy_data, spa_dist"]
    end
    subgraph net_app["network: app (internal)"]
      site["web-public<br/>Next.js :3000"]
      api["api<br/>Fastify :8080<br/>replicas 1..2"]
      worker["worker<br/>pg-boss consumers"]
      pg[("postgres:16<br/>volume pg_data")]
      minio[("minio<br/>:9000<br/>volume minio_data")]
      backup["backup (cron container)<br/>nightly pg_dump + mc mirror,<br/>encrypted with age"]
    end
  end

  offsite[("Off-site object storage<br/>(separate account, object lock)")]
  ci["GitHub Actions<br/>build images, run tests, push to GHCR,<br/>SSH deploy: docker compose pull/up"]

  browser -- "443" --> caddy
  bsp -- "443 webhook" --> caddy
  caddy --> site
  caddy --> api
  caddy -- "files.* host" --> minio
  site --> api
  api --> pg
  api --> minio
  worker --> pg
  worker --> minio
  worker -- "443 egress" --> bsp
  backup --> pg
  backup --> minio
  backup -- "encrypted dumps" --> offsite
  ci -. "deploy" .-> vps
```

**Notes**
- Only Caddy publishes ports. Postgres and MinIO stay on the internal network. The MinIO S3 endpoint is reachable only through `files.<domain>`, and Caddy forwards only presigned requests (the query must carry `X-Amz-Signature`).
- Environments: `dev` (local compose, including Mailpit and a WhatsApp **sandbox adapter** that logs messages), `staging` (a second compose project on the same or a smaller VPS, with its own DB and buckets), and `prod`.
- Migrations: `prisma migrate deploy` runs as a one-shot `api-migrate` service before `api` starts.
- Backups: nightly encrypted `pg_dump` (30 daily and 12 monthly copies kept) plus WAL archiving for PITR (RPO ≤ 15 min, RTO ≤ 4 h), a nightly mirror of buckets, and a quarterly restore drill.
- Observability: structured JSON logs (pino) to stdout and then Loki or Better Stack, Sentry for API, worker and SPA errors (child PII scrubbed), `/api/v1/health` checked by uptime monitoring, and a pg-boss failed-job count alert.

---

## 6. Key cross-cutting decisions

### 6.1 Authentication
| Actor | Method | Notes |
|---|---|---|
| Parent | **WhatsApp/SMS OTP** on the registered mobile, **or** an email invite link to set a password (72 h, single use) | Replaces the PDF's "first 4 letters of the child's name + birth year" password (BA §5.3, guessable). `Mark as Enrolled` sends the invite. |
| Coach | Email + password (Argon2id). TOTP is optional. | Invite link on creation |
| Admin, Super Coach | Email + password + **mandatory TOTP** | Access to PII for many children and to coach KYC |
| Sessions | Opaque session ID in an `HttpOnly; Secure; SameSite=Lax` cookie, stored hashed in `auth_sessions` | 30-day sliding expiry for parents and coaches, 7 days for staff. Revocable. CSRF: SameSite plus a required `X-Requested-With` header on mutating requests. |
| Hardening | Rate limiting and lockout (5 failures → 15 min), Turnstile captcha on public forms and OTP requests, no hard-coded credentials | The demo passwords in the current SPA are removed. |

### 6.2 RBAC
- Four roles, **table-driven**: `ADMIN`, `SUPER_COACH`, `COACH`, `PARENT` (`role_permissions` maps a role to permission keys such as `attendance:override`). Roles can be added later (e.g. `SCHOOL_CONTACT`) without code changes to the auth layer. A user can hold several roles and switches the active one.
- Enforcement has three layers: (1) the Fastify `preHandler` `requirePermission('coach_assignment:write')`, (2) **scope predicates** inside repositories (a parent sees only children linked through `guardianships`, a coach sees only sessions with their `coach_assignments`), (3) **output DTO projections** per role (Zod). For example, `CoachForSuperCoach` has no bank, PAN or Aadhaar fields (BR-26).
- Hard rules enforced on the server: only `SUPER_COACH` holds `coach_assignment:write` (BR-23). Admin attendance overrides need `confirm: true` and a `reason` (BR-14).
- The full matrix is in `02_LLD.md` §5.

### 6.3 Audit log
- `audit_logs` is append-only: the DB role has INSERT/SELECT only and a trigger blocks UPDATE and DELETE. It is partitioned by month and kept for at least 3 years.
- Every mutating request writes `{actor, role, action, entity, before, after, reason, ip, ua, request_id}` in the **same transaction** through a Prisma extension. Sensitive fields are redacted.
- Explicit events are also logged: login and failed login, role switch, `VIEW_SENSITIVE` (coach KYC reveal), attendance override, enrolment changes, comp and break decisions, exports, media approval, and leave decisions (PLAT-02, BR-14, BR-37).

### 6.4 File security
- All buckets are private. Uploads use **presigned PUT** (5 min TTL, content-type and size limits: photo 15 MB, video 500 MB, document 20 MB), then `POST /media/:id/complete` triggers the `media.process` job (MIME sniffing, EXIF/GPS strip, thumbnails, a watermarked derivative, video transcoded to 720p MP4).
- Parents only ever receive **short-lived signed GET URLs (≤ 5 min)** for the *watermarked derivative*, with `Content-Disposition: inline`. The SPA disables the context menu and download controls. This deters copying but cannot prevent screenshots; the client has been told (BR-28).
- Session media is visible to a parent only when `media.status = APPROVED`, the parent's child attended that session, **and** every tagged child has `PHOTO_VIDEO_DISPLAY_TO_BATCH` consent.
- KYC documents go to the `kyc-vault` bucket, encrypted by the API (AES-256-GCM, key from env/KMS) before upload. They are streamed back through an audited admin-only proxy endpoint.

### 6.5 Timezone
- `timestamptz` holds UTC. `sessions.session_date` is a local `date`, and `start_at` and `end_at` are UTC instants derived from the IST wall-clock time.
- One helper module (`lib/time-ist.ts`) handles "now in IST", "24 h before session start" (BR-16), "14/30 days old" (BR-01, BR-02), calendar walking for break extensions (BR-22), and quiet hours for WhatsApp (09:00–20:30 IST).
- pg-boss cron schedules use `tz: 'Asia/Kolkata'`.

### 6.6 Background jobs
- **pg-boss** on the same Postgres. Jobs are idempotent: each has a `singletonKey` (e.g. `demo-followup:<demoBookingId>`), uses exponential retries (3–5 attempts), and goes to a dead-letter queue (`*.failed`) with an alert.
- The API enqueues inside the same DB transaction as the business change (pg-boss `send` with the Prisma transaction's connection, i.e. a transactional outbox), so a job never exists without its data, and the reverse.
- The full list is in `02_LLD.md` §6.

### 6.7 Messaging
- The `MessagingProvider` interface (`sendTemplate`, `verifyWebhook`, `parseInbound`) has adapters for `aisensy`, `interakt` and `sandbox`. Template names and variables live in `message_templates`, so switching BSP is a configuration change.
- Every business-initiated WhatsApp message uses a **Meta-approved utility template**. Every send also writes an in-app `notification` row, which feeds the parent Notifications panel and the Updates tab (MSG-01, MSG-04). Opt-out is honoured (`SKIPPED_NO_CONSENT`).

### 6.8 Privacy (DPDP Act 2023)
- Collect the minimum. At enquiry stage there is no child name requirement: only parent name, phone, child age and program. Consent is captured per purpose and versioned at first login (data processing, photo/video, progress assessment, WhatsApp).
- Special-needs notes are encrypted and hidden from other parents. Leads that never convert have their PII purged after 12 months (`retention.purge` job).

---

## 7. Quality attributes

| Attribute | Target |
|---|---|
| Availability | 99.5% monthly (single VPS). Restore from backup in ≤ 4 h. |
| Performance | p95 API < 300 ms for roster and dashboard reads. SPA initial JS < 250 KB gzip per portal (lazy loading). |
| Mobile | Coach screens are mobile-first with big tap targets. The roster works on 3G. |
| Security | OWASP ASVS L2 checklist, dependency audit in CI, secrets only in `.env` on the VPS (never in Git) |
| Testability | Domain rules (BR-xx) are unit tested in `modules/*/service.test.ts`. A role × endpoint authorisation matrix test runs in CI. |

---

## 8. Future extensions (out of scope for v1.1)
- **Payments and invoicing:** gateway checkout, GST invoices and a financial dashboard. They would plug into the existing `EnrolmentService.activate()`, `renew()`, `BreakService.approve()` and `MobakService.confirm()` calls, with `enrolment.source = PAYMENT`. No workflow rewrite is needed.
- **B2B schools:** add a `SCHOOL_CONTACT` role (table-driven RBAC) and schools as another venue type for scheduling. Messaging templates are reused.
- Instagram auto-import, MCQ tests, a lesson-plan builder and the store/printables are planned for Phase 3 or later.
