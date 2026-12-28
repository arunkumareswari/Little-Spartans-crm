> ⚠️ **Scope change v1.1 (28 Nov 2026):** the **B2B (schools)** module and **online payments / invoicing** are **out of scope** for this project and deferred to the future. Wherever this document mentions B2B, schools, Razorpay, invoices, financials or discounts, see `04_scope_change_v1.1.md`, which takes precedence.

# Little Spartans Platform: Solution Architecture

**Version:** 0.1 (draft for team review) | **Date:** 28 Nov 2026 | **Author:** Solution Architect
**Scope:** Public website plus portals for Admin (B2C and B2B), Super Coach, Coach, Parent and School Contact
**Source:** "LS New Website Data" requirements PDF (19 pages): Admin B2C #1-19, Admin B2B #1-5, Super Coach #1-11, Coach #1-10, Parent #1-17

---

## 0. Executive summary

- **One TypeScript monorepo, one Next.js app** that serves the public site and all five portals (route groups plus role middleware). It suits a 1-2 developer team: one deploy, one auth system, one database.
- **PostgreSQL (Supabase, Mumbai region) with Prisma.** The data is highly relational (enrolments, sessions, attendance, credits and invoices), so a relational database is the right fit. Supabase gives managed Postgres with point-in-time recovery (PITR), plus S3-compatible storage in India, with no ops work.
- **Inngest for durable background jobs** (delayed WhatsApp follow-ups "4-5 hrs after attendance", nightly lead ageing, renewal reminders). It runs serverless on the same deploy.
- **WhatsApp goes through a provider adapter.** Start with an India BSP (AiSensy or Interakt) for its shared team inbox and low ops. Meta Cloud API direct is the fallback or cost-optimisation path.
- **Razorpay** (Orders + Checkout + Payment Links + signed webhooks). **@react-pdf/renderer** for GST invoices, certificates and MOBAK reports.
- **Privacy:** children's data and coach KYC are the two high-risk data sets. Sensitive fields are encrypted at application level with envelope encryption. KYC lives in a separate table that super coaches cannot query. Every read of a sensitive record is audited. Media is served via short-lived signed URLs or streaming tokens. Parental consent is captured with versioning (DPDP Act 2023, s.9).

> **Requirement pushback (security):** Admin B2C #3b asks for the password to be "first 4 letters of child name + YYYY of birth". That password is guessable by anyone who knows the family. It also defeats the purpose of a login protecting children's data and photos. **Recommended instead:** the login ID stays the registered email (or mobile). The first login uses a one-time magic link or WhatsApp/SMS OTP, followed by a forced password set. If the client insists, we can issue that pattern as a *temporary* password with `must_reset_password=true`, which expires in 72 hours. This needs written sign-off from the client.

---

## 1. Recommended tech stack

### 1.1 Stack table

| Layer | Recommendation | Why | Alternative |
|---|---|---|---|
| Language / repo | **TypeScript** end to end, **pnpm workspaces + Turborepo** | One language for UI, API, jobs and PDFs. Shared Zod schemas and types. Turborepo caching keeps CI fast. | Nx |
| Frontend | **Next.js 15 (App Router, React 19)**, **Tailwind CSS + shadcn/ui**, TanStack Table (admin grids), TanStack Query (client caching where needed), **Recharts** (radar/spider and BI charts), FullCalendar or a custom calendar for schedules | SSR/ISR gives good SEO for the public site, and the same codebase serves the portals. shadcn produces owned components, so the "colourful and friendly" parent theme can be built without fighting a library. | Remix / React Router v7 |
| Backend | **Next.js Server Actions + Route Handlers** over a framework-free **domain service layer** (`packages/core`). **Zod** validates every input. | No separate API server to operate. Business rules (comp credits, break extension, lead ageing) live in pure, testable services and are not tied to UI code. Route Handlers expose webhooks and any future mobile API. | Separate NestJS API (only if a native mobile app becomes a confirmed requirement) |
| Database | **PostgreSQL 16 on Supabase (Pro plan, ap-south-1 Mumbai)** | Relational integrity, transactions for counters (sessions remaining, comp credits), JSONB for flexible items (MOBAK item scores, rating rubrics). PITR, daily backups and the region is in India. | AWS RDS Postgres (ap-south-1), or Neon (no Mumbai region at time of writing, so check) |
| ORM / migrations | **Prisma** (migrations in Git, `prisma migrate deploy` in CI). Raw SQL views for BI. | Type-safe queries and a mature migrations workflow. Client extensions are used for soft-delete and audit hooks. | Drizzle ORM |
| Auth | **Better Auth** (self-hosted in-app, Prisma adapter): email + password, email magic link, phone OTP (sent via the WhatsApp/SMS provider), session cookies, rate limiting, optional 2FA (TOTP) **mandatory for Admin and Super Coach** | Users and sessions stay in our own database, so there is no per-MAU vendor cost and RBAC stays in one place. | Auth.js v5, or Clerk (faster setup but per-MAU cost and data held outside India) |
| RBAC | **In-code policy layer** (`packages/auth/policy.ts`): role → permission map + resource scoping functions, plus **field-level DTO projections**. Optional Postgres RLS on the most sensitive tables as defence in depth. | Requirements are role- *and* relationship-based (a coach sees only children in their assigned sessions; a parent only their own children). Simple code policies are easier to test than a policy engine. | CASL, or Permit.io / Oso Cloud |
| File storage | **Supabase Storage (S3-compatible, Mumbai)** with private buckets only, **signed URLs (TTL 5 min)**, separate bucket `kyc-vault` with app-level encryption | Low ops, in-region, same vendor as the database. | AWS S3 ap-south-1 + CloudFront signed cookies |
| Video | **Cloudflare Stream** (or Mux): HLS streaming with **signed playback tokens**, downloads disabled | Parents must "view, no download" (Super Coach #8). HLS plus tokens means there is no direct MP4 URL to save. Transcoding is handled for us. | Mux; or self-hosted HLS via S3 + MediaConvert (more ops) |
| Background jobs / scheduler | **Inngest** (event-driven durable functions with `step.sleep`, cron, retries, idempotency keys, concurrency limits). Functions are served from `/api/inngest` in the same Next.js app. | "4-5 hrs after demo attendance is marked" is a delayed, cancellable workflow, and Inngest provides that pattern directly. No worker process to run. Has a dashboard for failures and replays. | **pg-boss** (Postgres-backed queue) + a small always-on worker container (Railway/Fly/Render). No extra vendor, but you run one more process. |
| WhatsApp | **Provider adapter** (`packages/messaging`). **Phase 1: AiSensy or Interakt** (Meta BSPs, India-focused, shared team inbox for admins, template management UI, INR billing). Keep **Meta Cloud API direct** as a drop-in adapter. See §5.2. | Admins need a human inbox for conversations as well as automation. BSPs give both. The adapter avoids lock-in. | Gupshup (strong API, more enterprise oriented), Wati, Meta Cloud API direct (lowest per-message cost, but we would have to build the inbox) |
| SMS / email | SMS fallback for OTP: **MSG91** (DLT-registered templates required in India). Email: **Resend** or **Amazon SES** (Mumbai) | DLT compliance is mandatory for Indian SMS. Email covers invoices and password flows. | 2Factor / Gupshup SMS; Postmark |
| Payments | **Razorpay**: Orders API + Standard Checkout (UPI, cards, netbanking), **Payment Links** for admin-initiated dues (break fee, renewals, MOBAK fee), **webhooks** for reconciliation. Optional Razorpay Smart Collect / manual entry for B2B bank transfers. | Market standard in India, good UPI conversion, and GST-friendly settlement reports. | Cashfree, PhonePe PG |
| PDF | **@react-pdf/renderer** (pure Node, runs serverless) for invoices, quarter certificates and MOBAK result sheets. Generated in a job, stored in private storage, served via signed URL. Invoices are immutable once issued. | No headless browser, so it is cheap and fast. Templates are React components and can share brand tokens. | Gotenberg / Puppeteer (HTML to PDF), only if certificate designs need complex CSS |
| Hosting | **Vercel Pro** with functions pinned to **bom1 (Mumbai)** + Supabase (Mumbai) + Inngest Cloud + Cloudflare (DNS, WAF, Stream) | No servers to manage, preview deploys per PR, and low latency from the same region as the database. | **AWS Lightsail / ECS Fargate in ap-south-1** running the Next.js Docker image + RDS + S3 + pg-boss worker. Full control and in-country compute, but more ops. |
| Monitoring | **Sentry** (errors + performance, frontend and backend), **Better Stack** (uptime checks, log drain from Vercel, status page, on-call alerts), Inngest dashboard (job failures), Supabase metrics, **PostHog (EU/self-host) only on the public site and staff portals, not on child-facing data** | Covers errors, logs, uptime and job health without running Prometheus/Grafana. | Grafana Cloud; Axiom for logs |
| Website content | Marketing pages in React/MDX in the repo. **Editable content (programs, centres, FAQs, testimonials, coach profiles) comes from the database** through admin screens. | The client can edit what changes often without paying for a separate CMS. | Payload CMS (embedded in Next.js) if the marketing team needs full page editing |

### 1.2 Indicative monthly run cost (low volume, verify current pricing)

| Item | Approx. |
|---|---|
| Vercel Pro (1-2 seats) | USD 20-40 |
| Supabase Pro + small compute add-on + PITR | USD 25-125 (PITR is an add-on, so budget for it) |
| Inngest | Free tier, likely enough at launch. Paid tier if volume grows. |
| Cloudflare Stream | ~USD 5 per 1,000 min stored + USD 1 per 1,000 min delivered |
| Sentry / Better Stack | Free tiers, then about USD 26 each |
| WhatsApp | Meta per-message charges (utility templates much cheaper than marketing; India rates in the ~INR 0.1-0.9 per message range, **verify current Meta rate card**) + BSP platform fee (~INR 2-4k/month) |
| Razorpay | ~2% per transaction (standard plan; UPI pricing differs) |

---

## 2. High-level architecture

```mermaid
flowchart LR
  subgraph Clients
    PUB["Public website visitors"]
    PAR["Parent portal - PWA"]
    COA["Coach portal - PWA, offline attendance"]
    SC["Super Coach portal"]
    ADM["Admin portal - B2C and B2B"]
    SCH["School contact portal"]
  end

  subgraph Edge["Cloudflare - DNS, WAF, rate limit"]
    CF["CDN / WAF"]
  end

  subgraph Vercel["Vercel - region bom1 Mumbai"]
    NEXT["Next.js app: RSC pages, Server Actions"]
    MW["Middleware: session + role gate"]
    RH["Route handlers: webhooks, public lead API"]
    CORE["Domain services - packages/core"]
    POL["RBAC policy + field projections"]
    PDF["PDF renderer - react-pdf"]
    IJ["Inngest functions endpoint"]
  end

  subgraph Supabase["Supabase - ap-south-1"]
    PG[("PostgreSQL 16 + PITR")]
    ST[("Private storage buckets")]
    KYC[("kyc-vault bucket, app-encrypted")]
  end

  subgraph SaaS["External services"]
    ING["Inngest cloud: queue, delays, cron"]
    WA["WhatsApp BSP: AiSensy / Interakt, or Meta Cloud API"]
    IG["Instagram Graph API: DM webhooks"]
    RZP["Razorpay: orders, links, webhooks"]
    CFS["Cloudflare Stream: signed HLS"]
    MAIL["Email: Resend / SES"]
    SMS["SMS OTP: MSG91 DLT"]
    KMS["KMS / key store: data-encryption keys"]
    SEN["Sentry + Better Stack"]
  end

  PUB & PAR & COA & SC & ADM & SCH --> CF --> MW --> NEXT
  NEXT --> POL --> CORE
  RH --> CORE
  CORE --> PG
  CORE --> ST
  CORE --> KYC
  CORE --> KMS
  CORE -- "emit events" --> ING
  ING -- "invoke steps" --> IJ --> CORE
  IJ --> PDF --> ST
  CORE --> WA
  CORE --> MAIL
  CORE --> SMS
  CORE --> CFS
  WA -- "inbound msgs + delivery status" --> RH
  IG -- "DM webhooks" --> RH
  RZP -- "payment webhooks" --> RH
  PAR -- "Checkout JS" --> RZP
  PAR -- "HLS playback with token" --> CFS
  NEXT -.-> SEN
  IJ -.-> SEN
```

**Key flows**

1. **Website enquiry or demo booking:** public form → Route Handler (Cloudflare Turnstile captcha + rate limit) → `LeadService.capture()` → Lead `NEW` with `priority=WEB_ACTION` highlight (Admin #7d). For a demo booking: `DemoService.book()` creates an attendance row typed `DEMO` on the chosen session, then emits `demo/booked` → Inngest sends the WhatsApp demo confirmation template.
2. **Demo attendance → follow-up:** a coach marks the demo `PRESENT` or `ABSENT` → event `demo/marked` → Inngest function waits `4h + random(0-60m)`, shifting into allowed hours (09:00-20:30 IST). It then **re-reads current status** (in case an admin corrected it) and sends the "attended / next steps" or "missed / rebook" template. Re-marking cancels and re-schedules the job using `cancelOn` matched by `demoBookingId`.
3. **Conversion:** Razorpay `payment.captured` / `order.paid` webhook → verify signature → `EnrolmentService.activate()` in one DB transaction (enrolment, invoice, parent user if missing, batch assignment) → events → welcome WhatsApp, login invite (magic link), invoice PDF job.
4. **Nightly crons (IST):** lead ageing (active < 14 days; auto-`LOST` after 30 days without activity), enrolments ending in 14 days (BI + renewal reminder), comp-credit expiry at enrolment end, BI materialised-view refresh, dossier acknowledgement reminders, backup verification.

---

## 3. Data model

### 3.1 Conventions

- Primary keys are `uuid` (v7 for index locality). Every table has `created_at`, `updated_at`, `created_by`. Soft delete (`deleted_at`) on master data only. Transactional records (attendance, invoices, payments, audit) are **never deleted, only reversed or versioned**.
- Money is stored as `integer` paise with a `currency` column (`INR`).
- Times are `timestamptz`. All business logic runs in `Asia/Kolkata`.
- Enums are Postgres enums managed by Prisma.
- Columns suffixed `_enc` are application-encrypted `bytea` (AES-256-GCM, envelope encryption, see §4.3). Searchable sensitive values store a `_last4` or a keyed `_hash` (HMAC) for lookup.
- "Locked" state transitions (attendance changes, enrolment counters) use `version` integer columns for optimistic locking and write to `audit_logs`.

### 3.2 Entities by domain

#### A. Identity, roles and consent

| Entity | Key fields | Relationships / notes |
|---|---|---|
| `users` | id, email (unique, nullable), phone_e164 (unique, nullable), password_hash, status (`INVITED/ACTIVE/SUSPENDED`), must_reset_password, mfa_enabled, last_login_at, locale | 1 user → many `user_roles`. Better Auth tables (`sessions`, `accounts`, `verifications`) hang off users. |
| `user_roles` | user_id, role (`SUPER_ADMIN, ADMIN_B2C, ADMIN_B2B, SUPER_COACH, COACH, PARENT, SCHOOL_CONTACT`), scope_type (`GLOBAL/CENTER/SCHOOL`), scope_id | A person can hold several roles (e.g. a coach who is also a parent). The UI has a role switcher. |
| `parents` (guardians) | id, user_id, full_name, relationship, phone_e164, whatsapp_opt_in (+ `opted_in_at`, source), email, address (optional), preferred_center_id | 1 parent → many `guardianships` |
| `children` | id, first_name, last_name, dob, gender (optional), photo_media_id (optional), special_needs (bool), special_needs_notes_enc, medical_notes_enc, age_band_override_reason, status | Flags give the colour/keyword highlights (Admin #3d-e). Out-of-age-band status is **derived** from dob vs program age range. |
| `guardianships` | parent_id, child_id, is_primary, can_consent | many-to-many (two parents per child supported) |
| `consents` | id, child_id, parent_id, purpose (`DATA_PROCESSING, PHOTO_VIDEO_CAPTURE, PHOTO_VIDEO_DISPLAY_TO_BATCH, PROGRESS_ASSESSMENT, WHATSAPP_UTILITY, WHATSAPP_MARKETING, MOBAK`), policy_version, granted (bool), method (`PORTAL_CHECKBOX/OTP_VERIFIED/PAPER`), evidence (ip, ua, otp_ref), granted_at, withdrawn_at | Append-only. The current state is the latest row per (child, purpose). |
| `legal_documents` | id, type (`TERMS, PARENT_DOS_DONTS, PRIVACY_NOTICE, COACH_CODE`), version, content_md, published_at | |
| `document_acceptances` | user_id, legal_document_id, accepted_at, scrolled_to_end (bool), ip, ua | Implements the forced T&C pop-up (Admin #12). |

#### B. Master data: centres, programs, schedule

| Entity | Key fields | Relationships / notes |
|---|---|---|
| `centers` | id, name, address, geo_lat/lng, venue_type (`INDOOR/OUTDOOR/MIXED`), space_details, venue_manager_name, venue_manager_phone, status | 1 → many batches, 1 → many `center_equipment` |
| `programs` | id, name, min_age_months, max_age_months, sessions_per_term, term_weeks, fee_paise, gst_rate, description, philosophy_md, structure_md, type (`B2C/B2B`) | Master list (Admin #19c). Parent "Program details" content comes from here. |
| `batches` (classes) | id, program_id, center_id (nullable), school_id (nullable), name, days_of_week[], start_time, end_time, capacity, status | Exactly one of center_id or school_id must be set (CHECK constraint). |
| `sessions` | id, batch_id, date, start_at, end_at, status (`SCHEDULED, CANCELLED, RESCHEDULED, HOLIDAY, COMPLETED`), rescheduled_to_session_id, cancel_reason, lesson_plan_id, focus_area, milestone_focus_id, outline_md | Generated by a job from batch recurrence minus holidays. One row per occurrence. |
| `holidays` | id, scope (`GLOBAL/CENTER/SCHOOL/BATCH`), scope_id, date_from, date_to, reason (`PUBLIC/RAIN/SCHOOL/OTHER`) | Inserting one marks affected sessions as `HOLIDAY` and triggers notifications. |
| `focus_sport_assignments` | id, center_id or school_id, program_id, quarter (e.g. `2027-Q1`), sport, set_by | Super Coach #7 (focus sport changed quarterly) |

#### C. CRM: leads and demos

| Entity | Key fields | Relationships / notes |
|---|---|---|
| `leads` | id, source (`WEBSITE, INSTAGRAM, WHATSAPP, PHONE, WALK_IN, REFERRAL, SCHOOL`), source_ref (IG thread id / WA wa_id / UTM), parent_name, phone_e164, email, child_name, child_age_months, program_interest_id, preferred_center_id, stage (`NEW, CONTACTED, DEMO_REQUESTED, DEMO_SCHEDULED, DEMO_ATTENDED, DEMO_NO_SHOW, CONVERTED, LOST, CLOSED_NOT_INTERESTED`), priority_flag, last_activity_at, lost_reason, owner_user_id, converted_parent_id, utm_* | `is_active` is **derived** (`created_at > now() - 14 days`, Admin #2a). Unique partial index on (phone_e164) where stage not in final states, for de-duplication. |
| `lead_activities` | id, lead_id, type (`CALL, WHATSAPP_IN, WHATSAPP_OUT, IG_DM, NOTE, STAGE_CHANGE`), body, actor_user_id, occurred_at | Updates `leads.last_activity_at` |
| `demo_bookings` | id, lead_id, child_name, session_id, status (`BOOKED, ATTENDED, NO_SHOW, CANCELLED, RESCHEDULED`), booked_via (`WEBSITE, ADMIN, WHATSAPP`), rebook_of_id, marked_by, marked_at | Shown on the coach roster as `DEMO`, at the top, in a highlight colour (Coach #2) |

#### D. Enrolment, attendance, compensation, breaks

| Entity | Key fields | Relationships / notes |
|---|---|---|
| `enrolments` | id, child_id, batch_id, program_id, term_no (re-enrolment count; > 1 gives the "re-enrolled" colour, Admin #4b-vi), start_date, base_end_date, end_date (= base + break extensions; the "re-enrolment date"), sessions_total, sessions_attended, sessions_remaining, status (`PENDING_PAYMENT, ACTIVE, ON_BREAK, COMPLETED, CANCELLED`), invoice_id, version | Counters are updated in the same transaction as attendance or comp changes. A nightly checker reconciles counters against the attendance rows. |
| `attendance` | id, session_id, child_id, enrolment_id (nullable for demo), demo_booking_id (nullable), kind (`REGULAR, DEMO, COMPENSATION`), status (`UNMARKED, PRESENT, ABSENT, ON_BREAK, EXCUSED`), locked (bool, true while on break), marked_by, marked_at, version | Unique (session_id, child_id). Admin overrides need a confirmation dialog and a reason, and are audited (Admin #5c-e). |
| `coach_attendance` | id, session_id, coach_id, check_in_at, check_in_geo, status (`PRESENT, ABSENT, LATE`) | Coach #2 (coaches mark their own attendance) |
| `compensation_credits` | id, enrolment_id, source_attendance_id (the missed class), status (`AVAILABLE, REQUESTED, BOOKED, USED, EXPIRED`), expires_at (= enrolment end_date) | One credit per missed regular class. The counter shown to the parent is a count of `AVAILABLE` credits. |
| `compensation_bookings` | id, credit_id, child_id, target_session_id, requested_by_role (`PARENT/ADMIN`), status (`REQUESTED, CONFIRMED, REJECTED, CANCELLED, ATTENDED, MISSED`), confirmed_by, confirmed_at | Rules: at least 24 h before the session; target program must fit the child's age band; target session must be before enrolment end; capacity check. Once confirmed, an `attendance(kind=COMPENSATION)` row is created. |
| `break_fee_slabs` | id, min_sessions (≥ 3), max_sessions, fee_paise, active_from | Parent can view the pricing table (Parent #11) |
| `break_requests` | id, enrolment_id, from_date, to_date, sessions_affected, fee_paise, status (`REQUESTED, PAYMENT_PENDING, CONFIRMED, REJECTED, CANCELLED`), payment_id, requested_by_role, confirmed_by | On confirm: attendance rows for the break are set `ON_BREAK` and `locked`, and `enrolments.end_date` is extended (Admin #16). Requires more than 2 consecutive sessions. |

#### E. Finance

| Entity | Key fields | Relationships / notes |
|---|---|---|
| `invoices` | id, number (gapless series per financial year, e.g. `LS/26-27/000123`), bill_to_type (`PARENT/SCHOOL/OTHER`), parent_id / school_id, category (`PROGRAM_FEE, BREAK_FEE, MOBAK, VENUE_BOOKING, BIRTHDAY_PARTY, MERCH, B2B_CONTRACT`), subtotal_paise, discount_paise, cgst/sgst/igst_paise, total_paise, place_of_supply, gstin_buyer, status (`DRAFT, ISSUED, PAID, PART_PAID, VOID`), issued_at, due_date, pdf_storage_key, uploaded_external (bool, B2B upload) | Immutable after `ISSUED`. Corrections are made by credit note (`credit_notes` table, same shape). |
| `invoice_items` | id, invoice_id, description, sac_code, qty, unit_price_paise, tax_rate, ref_type/ref_id (enrolment, break_request, mobak_test...) | |
| `payments` | id, invoice_id, provider (`RAZORPAY, BANK_TRANSFER, CASH, UPI_MANUAL`), razorpay_order_id, razorpay_payment_id, razorpay_payment_link_id, amount_paise, status (`CREATED, AUTHORIZED, CAPTURED, FAILED, REFUNDED`), method, txn_ref (B2B manual), paid_at | Admin B2B #3b (txn id/ref) |
| `payment_events` | id, provider_event_id (unique), event_type, payload_json, signature_valid, processed_at, error | Webhook inbox for idempotency and replay |
| `other_bookings` | id, type (`VENUE_BOOKING, BIRTHDAY_PARTY`), customer_name, phone, date, amount_paise, invoice_id | Revenue sources from Admin #6a |
| `discounts` / `coupons` | id, code, type (`PERCENT/FLAT`), value, valid_from/to, max_uses, applicable_program_ids | Admin #15 says "TBD", so this is a placeholder. The schema is ready for it. |

#### F. Coach HR

| Entity | Key fields | Relationships / notes |
|---|---|---|
| `coaches` | id, user_id, employee_code, display_name, public_bio, profile_photo_media_id, phone, email, joined_on, status (`ONBOARDING, ACTIVE, INACTIVE`), current_level_id, credits_total, is_trainee | Non-sensitive profile. Visible to super coach. Public subset is visible to parents (Parent #7). |
| `coach_sensitive` | coach_id (PK/FK), aadhaar_last4, aadhaar_enc (masked number only, see §4.4), pan_last4, pan_enc, bank_account_last4, bank_account_enc, ifsc, upi_id_enc, emergency_contact_enc, dob, home_address_enc | **Separate table.** Only `ADMIN_*` and the owning coach can read it. Super coach queries have no path to it (Super Coach #1). |
| `coach_compensation` | id, coach_id, pay_type (`HOURLY/PER_SESSION/MONTHLY`), rate_paise, effective_from, effective_to, contract_terms_md | Coach #5 (sees own hourly rate and earnings). Hidden from super coach. |
| `coach_documents` | id, coach_id, doc_type (`RESUME, AADHAAR_MASKED, PAN, CONTRACT, SIGNED_POLICY, EMPLOYMENT_LETTER, BANK_PROOF, CERTIFICATE, OTHER`), sensitivity (`RESTRICTED/STANDARD`), storage_bucket, storage_key, sha256, size, uploaded_by, version | `RESTRICTED` documents go in `kyc-vault`. Resume and certificates are `STANDARD` (super coach can see them). |
| `coach_assignments` | id, coach_id, session_id (nullable), batch_id (nullable), school_id (nullable), role (`COACH_1, COACH_2, COACH_3, DEMO, TRAINEE`), date_from, date_to, recurrence (`ONE_OFF/DAILY/WEEKLY/MONTHLY`), assigned_by (must be a SUPER_COACH, Admin #19d) | The scheduler excludes coaches on approved leave (Super Coach #4 note). |
| `leaves` | id, coach_id, date_from, date_to, half_day, reason, status (`PENDING, SC_RECOMMENDED, APPROVED, REJECTED, CANCELLED`), sc_actor_id, sc_at, admin_actor_id, admin_at | Two-step approval (Super Coach #4) |
| `coach_ratings` | id, coach_id, period (month/quarter), rubric_version, scores_json, overall, rated_by, visible_to_coach_at | Super Coach #2. The rating scale is still to come from the client. |
| `earnings_ledger` (view) | computed from `coach_attendance` × `coach_compensation` | Coach #5 "how much they have made" |
| `dossier_documents` | id, title, media_id, version, mandatory, published_at | Coach #3 |
| `dossier_acknowledgements` | coach_id, dossier_document_id, version, last_opened_at, acknowledged_at | Gives "last accessed" and the reminder pop-up |

#### G. Coach training, credits and levels

| Entity | Key fields | Relationships / notes |
|---|---|---|
| `trainings` | id, title, description, mode (`ONLINE/OFFLINE`), compulsory, credits, deadline, start_at, end_at, venue, price_paise, prerequisites, faculty_id (nullable), audience (`ALL/GROUP/INDIVIDUAL`), trigger_source (`OBSERVATION, COACH_FEEDBACK, PARENT_FEEDBACK, PLANNED`), quiz_id (nullable) | Shown on the training calendar (Super Coach #6) |
| `training_materials` | id, training_id, kind (`LINK, PDF, VIDEO, IMAGE`), url_or_media_id | |
| `training_assignments` | id, training_id, coach_id, status (`ASSIGNED, INTERESTED, NOT_INTERESTED, IN_PROGRESS, COMPLETED, OVERDUE`), completed_at, verified_by | Coach #9 (mark optional training as interested or not) |
| `external_faculty` | id, name, organisation, contact, bio | |
| `quizzes` / `quiz_questions` / `quiz_options` / `quiz_attempts` | quiz: pass_mark, attempts_allowed. Question: text, type (`SINGLE/MULTI`). Option: is_correct. Attempt: coach_id, score, passed, answers_json | **Yes, an MCQ test is feasible** (answers the red question in Super Coach #6). A pass auto-completes the assignment. |
| `coach_levels` | id, ordinal (Trainee = -1, 0, 1, 2...), name, min_credits, badge_media_id, theme_color, jersey_info | Coach #9 (progress bar, colour scheme per level) |
| `credit_ledger` | id, coach_id, delta, reason, training_assignment_id, created_by | Append-only. `coaches.credits_total` is a cached sum. A level-up emits an event that shows the congratulations UI. |

#### H. Curriculum, media and child progression

| Entity | Key fields | Relationships / notes |
|---|---|---|
| `lesson_plans` | id, title, week_start, program_id, center_id / school_id (nullable = all), focus_sport, file_media_id, body_md (future: built in-app and linked to equipment), uploaded_by | Super Coach #7 |
| `lesson_plan_ratings` | lesson_plan_id, coach_id, rating (1-5), comment | |
| `media` | id, kind (`PHOTO/VIDEO/DOCUMENT`), storage_key or stream_uid, mime, bytes, uploaded_by, context_type (`SESSION, EQUIPMENT, TRAINING, SCHOOL, DOSSIER, CHILD_PROFILE`), context_id, status (`PENDING_REVIEW, APPROVED, REJECTED`), reviewed_by, reviewed_at, visibility (`STAFF, BATCH_PARENTS, SCHOOL, PUBLIC_SITE`) | Session media must be approved by the super coach (Super Coach #8) |
| `media_children` | media_id, child_id | Tagging lets us enforce photo consent. Media is shown to a batch only if every tagged child has `PHOTO_VIDEO_DISPLAY_TO_BATCH` consent. |
| `badges` | id, name, description, image_media_id, locked_image_media_id, program_id, sequence, criteria_md | Content still to come from the client |
| `child_badges` | child_id, badge_id, status (`LOCKED, IN_PROGRESS, COMPLETED`), progress_pct, completed_at, confirmed_by | Drives the progress bar (Parent #6) |
| `milestones` | id, name, category (`MOVEMENT, BEHAVIOUR, SKILL, SOCIAL`), program_id, badge_id (nullable) | Catalog |
| `child_milestones` | id, child_id, milestone_id, session_id, observed (bool), notes, marked_by, confirmed_by, confirmed_at, status (`DRAFT, CONFIRMED, REJECTED`) | Parents see only `CONFIRMED` (Parent #6) |
| `observation_traits` | id, name (radar axis), description, scale_min, scale_max | |
| `observations` | id, child_id, trait_id, session_id, score, coach_id, confirmed_by, period | Aggregated per quarter into the radar chart |
| `monthly_reviews` | id, scope (`BATCH/CHILD`), scope_id, month, body_md, author_id (super coach), published_at | Parent #4 |
| `session_reports` | id, session_id, coach_id, how_it_went, activities_md, problems_md, rating | Coach #6 (session feedback) |
| `certificates` | id, child_id, enrolment_id, quarter, pdf_storage_key, issued_at | Parent #8 (end-of-quarter PDF) |
| `mobak_tests` | id, child_id, request_type (`PAID_REQUEST/CURRICULUM`), status (`REQUESTED, PAYMENT_PENDING, PAID, CONFIRMED, SCHEDULED, CONDUCTED, VERIFIED, PUBLISHED`), invoice_id, assigned_coach_id, session_id, conducted_at, verified_by | Parent #15 |
| `mobak_results` | id, mobak_test_id, item_code (e.g. throwing, catching, bouncing, dribbling, balancing, rolling, jumping, running), score, raw_json, percentile (optional) | Progress metrics come from history. The PDF result sheet is generated by a job. |

#### I. Operations: tickets, feedback, equipment, notifications

| Entity | Key fields | Relationships / notes |
|---|---|---|
| `tickets` | id, number, raised_by_user_id, raised_by_role, kind (`PARENT_ISSUE, COACH_COMPLAINT`), department (`ADMIN, SUPER_COACH, OTHER_COACHES, MANAGEMENT, VENUE, PARENT, EQUIPMENT, BILLING, OTHER`), subject, body, status (`OPEN, ACKNOWLEDGED, IN_PROGRESS, RESOLVED, CLOSED`), priority, assignee_user_id, acknowledged_at, resolved_at, is_confidential | Covers Parent #13 and the Coach #7 complaint box. Complaints about management/admin are routed to `SUPER_ADMIN` only. |
| `ticket_comments` | id, ticket_id, author_id, body, internal (bool), attachments | |
| `feedback` | id, author_user_id, author_role, target_type (`VENUE, PROGRAM, ADMIN, COACH, SESSION`), target_id, rating, body, review_status (`PENDING, APPROVED_VISIBLE, HIDDEN`), reviewed_by | Parent feedback about a coach is visible to that coach only after super coach approval (Coach #6) |
| `equipment_items` | id, name, category, unit, image_media_id | Master list (Admin #18) |
| `center_equipment` | id, center_id, equipment_item_id, qty_good, qty_damaged, last_verified_at | Coach can view (read only) |
| `equipment_requests` | id, center_id, coach_id, equipment_item_id, type (`NEW, REPLACEMENT, DAMAGE_REPORT`), qty, notes, photo_media_ids[], status (`REQUESTED, APPROVED, REJECTED, FULFILLED`), approved_by (super coach), approved_qty | Coach #10 |
| `equipment_audits` | id, center_id, coach_id, photo_media_ids[], notes, verified_by | Photo verification of stored equipment |
| `message_templates` | id, key (e.g. `DEMO_CONFIRMED, DEMO_ATTENDED_FOLLOWUP, DEMO_NO_SHOW_REBOOK, WELCOME_TO_CLASS, SESSION_CANCELLED, HOLIDAY, RESCHEDULED, COMP_CONFIRMED, BREAK_CONFIRMED, RENEWAL_DUE, INVOICE_ISSUED, MOBAK_RESULT`), channel (`WHATSAPP/EMAIL/SMS/IN_APP`), provider_template_name, language, wa_category (`UTILITY/MARKETING/AUTHENTICATION`), variables_schema, body_preview, approval_status (`DRAFT, SUBMITTED, APPROVED, REJECTED, PAUSED`), active | |
| `notifications` | id, user_id / phone_e164, child_id (opt), template_id, channel, payload_json, status (`QUEUED, SCHEDULED, SENT, DELIVERED, READ, FAILED, SKIPPED_NO_CONSENT`), scheduled_for, provider_message_id, error, dedupe_key (unique) | One row per send. It drives the parent "Notifications" panel (Admin #13a) and the "Updates" tab (Parent #14). |
| `announcements` | id, title, body, audience_filter_json (centres, programs, batches, specific parents, schools), channels[], scheduled_for, created_by | Admin #13c manual messaging panel. Fans out to `notifications`. |
| `wa_conversations` / `wa_messages` | wa_id, lead_id/parent_id, last_inbound_at (for the 24 h window), direction, body, provider_msg_id | Only if we use Meta direct. With a BSP, we store references plus inbound text for lead capture. |
| `faqs` | id, audience (`PUBLIC/PARENT/COACH`), question, answer_md, sort | Parent #16 |

#### J. B2B: schools

| Entity | Key fields | Relationships / notes |
|---|---|---|
| `schools` | id, name, address, board, gstin, status, sports_day_date | |
| `school_contacts` | id, school_id, user_id (nullable until invited), name, designation, phone, email, is_primary | Login role `SCHOOL_CONTACT`, scoped to their school |
| `school_contracts` | id, school_id, start_date, end_date, pricing_model (`PER_STUDENT/PER_SESSION/FIXED`), amount_paise, payment_terms, tnc_md, signed_doc_media_id, status | Admin B2B #1b |
| `school_programs` | id, school_id, academic_year, program_id, focus_sport, schedule_summary, duration | Admin B2B #2. Actual classes are `batches` with `school_id`. |
| `school_documents` | id, school_id, type (`YEAR_PLAN, QUARTER_PLAN, MONTHLY_TAKEAWAY, MONTHLY_REPORT, SPORTS_DAY_PLAN, DRILL_VIDEO`), media_id, period, published_at | Super Coach #9, #11. Visible to the school contact. |
| `school_students` | id, school_id, name, grade, section, roll_no | Minimal data, entered by the school (Admin B2B #5). Kept separate from B2C `children`. |
| `audit_logs` | id (bigserial), occurred_at, actor_user_id, actor_role, impersonated_by, action (`CREATE/UPDATE/DELETE/VIEW_SENSITIVE/LOGIN/EXPORT/APPROVE/...`), entity_type, entity_id, before_json, after_json (sensitive fields redacted), reason, ip, user_agent, request_id | Append-only (INSERT-only grants plus a trigger that blocks UPDATE/DELETE). Partitioned monthly. Admin #5e. |

### 3.3 ER diagrams

The full ER is split into five diagrams for readability.

#### 3.3.1 Identity, families and consent

```mermaid
erDiagram
  USERS ||--o{ USER_ROLES : has
  USERS ||--o| PARENTS : "is a"
  USERS ||--o| COACHES : "is a"
  USERS ||--o| SCHOOL_CONTACTS : "is a"
  USERS ||--o{ DOCUMENT_ACCEPTANCES : accepts
  LEGAL_DOCUMENTS ||--o{ DOCUMENT_ACCEPTANCES : "accepted in"
  PARENTS ||--o{ GUARDIANSHIPS : holds
  CHILDREN ||--o{ GUARDIANSHIPS : "cared by"
  CHILDREN ||--o{ CONSENTS : "subject of"
  PARENTS ||--o{ CONSENTS : grants

  USERS {
    uuid id PK
    string email UK
    string phone_e164 UK
    string password_hash
    enum status
    bool must_reset_password
    bool mfa_enabled
  }
  USER_ROLES {
    uuid user_id FK
    enum role
    enum scope_type
    uuid scope_id
  }
  PARENTS {
    uuid id PK
    uuid user_id FK
    string full_name
    string phone_e164
    bool whatsapp_opt_in
  }
  CHILDREN {
    uuid id PK
    string first_name
    date dob
    bool special_needs
    bytes special_needs_notes_enc
    uuid photo_media_id FK
  }
  GUARDIANSHIPS {
    uuid parent_id FK
    uuid child_id FK
    bool is_primary
  }
  CONSENTS {
    uuid id PK
    uuid child_id FK
    uuid parent_id FK
    enum purpose
    string policy_version
    bool granted
    datetime withdrawn_at
  }
  LEGAL_DOCUMENTS {
    uuid id PK
    enum type
    string version
  }
  DOCUMENT_ACCEPTANCES {
    uuid user_id FK
    uuid legal_document_id FK
    datetime accepted_at
  }
  COACHES {
    uuid id PK
    uuid user_id FK
  }
  SCHOOL_CONTACTS {
    uuid id PK
    uuid user_id FK
    uuid school_id FK
  }
```

#### 3.3.2 Schedule, CRM, enrolment and attendance

```mermaid
erDiagram
  CENTERS ||--o{ BATCHES : hosts
  SCHOOLS ||--o{ BATCHES : hosts
  PROGRAMS ||--o{ BATCHES : "taught as"
  BATCHES ||--o{ SESSIONS : "occurs as"
  HOLIDAYS }o--o{ SESSIONS : blocks
  LEADS ||--o{ LEAD_ACTIVITIES : logs
  LEADS ||--o{ DEMO_BOOKINGS : books
  SESSIONS ||--o{ DEMO_BOOKINGS : "hosts demo"
  LEADS |o--o| PARENTS : "converts to"
  CHILDREN ||--o{ ENROLMENTS : has
  BATCHES ||--o{ ENROLMENTS : contains
  SESSIONS ||--o{ ATTENDANCE : records
  CHILDREN ||--o{ ATTENDANCE : "marked in"
  ENROLMENTS ||--o{ ATTENDANCE : counts
  DEMO_BOOKINGS |o--o| ATTENDANCE : "demo row"
  ENROLMENTS ||--o{ COMPENSATION_CREDITS : earns
  ATTENDANCE ||--o| COMPENSATION_CREDITS : "missed class"
  COMPENSATION_CREDITS ||--o| COMPENSATION_BOOKINGS : "redeemed by"
  SESSIONS ||--o{ COMPENSATION_BOOKINGS : target
  ENROLMENTS ||--o{ BREAK_REQUESTS : pauses
  BREAK_FEE_SLABS ||--o{ BREAK_REQUESTS : prices

  CENTERS {
    uuid id PK
    string name
    enum venue_type
    string venue_manager_phone
  }
  PROGRAMS {
    uuid id PK
    string name
    int min_age_months
    int max_age_months
    int sessions_per_term
    int fee_paise
  }
  BATCHES {
    uuid id PK
    uuid program_id FK
    uuid center_id FK
    uuid school_id FK
    int capacity
  }
  SESSIONS {
    uuid id PK
    uuid batch_id FK
    datetime start_at
    enum status
    uuid lesson_plan_id FK
    uuid milestone_focus_id FK
  }
  HOLIDAYS {
    uuid id PK
    enum scope
    date date_from
    date date_to
  }
  LEADS {
    uuid id PK
    enum source
    string phone_e164
    enum stage
    datetime last_activity_at
    uuid converted_parent_id FK
  }
  LEAD_ACTIVITIES {
    uuid id PK
    uuid lead_id FK
    enum type
  }
  DEMO_BOOKINGS {
    uuid id PK
    uuid lead_id FK
    uuid session_id FK
    enum status
  }
  ENROLMENTS {
    uuid id PK
    uuid child_id FK
    uuid batch_id FK
    int term_no
    date end_date
    int sessions_remaining
    enum status
  }
  ATTENDANCE {
    uuid id PK
    uuid session_id FK
    uuid child_id FK
    uuid enrolment_id FK
    enum kind
    enum status
    bool locked
  }
  COMPENSATION_CREDITS {
    uuid id PK
    uuid enrolment_id FK
    uuid source_attendance_id FK
    enum status
    date expires_at
  }
  COMPENSATION_BOOKINGS {
    uuid id PK
    uuid credit_id FK
    uuid target_session_id FK
    enum status
  }
  BREAK_REQUESTS {
    uuid id PK
    uuid enrolment_id FK
    date from_date
    date to_date
    int fee_paise
    enum status
  }
  BREAK_FEE_SLABS {
    uuid id PK
    int min_sessions
    int fee_paise
  }
  PARENTS {
    uuid id PK
  }
  CHILDREN {
    uuid id PK
  }
  SCHOOLS {
    uuid id PK
  }
```

#### 3.3.3 Finance, B2B and messaging

```mermaid
erDiagram
  PARENTS ||--o{ INVOICES : billed
  SCHOOLS ||--o{ INVOICES : billed
  INVOICES ||--|{ INVOICE_ITEMS : contains
  INVOICES ||--o{ PAYMENTS : "settled by"
  PAYMENTS ||--o{ PAYMENT_EVENTS : "confirmed by"
  ENROLMENTS |o--o| INVOICES : "billed on"
  BREAK_REQUESTS |o--o| INVOICES : "billed on"
  MOBAK_TESTS |o--o| INVOICES : "billed on"
  SCHOOLS ||--o{ SCHOOL_CONTACTS : has
  SCHOOLS ||--o{ SCHOOL_CONTRACTS : signs
  SCHOOLS ||--o{ SCHOOL_PROGRAMS : runs
  SCHOOLS ||--o{ SCHOOL_DOCUMENTS : receives
  SCHOOLS ||--o{ SCHOOL_STUDENTS : lists
  MESSAGE_TEMPLATES ||--o{ NOTIFICATIONS : renders
  USERS ||--o{ NOTIFICATIONS : receives
  ANNOUNCEMENTS ||--o{ NOTIFICATIONS : "fans out"
  USERS ||--o{ AUDIT_LOGS : performs

  INVOICES {
    uuid id PK
    string number UK
    enum bill_to_type
    enum category
    int total_paise
    enum status
    string pdf_storage_key
  }
  INVOICE_ITEMS {
    uuid id PK
    uuid invoice_id FK
    string sac_code
    int unit_price_paise
  }
  PAYMENTS {
    uuid id PK
    uuid invoice_id FK
    enum provider
    string razorpay_payment_id UK
    int amount_paise
    enum status
  }
  PAYMENT_EVENTS {
    uuid id PK
    string provider_event_id UK
    string event_type
    json payload_json
  }
  SCHOOL_CONTRACTS {
    uuid id PK
    uuid school_id FK
    date start_date
    date end_date
    int amount_paise
  }
  SCHOOL_PROGRAMS {
    uuid id PK
    uuid school_id FK
    string academic_year
    string focus_sport
  }
  SCHOOL_DOCUMENTS {
    uuid id PK
    uuid school_id FK
    enum type
    uuid media_id FK
  }
  SCHOOL_STUDENTS {
    uuid id PK
    uuid school_id FK
    string name
    string grade
  }
  MESSAGE_TEMPLATES {
    uuid id PK
    string key UK
    enum channel
    enum wa_category
    enum approval_status
  }
  NOTIFICATIONS {
    uuid id PK
    uuid user_id FK
    uuid template_id FK
    enum status
    datetime scheduled_for
    string dedupe_key UK
  }
  ANNOUNCEMENTS {
    uuid id PK
    json audience_filter_json
  }
  AUDIT_LOGS {
    bigint id PK
    uuid actor_user_id FK
    string action
    string entity_type
    uuid entity_id
    json before_json
    json after_json
  }
  PARENTS {
    uuid id PK
  }
  SCHOOLS {
    uuid id PK
  }
  SCHOOL_CONTACTS {
    uuid id PK
  }
  ENROLMENTS {
    uuid id PK
  }
  BREAK_REQUESTS {
    uuid id PK
  }
  MOBAK_TESTS {
    uuid id PK
  }
  USERS {
    uuid id PK
  }
```

#### 3.3.4 Coach HR, training and levels

```mermaid
erDiagram
  COACHES ||--o| COACH_SENSITIVE : "restricted"
  COACHES ||--o{ COACH_DOCUMENTS : files
  COACHES ||--o{ COACH_COMPENSATION : "paid by"
  COACHES ||--o{ COACH_ASSIGNMENTS : "assigned via"
  SESSIONS ||--o{ COACH_ASSIGNMENTS : staffed
  SCHOOLS ||--o{ COACH_ASSIGNMENTS : staffed
  COACHES ||--o{ COACH_ATTENDANCE : marks
  SESSIONS ||--o{ COACH_ATTENDANCE : "attended by"
  COACHES ||--o{ LEAVES : requests
  COACHES ||--o{ COACH_RATINGS : "rated in"
  COACHES ||--o{ DOSSIER_ACKS : acknowledges
  DOSSIER_DOCUMENTS ||--o{ DOSSIER_ACKS : "acknowledged in"
  TRAININGS ||--o{ TRAINING_ASSIGNMENTS : assigns
  COACHES ||--o{ TRAINING_ASSIGNMENTS : attends
  TRAININGS ||--o{ TRAINING_MATERIALS : includes
  EXTERNAL_FACULTY |o--o{ TRAININGS : delivers
  QUIZZES |o--o{ TRAININGS : assesses
  QUIZZES ||--o{ QUIZ_ATTEMPTS : "attempted in"
  COACHES ||--o{ QUIZ_ATTEMPTS : takes
  COACHES ||--o{ CREDIT_LEDGER : earns
  TRAINING_ASSIGNMENTS |o--o{ CREDIT_LEDGER : awards
  COACH_LEVELS ||--o{ COACHES : "current level"

  COACHES {
    uuid id PK
    uuid user_id FK
    string display_name
    uuid current_level_id FK
    int credits_total
    bool is_trainee
  }
  COACH_SENSITIVE {
    uuid coach_id PK
    string aadhaar_last4
    bytes aadhaar_enc
    string pan_last4
    bytes pan_enc
    bytes bank_account_enc
    string ifsc
  }
  COACH_DOCUMENTS {
    uuid id PK
    uuid coach_id FK
    enum doc_type
    enum sensitivity
    string storage_key
  }
  COACH_COMPENSATION {
    uuid id PK
    uuid coach_id FK
    enum pay_type
    int rate_paise
    date effective_from
  }
  COACH_ASSIGNMENTS {
    uuid id PK
    uuid coach_id FK
    uuid session_id FK
    uuid school_id FK
    enum role
    uuid assigned_by FK
  }
  COACH_ATTENDANCE {
    uuid id PK
    uuid coach_id FK
    uuid session_id FK
    datetime check_in_at
  }
  LEAVES {
    uuid id PK
    uuid coach_id FK
    date date_from
    date date_to
    enum status
  }
  COACH_RATINGS {
    uuid id PK
    uuid coach_id FK
    string period
    json scores_json
  }
  DOSSIER_DOCUMENTS {
    uuid id PK
    string title
    int version
  }
  DOSSIER_ACKS {
    uuid coach_id FK
    uuid dossier_document_id FK
    datetime last_opened_at
    datetime acknowledged_at
  }
  TRAININGS {
    uuid id PK
    enum mode
    bool compulsory
    int credits
    date deadline
  }
  TRAINING_MATERIALS {
    uuid id PK
    uuid training_id FK
    enum kind
  }
  TRAINING_ASSIGNMENTS {
    uuid id PK
    uuid training_id FK
    uuid coach_id FK
    enum status
  }
  EXTERNAL_FACULTY {
    uuid id PK
    string name
  }
  QUIZZES {
    uuid id PK
    int pass_mark
  }
  QUIZ_ATTEMPTS {
    uuid id PK
    uuid quiz_id FK
    uuid coach_id FK
    int score
    bool passed
  }
  CREDIT_LEDGER {
    uuid id PK
    uuid coach_id FK
    int delta
    string reason
  }
  COACH_LEVELS {
    uuid id PK
    int ordinal
    int min_credits
    string theme_color
  }
  SESSIONS {
    uuid id PK
  }
  SCHOOLS {
    uuid id PK
  }
```

#### 3.3.5 Progression, media and operations

```mermaid
erDiagram
  CHILDREN ||--o{ CHILD_BADGES : earns
  BADGES ||--o{ CHILD_BADGES : "awarded as"
  BADGES ||--o{ MILESTONES : groups
  CHILDREN ||--o{ CHILD_MILESTONES : achieves
  MILESTONES ||--o{ CHILD_MILESTONES : "observed as"
  SESSIONS ||--o{ CHILD_MILESTONES : "observed in"
  CHILDREN ||--o{ OBSERVATIONS : "assessed in"
  OBSERVATION_TRAITS ||--o{ OBSERVATIONS : axis
  CHILDREN ||--o{ MOBAK_TESTS : takes
  MOBAK_TESTS ||--|{ MOBAK_RESULTS : records
  CHILDREN ||--o{ CERTIFICATES : receives
  SESSIONS ||--o{ MEDIA : captures
  MEDIA ||--o{ MEDIA_CHILDREN : tags
  CHILDREN ||--o{ MEDIA_CHILDREN : "appears in"
  LESSON_PLANS ||--o{ SESSIONS : guides
  LESSON_PLANS ||--o{ LESSON_PLAN_RATINGS : rated
  SESSIONS ||--o{ SESSION_REPORTS : "reported in"
  USERS ||--o{ TICKETS : raises
  TICKETS ||--o{ TICKET_COMMENTS : threads
  USERS ||--o{ FEEDBACK : gives
  CENTERS ||--o{ CENTER_EQUIPMENT : stocks
  EQUIPMENT_ITEMS ||--o{ CENTER_EQUIPMENT : "stocked as"
  EQUIPMENT_ITEMS ||--o{ EQUIPMENT_REQUESTS : requested
  CENTERS ||--o{ EQUIPMENT_REQUESTS : "raised at"

  CHILD_BADGES {
    uuid child_id FK
    uuid badge_id FK
    enum status
    int progress_pct
  }
  BADGES {
    uuid id PK
    string name
    int sequence
  }
  MILESTONES {
    uuid id PK
    enum category
    uuid badge_id FK
  }
  CHILD_MILESTONES {
    uuid id PK
    uuid child_id FK
    uuid milestone_id FK
    bool observed
    enum status
    uuid confirmed_by FK
  }
  OBSERVATION_TRAITS {
    uuid id PK
    string name
  }
  OBSERVATIONS {
    uuid id PK
    uuid child_id FK
    uuid trait_id FK
    int score
    uuid confirmed_by FK
  }
  MOBAK_TESTS {
    uuid id PK
    uuid child_id FK
    enum status
    uuid invoice_id FK
  }
  MOBAK_RESULTS {
    uuid id PK
    uuid mobak_test_id FK
    string item_code
    int score
  }
  CERTIFICATES {
    uuid id PK
    uuid child_id FK
    string quarter
    string pdf_storage_key
  }
  MEDIA {
    uuid id PK
    enum kind
    string storage_key
    string stream_uid
    enum status
    enum visibility
  }
  MEDIA_CHILDREN {
    uuid media_id FK
    uuid child_id FK
  }
  LESSON_PLANS {
    uuid id PK
    date week_start
    string focus_sport
  }
  LESSON_PLAN_RATINGS {
    uuid lesson_plan_id FK
    uuid coach_id FK
    int rating
  }
  SESSION_REPORTS {
    uuid id PK
    uuid session_id FK
    uuid coach_id FK
  }
  TICKETS {
    uuid id PK
    enum kind
    enum department
    enum status
  }
  TICKET_COMMENTS {
    uuid id PK
    uuid ticket_id FK
    bool internal
  }
  FEEDBACK {
    uuid id PK
    enum target_type
    uuid target_id
    enum review_status
  }
  EQUIPMENT_ITEMS {
    uuid id PK
    string name
  }
  CENTER_EQUIPMENT {
    uuid id PK
    uuid center_id FK
    uuid equipment_item_id FK
    int qty_good
    int qty_damaged
  }
  EQUIPMENT_REQUESTS {
    uuid id PK
    uuid center_id FK
    uuid equipment_item_id FK
    enum type
    int qty
    enum status
  }
  CHILDREN {
    uuid id PK
  }
  SESSIONS {
    uuid id PK
  }
  CENTERS {
    uuid id PK
  }
  USERS {
    uuid id PK
  }
```

### 3.4 Business rules enforced in the domain layer (and covered by unit tests)

| Rule | Source | Implementation |
|---|---|---|
| Lead is "active" if under 14 days old | Admin #2a | Derived column or view, not stored |
| Lead becomes LOST after 30 days without a response, at any pre-conversion stage | Admin #2c | Nightly job: `last_activity_at < now()-30d AND stage NOT IN (CONVERTED, LOST, CLOSED)` |
| Comp booking needs at least 24 h lead time, an available credit, a target before enrolment end and an age-appropriate program | Admin #14, Parent #10 | `CompensationService.request()` validations. The button is disabled when credits = 0. |
| Comp credit counts towards total assigned classes | Admin #14b | Attending a comp session increments `sessions_attended` on the source enrolment |
| Break needs more than 2 consecutive sessions. Sessions are frozen (locked) and the end date is extended by the number of frozen sessions mapped onto the batch calendar. | Admin #16, Parent #11 | `BreakService.confirm()` in one transaction |
| Only a super coach can assign coaches. Coaches on approved leave cannot be selected. | Admin #19d, Super Coach #4 | Policy check + query filter + DB trigger guard on `coach_assignments.assigned_by` role |
| Leave: super coach recommends, admin approves | Super Coach #4 | State machine |
| Parent sees milestones, observations and MOBAK results only after super coach confirmation | Parent #6, #15 | Status filter in parent read models |
| Parent feedback about a coach is visible to the coach only after super coach approval | Coach #6 | `feedback.review_status` |
| Session media is visible to parents only after approval, and only for children with consent | Super Coach #8 | `media.status = APPROVED` + consent join |

---

## 4. Security and compliance

### 4.1 RBAC design

**Roles:** `SUPER_ADMIN` (owner), `ADMIN_B2C`, `ADMIN_B2B`, `SUPER_COACH`, `COACH`, `PARENT`, `SCHOOL_CONTACT`. A user can hold several roles. The active role is chosen per session.

**Three layers of enforcement:**

1. **Route gate (middleware):** `/admin/**` needs an admin role, `/coach/**` needs COACH, and so on. This is coarse and only a convenience. It is not a security boundary on its own.
2. **Policy layer (authoritative):** every Server Action and Route Handler calls `authorize(ctx, permission, resource?)`.
   - `permissions.ts` is a static map from role to permissions, e.g. `attendance:override`, `coach:assign`, `coach.sensitive:read`, `media:approve`.
   - `scopes.ts` holds relationship predicates that become Prisma `where` fragments:
     - `PARENT` → children where `guardianships.parent_id = me`
     - `COACH` → sessions with a `coach_assignments` row for me (±1 day window for roster) → children with attendance in those sessions
     - `SUPER_COACH` → all coaching data, but **no** finance or sensitive data
     - `SCHOOL_CONTACT` → `school_id = my school`
     - `ADMIN_B2B` → schools domain; `ADMIN_B2C` → centres domain
   - All data access goes through repositories that **require** a scope argument, so an unscoped query is impossible to write by accident. A lint rule bans direct `prisma.child.findMany` outside `packages/core/repos`.
3. **Database defence in depth:** the app connects as a role with no SELECT on `coach_sensitive` and `kyc` document rows. A separate Prisma client using a `sensitive_reader` DB role is instantiated **only** inside `SensitiveDataService`, which re-checks the admin permission and writes `VIEW_SENSITIVE` to the audit log. Postgres RLS is optional for phase 2.

**Indicative permission matrix (excerpt)**

| Capability | Admin B2C | Admin B2B | Super Coach | Coach | Parent | School |
|---|---|---|---|---|---|---|
| Leads / demos CRUD | ✔ | schools only | – | mark demo attendance | own demo booking | – |
| Centres / programs / batches CRUD | ✔ | school batches | view | view (own) | view (own) | view (own) |
| Assign coaches | **✘ (locked)** | **✘** | ✔ | – | – | view |
| Attendance mark | override + reason | override (school) | view | own sessions | view own child | view school |
| Coach profile (non-sensitive) | ✔ | ✔ | ✔ | own | public profile of own child's coaches | assigned coaches (public) |
| Coach PAN / Aadhaar / bank / pay | ✔ (audited reveal) | ✔ (audited) | **✘** | own (masked by default, reveal with re-auth) | ✘ | ✘ |
| Invoices / revenue | ✔ | ✔ (B2B) | ✘ | ✘ | own | own school |
| Media approve | – | – | ✔ | upload | view approved (no download) | view school docs/videos |
| Milestones / observations | view | – | confirm | draft | view confirmed | – |
| Leave | final approve | final approve | recommend | request | – | – |
| Training / levels / lesson plans | view | – | ✔ | view, take quiz, rate plans | – | – |
| Tickets | ✔ | ✔ | assigned dept | raise | raise | raise |
| Audit log | view (SUPER_ADMIN) | – | – | – | – | – |

### 4.2 Field-level restriction

- **Separate tables for sensitive data** (`coach_sensitive`, `coach_compensation`, restricted `coach_documents`). Super coach code paths never join them.
- **DTO projections:** each role has an explicit Zod output schema (e.g. `CoachForSuperCoach`, `CoachForParent`). Server Actions return only `schema.parse(result)`, so a new column added to `coaches` never leaks by default.
- **Masking:** Aadhaar is shown as `XXXX XXXX 1234` and PAN as `XXXXX1234X`. Full values require an admin "Reveal" with a reason, step-up re-authentication (TOTP), a 60-second display, and an audit entry.
- **Child special-needs and medical notes** are encrypted. They are visible to admin, super coach and the assigned coach (needed for safe coaching), never to other parents, and they are excluded from exports by default.
- **Tests:** a snapshot test per role per endpoint asserts that forbidden fields are absent.

### 4.3 Encryption

| Data | At rest | In app |
|---|---|---|
| Whole database | Supabase disk encryption (AES-256) | TLS 1.2+ everywhere, `sslmode=require` |
| Sensitive columns (`*_enc`) | **Envelope encryption:** per-record DEK (AES-256-GCM), wrapped by a KEK held in **AWS KMS (ap-south-1)**, or as a phase 1 fallback a 32-byte master key in Vercel encrypted env with rotation support (`key_id` stored with ciphertext) | Decrypted only inside `SensitiveDataService` |
| KYC files (Aadhaar/PAN/bank proof/contracts) | Separate private `kyc-vault` bucket. Files are **encrypted client-side by the server before upload** (streaming AES-GCM), so a storage leak yields ciphertext only. | Downloaded through an app proxy route that decrypts and streams with `Content-Disposition: inline`, admin only, audited |
| Backups | Encrypted by provider + our own logical dumps encrypted with `age`/GPG before off-site copy | |
| Secrets | Vercel / Supabase encrypted env vars, separate per environment. Nothing in Git (gitleaks in CI). | |

### 4.4 Aadhaar-specific handling

The Aadhaar Act and UIDAI rules restrict storage of full Aadhaar numbers by entities that are not authorised to perform authentication.

- Collect only a **masked Aadhaar** copy (first 8 digits hidden) for identity/address proof, and store only `aadhaar_last4`. Do not store the full 12-digit number unless legal counsel confirms there is a need.
- Never use Aadhaar as an identifier or lookup key.
- Retain KYC only for the employment period plus the statutory retention period (confirm with the client's CA, typically 8 years for financial records under the Income Tax Act / Companies Act for payroll. KYC images may need less). Purge with an auditable job.

### 4.5 Audit logging

- **What is logged:** all create/update/delete on business entities (Prisma client extension captures the before/after diff), plus explicit events: logins and failed logins, role switch, attendance override (with the mandatory reason from the confirmation dialog, Admin #5d), sensitive data reveal, document download, export, approval/rejection actions, template sends, consent changes, payment state changes.
- **Integrity:** `audit_logs` allows INSERT only (DB grants + trigger). Monthly partitions. Optional hash chain (`prev_hash`) to make tampering evident. Logs are kept for at least 3 years. Older partitions are exported to cold storage.
- **UI:** SUPER_ADMIN gets an audit viewer with filters by entity, actor and date, and a per-record "history" tab (Admin #5e "all version changes, access details").

### 4.6 India DPDP Act 2023 (with DPDP Rules 2025): children's data

> Not legal advice. The client should get a short legal review before go-live. The DPDP Rules were notified in Nov 2025 with phased commencement (most Data Fiduciary obligations apply about 18 months after notification, around mid-2027). Designing for them now avoids a re-build.

| Obligation | Design response |
|---|---|
| **Verifiable parental consent for anyone under 18** (s.9(1), Rules on verifiable consent) | Consent is captured from the parent, who is a verified adult. We verify via OTP to the parent's mobile and the T&C/consent pop-up at first login. For the website enquiry form, collect **the minimum needed** (parent name, phone, child age, program) under a "contact me" purpose, with a clear notice, and no child name required at enquiry stage. Full consent (per purpose, versioned) is captured at onboarding **before** child profile data, photos or assessments are processed. `consents` table records evidence. |
| **Notice** (s.5) | A plain-language privacy notice per purpose is shown at collection and is available in the portal. English first, other scheduled languages on request (Rules require the option). |
| **Purpose limitation and data minimisation** | Address and photo are optional (matches Parent #2). Special-needs notes are optional and encrypted. School students get name/grade only. |
| **No tracking, behavioural monitoring or targeted advertising directed at children** (s.9(3)) | No ad pixels, retargeting or third-party analytics in the parent/child portal. Product analytics only on the public site and staff portals. **Flag:** the habit/behaviour observations radar (Parent #6) and milestone tracking could be read as "behavioural monitoring". The Rules carve out some exemptions (e.g. for educational institutions and child-care in the interest of the child's well-being/safety). Little Spartans should confirm with counsel whether an exemption applies. In any case: treat it as a developmental assessment shared only with the parent, use explicit `PROGRESS_ASSESSMENT` consent, use it for no other purpose, and let the parent opt out. |
| **Photos and videos of children** | Separate consents for capture and for display to other parents in the batch. Tagging (`media_children`) enforces this at query time. No public website use without a separate explicit consent. |
| **Rights: access, correction, erasure, grievance, nominee** (ss.11-14) | Parent portal "My data" page: download JSON/PDF of child data, request correction, request deletion (workflow with admin; financial records retained under legal obligation). Grievance officer contact is published. SLA tracked as a ticket type. |
| **Retention and erasure** | Erase when the purpose is served or consent is withdrawn. Policy: inactive child (no enrolment for 24 months, configurable) → notify the parent and then anonymise progress data. Leads never converted → purge PII after 12 months. Rules also require notice before erasure. |
| **Security safeguards and breach notification** (s.8(5)-(6)) | Encryption, access control, audit logs, and logs kept at least 1 year (Rules). Documented breach runbook: notify the Data Protection Board and affected parents **without delay, with a detailed report within 72 hours** (Rules). Contact list and templates prepared in advance. |
| **Processors** | Sign DPAs with Supabase, Vercel, Cloudflare, Inngest, WhatsApp BSP, Razorpay, Sentry. Keep primary data in India (Supabase Mumbai, Stream). Avoid sending child PII to Sentry (scrub with `beforeSend`) and to Inngest event payloads (send IDs only). |
| **Cross-border transfer** | Permitted except to countries the government restricts. We still keep data at rest in India as good practice and for client comfort. Vercel functions run in Mumbai, while some edge/CDN processing is global. |

### 4.7 Media: signed URLs and view-only playback

- All buckets are **private**. Nothing is public except approved website marketing images, which are copied to a separate public bucket.
- **Photos:** the server checks authorisation, then issues a **5-minute signed URL**, rendered via a `next/image` proxy. Resized, watermarked derivatives (parent name + date, light diagonal) are generated by a job. Originals are never served to parents.
- **Videos:** Cloudflare Stream with `requireSignedURLs=true`. The server mints a **short-lived JWT** (e.g. 1 h) bound to the video. Playback is HLS in the Stream player with no download button, and `allowedOrigins` is restricted to our domain.
- **UI deterrents:** `controlsList="nodownload"`, disabled context menu and drag. **Be explicit with the client** that no web technology can prevent screenshots or screen recording. Watermarking deters misuse and makes leaks traceable.
- Coach uploads go **directly to storage via presigned upload URLs** (resumable/TUS for video), land in the `PENDING_REVIEW` state, and are scanned (MIME sniffing; size limits: photo 15 MB, video 500 MB). EXIF/GPS is stripped from photos on processing to protect venue/child location.

### 4.8 Authentication hardening

- Argon2id password hashing (Better Auth default is scrypt, which is acceptable). Lockout and backoff after failed attempts. Cloudflare Turnstile on public forms and login.
- **MFA (TOTP) mandatory** for SUPER_ADMIN, ADMIN_*, SUPER_COACH. Optional for coaches and parents.
- Session cookies are `HttpOnly`, `Secure`, `SameSite=Lax`, with a 30-day sliding expiry for parents and coaches and 7 days for admins. Admins can revoke sessions.
- Security headers: strict CSP (nonce-based), HSTS, `X-Frame-Options: DENY` (except the Razorpay checkout frame), Referrer-Policy.
- OWASP ASVS L2 as the checklist. Run a third-party or automated (ZAP) scan before launch. Dependabot + `pnpm audit` in CI.

### 4.9 Backups and disaster recovery

| Item | Policy |
|---|---|
| Database | Supabase **PITR (7-day window)** + daily automated backups. **Nightly logical `pg_dump`** via GitHub Actions/Inngest cron, encrypted, to a **separate account** (e.g. Cloudflare R2 or AWS S3 Mumbai, Object Lock 30 days). Retain 30 daily + 12 monthly copies. |
| Storage | Nightly sync of buckets to the off-site bucket (rclone). Versioning enabled. KYC is already ciphertext. |
| Targets | **RPO ≤ 15 min** (PITR), **RTO ≤ 4 h**. |
| Restore drill | Quarterly restore into staging, plus an automated nightly "restore smoke test" of the latest dump into an ephemeral Postgres with row counts compared. |
| Encryption keys | KEK in KMS with deletion protection. The master key is escrowed offline with the client (sealed). Losing the key means losing the KYC data, so document this. |

---

## 5. Integration design

### 5.1 Lead capture: what can realistically be automated

| Channel | Automation level | How |
|---|---|---|
| **Website** (enquiry + demo booking) | **Full** | Native forms → `LeadService`. UTM params and `gclid`/`fbclid` captured. De-duplicated by phone. Highlighted as "action needed" (Admin #7d). |
| **WhatsApp inbound** | **Full for capture, partial for qualification** | The BSP webhook (`message.received`) on the business number. An unknown `wa_id` creates a `Lead(source=WHATSAPP)` with the phone number already known. A WhatsApp **chatbot flow or WhatsApp Flows form** (BSPs support this) asks child age, program and centre, then offers demo slots from our API (`GET /api/public/demo-slots`) → booking. Click-to-WhatsApp ads also pass the ad referral in the webhook. |
| **Instagram DMs** (answers the red question in Admin #9) | **Partial: auto-create, then admin triage** | Requires an Instagram **Professional (Business/Creator) account** connected to a Facebook Page, a Meta app with **Instagram messaging permissions** (`instagram_business_manage_messages` / `instagram_manage_messages`), and **Meta App Review + business verification** (allow 2-4 weeks). Webhook `messages` → create `Lead(source=INSTAGRAM, source_ref=IGSID)` with the IG handle. **Limitation:** we only receive the IG-scoped user ID and handle, not a phone number. So the lead is "incomplete" until the admin or an auto-reply obtains a phone number. Use an **automated reply** (allowed within the 24 h window) with the website enquiry link carrying `?src=ig&ref=<igsid>` so the form submission merges into the same lead. Also: Instagram **Lead Ads** (via Meta Lead Ads webhooks `leadgen`) are fully automatable, with phone included. Comments are not worth automating in phase 1. |
| **Phone / walk-in** | Manual | Admin "Quick add lead" form (3 fields). Optional later: an IVR/virtual number provider (Exotel, MyOperator) webhook creates a lead from missed calls. |
| **Simpler fallback** | | Many BSPs (AiSensy/Interakt) bundle Instagram DM inbox integration. If Meta App Review blocks us, use the BSP's IG inbox + their webhook/Zapier-style export into our `/api/leads/ingest` endpoint. |

### 5.2 WhatsApp Business API

**Provider choice**

| Option | Pros | Cons | Fit |
|---|---|---|---|
| **Meta Cloud API (direct)** | No markup (pay Meta's per-message rates only), full control, newest features first | Must build the shared inbox, template management UI and opt-out handling ourselves. Business verification and the app setup are done by us. | Phase 2 cost optimisation, or if the client wants no BSP fees |
| **AiSensy** | Low cost, simple UI, team inbox, campaign/broadcast, chatbot flows, API + webhooks, popular with Indian SMBs | API is less flexible than Gupshup. Platform fee. | **Recommended for phase 1** (admin team gets an inbox immediately) |
| **Interakt (Jio Haptik)** | Similar to AiSensy, good inbox, catalogue/commerce, Razorpay payment link integration | Platform fee. API rate limits. | Equal alternative to AiSensy |
| **Gupshup** | Robust high-volume API, enterprise grade | More developer setup, less "out of the box" inbox for small teams | Choose if the volume or API depth needed is high |

Our code depends on `MessagingProvider { sendTemplate(), sendSession(), verifyWebhook(), parseInbound() }`, with adapters for `aisensy`, `interakt`, `meta`. Template names, languages and variables live in `message_templates`, so switching provider is a configuration change, not a rewrite.

**Template constraints to design around**

- **Business-initiated messages outside the 24-hour customer-service window must use a pre-approved template.** Every automated message in the PDF (demo confirmation, demo follow-up 4-5 h later, welcome, cancellations, holidays, comp/break confirmations, renewal reminders) is business-initiated, so **every one needs a template** submitted and approved (usually minutes to 48 h). Templates are per language.
- **Categories:** *Utility* (transactional: confirmations, reminders, schedule changes) is cheaper and less restricted. *Marketing* (promotions, re-engagement, "come back and rebook" offers) costs more, can be throttled by Meta's per-user frequency caps, and users can opt out. Meta **re-categorises** templates it judges promotional. Keep utility templates strictly transactional. Example: the "demo not attended, rebook?" message is borderline, so word it as a rescheduling service message.
- **Variables:** fixed `{{1}}` placeholders. Avoid templates that are mostly variables (often rejected). URL buttons can have a dynamic suffix (e.g. `https://ls.in/r/{{1}}` for a rebook link).
- **Opt-in:** record WhatsApp opt-in (website checkbox, onboarding). Honour STOP/opt-out (`notifications.status=SKIPPED_NO_CONSENT`).
- **Quality rating and messaging limits:** new numbers start with limited daily business-initiated conversations (tiered, rising with good quality). Bulk admin announcements (Admin #13c) must respect this. Throttle via Inngest concurrency.
- **Free-form text** (e.g. admin replies) only inside 24 h of the parent's last message. This is handled in the BSP inbox.
- **Lead time:** templates still "to be designed" (Admin #10, #11, #13, #14, #16) are on the **critical path**. Collect the copy early and submit in week 1-2 of development.
- **Fallback:** if a WhatsApp send fails (no WhatsApp account, template paused), always write an in-app notification and optionally send SMS (DLT template) for critical messages only.

**Timed message pattern (Inngest)**

```ts
inngest.createFunction(
  { id: "demo-followup", cancelOn: [{ event: "demo/remarked", match: "data.demoBookingId" }],
    idempotency: "event.data.demoBookingId" },
  { event: "demo/marked" },
  async ({ event, step }) => {
    await step.sleep("wait", jitteredDelay("4h", "1h"));           // 4-5 hrs
    await step.sleepUntil("quiet-hours", nextAllowedSendTime());   // 09:00-20:30 IST
    const demo = await step.run("reload", () => demos.get(event.data.demoBookingId));
    if (demo.status === "ATTENDED") await step.run("send", () => notify("DEMO_ATTENDED_FOLLOWUP", demo));
    if (demo.status === "NO_SHOW")  await step.run("send", () => notify("DEMO_NO_SHOW_REBOOK", demo));
  });
```

### 5.3 Razorpay

- **Checkout flow:** server creates a **Razorpay Order** (`amount`, `currency=INR`, `receipt=invoice.number`, `notes={invoiceId, enrolmentId}`) → client opens Checkout → on success, client posts `razorpay_payment_id`, `razorpay_order_id`, `razorpay_signature` → server **verifies the HMAC-SHA256** (`order_id|payment_id` with the key secret) and shows "processing". **The webhook is the source of truth for fulfilment**, not the client callback.
- **Webhooks** (`/api/webhooks/razorpay`): subscribe to `payment.captured`, `payment.failed`, `order.paid`, `payment_link.paid`, `refund.processed`, `refund.failed` (and `settlement.processed` later for reconciliation).
  - Verify the `X-Razorpay-Signature` header = HMAC-SHA256 of the **raw request body** with the **webhook secret** (different from the API key secret). Read the raw body before any JSON parsing.
  - **Idempotency:** insert into `payment_events` with unique `x-razorpay-event-id`. A duplicate returns 200 with no side effects.
  - Respond **2xx fast** (within a few seconds). Hand processing to Inngest (`payment/captured` event). Razorpay retries failed deliveries, so handlers must be idempotent.
  - **Amount check:** compare the paid amount with the invoice total before activating anything.
- **Payment Links** for admin-initiated dues (break fee, renewals, MOBAK fee, B2B), sent via WhatsApp template. `payment_link.paid` closes the invoice.
- **Auto-capture** is enabled in the Razorpay dashboard.
- **Reconciliation:** a daily job fetches payments from the Razorpay API for the previous day and flags any not matched to `payments`.
- **Refunds:** admin action → Refund API → `refund.processed` → credit note.
- **GST:** invoices carry GSTIN, SAC code (9996 recreational/sporting services or 9992 education, **confirm with the client's CA**), place of supply, CGST/SGST vs IGST. Invoice numbering is gapless per financial year and generated in a DB transaction with `SELECT ... FOR UPDATE` on a counter row.
- Card data never touches our servers (Checkout is hosted by Razorpay), so PCI scope is SAQ-A.

### 5.4 Other integrations

- **Google Maps** links/embeds for centres (no API key needed for links).
- **Calendar (ICS) feeds** for the coach schedule and parent session calendar. A read-only tokenised URL is cheap and very useful.
- **Email** for invoices, login invites and password reset.

---

## 6. Non-functional requirements

### 6.1 Performance

| Target | Value |
|---|---|
| Public site | LCP < 2.5 s and CLS < 0.1 on a mid-range Android over 4G. Lighthouse ≥ 90. SSG/ISR for marketing pages. Images via `next/image` (AVIF/WebP). |
| Portal interactions | p95 server response < 300 ms for reads and < 600 ms for writes (same-region DB). Attendance marking feels instant through an optimistic UI. |
| BI dashboards | < 2 s, from **materialised views** (`mv_lead_funnel_daily`, `mv_enrolment_status`, `mv_revenue_monthly`) refreshed every 15 min, plus on-demand refresh |
| Data volume (3-year estimate) | ~5k children, ~100 coaches, ~50 centres/schools, ~1M attendance rows. This is comfortable for a single Postgres instance with proper indexes (`attendance(session_id)`, `attendance(child_id, session_id)`, `sessions(batch_id, start_at)`, `leads(stage, created_at)`, `notifications(user_id, created_at desc)`). |
| Connection pooling | Supabase Supavisor (transaction mode) for serverless functions. Prisma `directUrl` for migrations. |

### 6.2 Mobile responsiveness and PWA

- **Mobile-first** design. Most parents and all coaches will use phones. Admin screens are desktop-first but must still work on tablets.
- **PWA** (manifest + service worker via Serwist) for the Coach and Parent portals: installable to the home screen, with offline shell.
- **Offline attendance for coaches** (outdoor venues have poor signal): pre-cache today's rosters at login. Marks are queued in IndexedDB and synced when back online, with the server checking `version` for conflicts (last-write-wins, plus an admin-visible conflict flag).
- **Web Push** (Android, and iOS 16.4+ when installed) for new tickets and approvals. WhatsApp stays the primary channel for parents.
- The parent UI follows the brief (Parent #1): playful palette, big tap targets, badge illustrations, child tabs (Parent #3). It needs a dedicated design pass (Figma) before build.
- Accessibility: WCAG 2.1 AA (contrast, focus states, labels). Do not convey meaning by colour alone: every colour highlight (special needs, re-enrolled, demo, comp) also gets an icon or keyword chip. This matches the "colour/keyword" wording in the PDF.

### 6.3 Scalability and reliability

- Stateless Next.js functions scale automatically. The database is the only stateful component: start on Supabase Small compute and scale vertically. Add a read replica only if BI load requires it, which is unlikely.
- Background work is isolated in Inngest with retries, exponential backoff, a dead-letter view and concurrency keys (e.g. per-parent message ordering, global WhatsApp throughput cap).
- Uptime target 99.5% (achievable on managed services). Status page via Better Stack.
- Feature flags (a simple `feature_flags` table or env) for "coming soon" items: store, medals, coupons, recommended doctors and books (Parent #8, #17).

### 6.4 Environments

| Env | Purpose | Infra | Data |
|---|---|---|---|
| **local** | Development | `docker compose` (Postgres 16, MinIO for S3, Inngest Dev Server, Mailpit) | Seed script with synthetic data (Faker). **Never use production data.** |
| **preview** | Per-PR review | Vercel preview deploy + **Supabase branching** (or one shared `preview` DB reset nightly) | Seed data |
| **staging** | UAT with the client, template testing, restore drills | Separate Vercel project/env, separate Supabase project (can be the Free/Small plan), Razorpay **test mode**, WhatsApp **test number / BSP sandbox** | Seed + anonymised snapshot (scrubbing script) if needed |
| **production** | Live | Vercel Pro (bom1) + Supabase Pro (Mumbai, PITR) | Real |

Each environment has its own secrets, Razorpay keys, webhook secrets, encryption keys and storage buckets. Staging WhatsApp sends go only to an allowlist of phone numbers (a guard in the adapter).

### 6.5 CI/CD (GitHub Actions + Vercel)

1. **On PR:** `pnpm install --frozen-lockfile` → `turbo lint typecheck test` → Prisma: `prisma validate` + `prisma migrate diff` (fails on drift; flags destructive migrations for review) → integration tests against a Postgres service container → `next build` → Playwright smoke against the Vercel preview URL → gitleaks + `pnpm audit --prod` + CodeQL.
2. **On merge to `main`:** deploy to **staging** automatically: `prisma migrate deploy` (as a pre-deploy step with a dedicated migration DB user), then the Vercel deploy. Run the full e2e suite against staging.
3. **Production:** promote via a **GitHub Release / manual approval** (environment protection rule) → `prisma migrate deploy` → Vercel promote. Use the **expand/contract** migration pattern so every deploy is backward-compatible and can be rolled back with Vercel instant rollback.
4. Conventional commits + Changesets / release notes for the client.

### 6.6 Testing strategy

| Layer | Tooling | Focus |
|---|---|---|
| Unit | **Vitest** | Domain rules in `packages/core`: lead ageing, comp credit lifecycle, break extension date maths (with holidays), age-band checks, invoice tax maths, level-up thresholds. Target ≥ 90% coverage on `core`. |
| Integration | Vitest + real Postgres (Docker/Testcontainers) | Repositories + transactions, unique/CHECK constraints, audit log capture, concurrent comp bookings (capacity race), invoice number gaplessness |
| **Authorisation tests** | Table-driven: every Server Action × every role → expected allow/deny, plus field-leak snapshot tests | The most important suite, given children's data and KYC |
| Contract | Recorded Razorpay / BSP / Instagram webhook payloads (fixtures) | Signature verification, idempotency, malformed payloads |
| Jobs | Inngest test engine (`@inngest/test`) | Demo follow-up timing, cancellation on re-mark, quiet hours |
| E2E | **Playwright** (mobile + desktop viewports) | Critical journeys: website enquiry → demo → mark → payment (Razorpay test mode) → parent login + T&C → attendance → comp booking → break; coach offline attendance; super coach media approval; admin attendance override with audit |
| Visual / accessibility | Playwright screenshots + axe-core | Parent portal UI, colour highlights |
| Performance | k6 smoke (attendance marking burst at 5-7 pm peak), Lighthouse CI on the public site | |
| Security | OWASP ZAP baseline on staging, dependency scanning; manual pen test of auth and IDOR before launch | |
| UAT | Client walkthrough scripts per role on staging | Sign-off per module |

---

## 7. Repository / folder structure

```text
little-spartans/
├─ apps/
│  └─ web/                              # Single Next.js 15 app (public site + all portals)
│     ├─ app/
│     │  ├─ (marketing)/                # Public website: home, programs, centres, coaches, FAQ, book-demo, enquiry
│     │  ├─ (auth)/                     # login, magic-link, otp, reset-password, accept-terms
│     │  ├─ admin/                      # ADMIN_B2C / ADMIN_B2B
│     │  │  ├─ leads/  demos/  customers/  sessions/  attendance/
│     │  │  ├─ compensations/  breaks/  finance/  invoices/
│     │  │  ├─ coaches/  equipment/  centres/  programs/  batches/
│     │  │  ├─ schools/  messaging/  tickets/  feedback/  audit/  reports/
│     │  ├─ super-coach/                # scheduling/ leaves/ training/ lesson-plans/ media-review/
│     │  │                              # milestones-review/ mobak/ schools/ equipment/ ratings/ sessions/
│     │  ├─ coach/                      # schedule/ class/[sessionId]/ dossier/ profile/ earnings/
│     │  │                              # training/ feedback/ complaints/ equipment/
│     │  ├─ parent/                     # [childId]/dashboard, sessions, progress, attendance,
│     │  │                              # compensations, break, mobak, media, invoices, tickets, feedback, updates
│     │  ├─ school/                     # schedule, plans, reports, sports-day, students, invoices
│     │  └─ api/
│     │     ├─ inngest/route.ts         # Inngest function endpoint
│     │     ├─ webhooks/razorpay/route.ts
│     │     ├─ webhooks/whatsapp/route.ts
│     │     ├─ webhooks/instagram/route.ts
│     │     ├─ public/leads/route.ts    # website/IG-merge lead ingest (Turnstile)
│     │     ├─ public/demo-slots/route.ts
│     │     └─ media/[id]/route.ts      # authorised signed-URL issuer / KYC decrypt proxy
│     ├─ components/                    # app-specific composites (rosters, badge track, radar chart)
│     ├─ middleware.ts                  # session + coarse role gate
│     ├─ inngest/                       # function definitions (thin: call packages/core)
│     ├─ public/  (manifest, icons)     # PWA assets
│     └─ sw.ts                          # Serwist service worker (offline roster/attendance queue)
├─ packages/
│  ├─ db/                               # prisma/schema.prisma, migrations/, seed/, sql/views/*.sql, client factory
│  ├─ core/                             # Domain services + repositories (framework-free)
│  │  ├─ leads/ demos/ enrolment/ attendance/ compensation/ breaks/
│  │  ├─ billing/ coaches/ training/ curriculum/ progression/ mobak/
│  │  ├─ media/ equipment/ tickets/ feedback/ schools/ notifications/ audit/
│  │  └─ shared/ (time-ist.ts, money.ts, errors.ts, events.ts)
│  ├─ auth/                             # Better Auth config, roles, permissions.ts, scopes.ts, dto projections
│  ├─ crypto/                           # envelope encryption, KMS client, file stream encrypt/decrypt
│  ├─ messaging/                        # MessagingProvider interface + adapters: aisensy, interakt, meta, msg91, email
│  ├─ payments/                         # Razorpay client, signature verify, webhook handlers
│  ├─ pdf/                              # react-pdf templates: invoice, certificate, mobak report
│  ├─ storage/                          # S3-compatible client, signed URLs, Cloudflare Stream tokens
│  ├─ ui/                               # shadcn/ui-based design system, theme tokens (parent "playful" theme + staff theme)
│  ├─ validation/                       # shared Zod schemas (inputs + per-role output DTOs)
│  └─ config/                           # eslint (incl. no-unscoped-prisma rule), tsconfig, tailwind preset
├─ tests/
│  ├─ e2e/                              # Playwright specs per role
│  ├─ authz/                            # role × action matrix tests
│  └─ fixtures/webhooks/                # razorpay, whatsapp, instagram payloads
├─ infra/
│  ├─ docker-compose.yml                # postgres, minio, inngest-dev, mailpit
│  ├─ backup/                           # pg_dump + encrypt + upload scripts, restore-verify script
│  └─ runbooks/                         # incident, breach-notification, key-rotation, restore
├─ .github/workflows/                   # ci.yml, deploy-staging.yml, release-prod.yml, nightly-backup.yml
├─ turbo.json  pnpm-workspace.yaml  package.json  .env.example
└─ docs/adr/                            # Architecture Decision Records (stack, BSP choice, auth, encryption)
```

**Why one app instead of five?** Shared auth, components and deploy. Portals are separated by route groups, middleware and policy, not by deployments. If a portal later needs independent scaling or a separate domain (e.g. `schools.littlespartans.co.in`), middleware can rewrite by hostname with no code split.

---

## 8. Suggested delivery phasing (for estimation)

| Phase | Scope | Indicative duration (1-2 devs) |
|---|---|---|
| 0. Foundations | Repo, CI/CD, auth + RBAC, DB core, design system, envs, audit log | 2-3 wks |
| 1. Revenue core (MVP) | Public site, lead CRM (web/WA/phone), demos + automated WA, centres/programs/batches/sessions, coach scheduling (super coach), attendance (coach PWA), Razorpay + invoices, parent onboarding + T&C + dashboard + attendance, notifications/announcements | 8-10 wks |
| 2. Operations | Compensations, break fee, coach HR master + KYC vault, leaves, dossier, tickets/feedback/complaints, equipment, BI dashboards, Instagram capture | 5-6 wks |
| 3. Progression and training | Badges, milestones, observations radar, media approval + view-only gallery, lesson plans, training + MCQ + credits/levels, MOBAK, certificates | 6-8 wks |
| 4. B2B | Schools, contracts, school portal, curriculum docs, sports day, B2B invoicing | 3-4 wks |
| Later | Store/medals/coupons ("coming soon"), in-app lesson plan builder linked to equipment, native app if needed | — |

## 9. Open questions and risks for the client

1. **Password scheme (Admin #3b):** needs sign-off on the magic-link/OTP alternative (see the §0 pushback).
2. **WhatsApp template copy** for every automated message is "to be designed". This is on the critical path because of Meta approval.
3. **Instagram automation** depends on Meta App Review. Fallback: BSP inbox + manual add.
4. **GST:** registration, SAC code, invoice design ("to be finalised", Admin #6). Are break fees and MOBAK fees taxable at the same rate?
5. **Discounts (Admin #15)** are TBD. The schema is ready, but the pricing rules are unknown.
6. **Coach rating scale, badge content, milestone catalogue, observation traits, MOBAK item set and the parent-facing view** are all pending from the client.
7. **Legal review:** DPDP applicability of behavioural observations, consent wording, retention periods, and the Aadhaar storage approach.
8. **Coach pay calculation rules** (hourly vs per session, demo/training sessions paid?) for the "earnings to date" view.
9. **Data migration:** is there existing data (spreadsheets, an existing CRM) to import? Budget for an importer.
10. **Demo-to-paid conversion via WhatsApp automation vs admin** (Admin #10 note). The recommendation is an admin-driven Payment Link sent by a WhatsApp template.
