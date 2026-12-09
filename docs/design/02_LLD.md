# 02 · Low-Level Design (LLD)

**Version:** 1.0 · **Date:** 28 Nov 2026 · Read with `01_HLD.md`.
**Baseline:** the data model in `docs/requirements/03_architecture.md` §3, corrected for scope v1.1 and the Fastify/Prisma stack.

**Changes from `03_architecture.md`**
- **Dropped:** `invoices`, `invoice_items`, `payments`, `payment_events`, `credit_notes`, `discounts/coupons`, `other_bookings`, `schools`, `school_*`, quizzes (Phase 3). Removed `fee_paise` and `gst_rate` from `programs`, `invoice_id` from `enrolments` and `mobak_tests`, `payment_id` from `break_requests`, and `school_id` from `batches`, `coach_assignments` and `focus_sport_assignments`.
- **Added:** `enrolments.source` (`MANUAL`; `PAYMENT` is reserved), `enrolments.payment_note`, `enrolments.activated_by` and `activated_at`; `break_requests.fee_note`; `mobak_tests.fee_note`; `role_permissions`; `auth_sessions`; `demo_bookings.followup_job_id` and `mark_version`; `leads.is_active` (materialised nightly).
- **Renamed:** `leaves` → `coach_leaves`, with statuses aligned to the existing frontend (`coachLeaveService.js`). `coach_compensation` → `coach_pay_rates`, to avoid confusion with child compensation classes.
- **Roles** reduced to `ADMIN`, `SUPER_COACH`, `COACH`, `PARENT`. `break_fee_slabs` keeps `fee_display` text **for information only** (open question: whether to show it at all).

**Conventions:** PK `id uuid` (v7). Every table has `created_at`, `updated_at` and `created_by`. Master data is soft-deleted (`deleted_at`). Transactional rows are never hard-deleted. `*_enc` columns are AES-256-GCM `bytea`. Optimistic locking uses a `version int` on `enrolments`, `attendance` and `compensation_credits`. **CC-01 (row locks, 2026-12-08):** a write that counts seats or looks for clashes and then inserts locks the row it counts against first (`SELECT … FOR UPDATE` via `repos.locks`, `server/src/db/row-locks.ts`), inside the same transaction: the batch for enrolment and make-up session booking, the kid for adding an enrolment, the compensation slot for slot placement, and the coach (in id order) for coach assignment and reschedule carry-over. A second request on the same row waits, then sees the first one's rows, so it gets `BATCH_FULL`, `SESSION_FULL` or `COACH_CLASH` instead of overbooking. Tested in `server/test/concurrency.int.test.ts` (the tests fail when the locks are removed). **CC-02 (rate-limit store, 2026-12-08):** see CC-03 for the limits themselves. With `REDIS_URL` set, every API process shares the counters in Redis (keys `ls-rl:*`); without it each process counts in memory, which is correct for one process. If Redis is unreachable requests are let through (`skipOnError`) and a warning is logged, so a Redis outage cannot take the API down. Tested in `server/test/rate-limit-redis.int.test.ts` (needs `TEST_REDIS_URL`). **CC-03 (rate limits, 2026-12-08):** three limits a minute. (1) Per IP, every request, checked in an `onRequest` hook *before* the session cookie is looked up, so a flood never reaches the database: `RATE_LIMIT_PER_IP_PER_MINUTE`, default 1200 (high because a centre's staff can share one IP). (2) Per signed-in user across all routes (keyed by user id, so changing IP does not reset it; anonymous requests are keyed by IP): `RATE_LIMIT_PER_USER_PER_MINUTE`, default 300. (3) Sign-in endpoints and the public enquiry form: per IP, `LOGIN_RATE_LIMIT_PER_MINUTE`, default 10, on top of per-account lockout. Over the limit: 429 `RATE_LIMITED` with `Retry-After`. Tested in `server/test/rate-limit.int.test.ts`. **GW-01 (proxy trust and caching, 2026-12-08):** `X-Forwarded-For` is trusted only when the request comes from loopback or a private address (Caddy on the Docker network, `trustProxy: ['loopback','uniquelocal']`); from a public address the socket peer is the client IP, so a forged header cannot dodge the per-IP limits if the API port is ever exposed. Every API response carries `Cache-Control: no-store` unless the route sets its own (the check-in photo sends `private, no-store`). Tested in `server/test/gateway.int.test.ts`. **F-07 (timeouts, 2026-12-09):** Postgres cancels any statement running over 15 s (`statement_timeout`, added to `DATABASE_URL` by `createPrismaClient` unless the URL sets its own `options`), so a slow query cannot hold a pooled connection; Fastify gives a client 30 s to send a request (`requestTimeout`) and closes sockets idle for 60 s (`connectionTimeout`); Caddy gives up on the API after 5 s to connect or 35 s without response headers. Tested in `server/test/db-timeouts.int.test.ts` and `gateway.int.test.ts`. **F-10 (auth cleanup job, 2026-12-09):** `infra/jobs.sh` runs `dist/jobs/purge-auth.js` daily; it deletes `auth_sessions` that expired or were revoked, and `auth_tokens` that expired or were used, more than 30 days ago. Rows still usable are never touched. Tested in `server/test/auth-cleanup.int.test.ts`. **F-12 (request id, 2026-12-09):** a client `X-Request-Id` is kept only when it is a UUID; anything else is replaced by a fresh UUID, so callers cannot write arbitrary text into logs or error bodies. Tested in `gateway.int.test.ts`. Times are `timestamptz` (UTC). `date` columns hold IST calendar dates.

---

## 1. Entity-relationship diagrams

### 1.1 Identity & Access, families and consent

```mermaid
erDiagram
  USERS ||--o{ USER_ROLES : has
  ROLE_PERMISSIONS }o--|| USER_ROLES : "grants via role"
  USERS ||--o{ AUTH_SESSIONS : "logs in"
  USERS ||--o| PARENTS : "is a"
  USERS ||--o| COACHES : "is a"
  USERS ||--o{ DOCUMENT_ACCEPTANCES : accepts
  LEGAL_DOCUMENTS ||--o{ DOCUMENT_ACCEPTANCES : "accepted as"
  PARENTS ||--o{ GUARDIANSHIPS : holds
  CHILDREN ||--o{ GUARDIANSHIPS : "cared by"
  CHILDREN ||--o{ CONSENTS : "subject of"
  PARENTS ||--o{ CONSENTS : grants

  USERS {
    uuid id PK
    string email UK "nullable"
    string phone_e164 UK "nullable"
    string password_hash "argon2id, nullable for OTP-only parents"
    enum status "INVITED/ACTIVE/SUSPENDED"
    bool must_reset_password
    string totp_secret_enc
    bool mfa_enabled
    int failed_login_count
    datetime locked_until
    datetime last_login_at
  }
  USER_ROLES {
    uuid id PK
    uuid user_id FK
    enum role "ADMIN/SUPER_COACH/COACH/PARENT"
    datetime granted_at
  }
  ROLE_PERMISSIONS {
    enum role PK
    string permission PK "e.g. attendance:override"
  }
  AUTH_SESSIONS {
    uuid id PK
    uuid user_id FK
    string token_hash UK
    enum active_role
    datetime expires_at
    string ip
    string user_agent
    datetime revoked_at
  }
  PARENTS {
    uuid id PK
    uuid user_id FK
    string full_name
    string phone_e164 UK
    string email
    string relationship
    bool whatsapp_opt_in
    datetime whatsapp_opted_in_at
    text address "optional, BR-36"
  }
  CHILDREN {
    uuid id PK
    string first_name
    string last_name
    date dob
    enum gender "optional"
    uuid photo_media_id FK "optional"
    bool special_needs
    bytes special_needs_notes_enc
    bytes medical_notes_enc
    string age_band_override_reason
    enum status "ACTIVE/INACTIVE/ANONYMISED"
  }
  GUARDIANSHIPS {
    uuid parent_id PK
    uuid child_id PK
    bool is_primary
    bool can_consent
  }
  CONSENTS {
    uuid id PK
    uuid child_id FK
    uuid parent_id FK
    enum purpose "DATA_PROCESSING/PHOTO_VIDEO_CAPTURE/PHOTO_VIDEO_DISPLAY_TO_BATCH/PROGRESS_ASSESSMENT/WHATSAPP_UTILITY/MOBAK"
    string policy_version
    bool granted
    enum method "PORTAL_CHECKBOX/OTP_VERIFIED/PAPER"
    json evidence
    datetime granted_at
    datetime withdrawn_at
  }
  LEGAL_DOCUMENTS {
    uuid id PK
    enum type "TERMS/PARENT_DOS_DONTS/PRIVACY_NOTICE/COACH_CODE"
    string version
    text content_md
    bool requires_acceptance
    datetime published_at
  }
  DOCUMENT_ACCEPTANCES {
    uuid id PK
    uuid user_id FK
    uuid legal_document_id FK
    bool scrolled_to_end
    datetime accepted_at
    string ip
    string user_agent
  }
  COACHES {
    uuid id PK
    uuid user_id FK
  }
```

### 1.2 Leads & Demos, Enrolment & Customers

```mermaid
erDiagram
  LEADS ||--o{ LEAD_ACTIVITIES : logs
  LEADS ||--o{ DEMO_BOOKINGS : books
  DEMO_BOOKINGS |o--o| DEMO_BOOKINGS : "rebook of"
  SESSIONS ||--o{ DEMO_BOOKINGS : "hosts demo"
  PROGRAMS ||--o{ LEADS : "interest"
  CENTERS ||--o{ LEADS : "preferred"
  LEADS |o--o| PARENTS : "converted to"
  LEADS |o--o{ ENROLMENTS : "originated"
  CHILDREN ||--o{ ENROLMENTS : has
  BATCHES ||--o{ ENROLMENTS : contains
  PROGRAMS ||--o{ ENROLMENTS : "for"
  ENROLMENTS |o--o| ENROLMENTS : "renewal of"

  LEADS {
    uuid id PK
    enum source "WEBSITE/WHATSAPP/INSTAGRAM/PHONE/WALK_IN/REFERRAL"
    string source_ref "utm, wa_id, ig handle"
    string parent_name
    string phone_e164
    string email
    string child_name "optional at enquiry"
    int child_age_months
    uuid program_interest_id FK
    uuid preferred_center_id FK
    enum stage "NEW/CONTACTED/DEMO_REQUESTED/DEMO_ATTENDED/DEMO_NO_SHOW/CONVERTED/LOST/CLOSED"
    bool priority_flag "web enquiry needs call-back, LEAD-06"
    bool is_active "created under 14 days ago, nightly"
    datetime last_activity_at
    string lost_reason
    string closed_reason
    uuid owner_user_id FK
    uuid converted_parent_id FK
    datetime converted_at
  }
  LEAD_ACTIVITIES {
    uuid id PK
    uuid lead_id FK
    enum type "CALL/NOTE/WHATSAPP_IN/WHATSAPP_OUT/IG_DM/STAGE_CHANGE/SYSTEM"
    text body
    bool counts_as_response "resets 30-day lost timer"
    uuid actor_user_id FK
    datetime occurred_at
  }
  DEMO_BOOKINGS {
    uuid id PK
    uuid lead_id FK
    uuid session_id FK
    string child_name
    int child_age_months
    enum status "BOOKED/ATTENDED/NO_SHOW/CANCELLED/RESCHEDULED"
    enum booked_via "WEBSITE/ADMIN/WHATSAPP"
    uuid rebook_of_id FK
    uuid marked_by FK
    datetime marked_at
    int mark_version
    string followup_job_id
    datetime followup_sent_at
  }
  ENROLMENTS {
    uuid id PK
    uuid child_id FK
    uuid batch_id FK
    uuid program_id FK
    uuid lead_id FK "nullable"
    uuid renewal_of_id FK "nullable"
    int term_no "1 first, 2+ re-enrolled, BR-12"
    enum source "MANUAL (PAYMENT reserved)"
    text payment_note "free text, not accounting"
    date start_date
    date base_end_date
    date end_date "base plus break extensions, re-enrolment date"
    int sessions_total
    int sessions_attended
    int sessions_remaining
    enum status "SCHEDULED/ACTIVE/ON_BREAK/COMPLETED/CANCELLED"
    uuid activated_by FK
    datetime activated_at
    int version
  }
  SESSIONS {
    uuid id PK
  }
  PROGRAMS {
    uuid id PK
  }
  CENTERS {
    uuid id PK
  }
  BATCHES {
    uuid id PK
  }
  PARENTS {
    uuid id PK
  }
  CHILDREN {
    uuid id PK
  }
```

Derived and display rules:
- **Out-of-age-band flag** (BR-11) is derived from `children.dob` against `programs.min_age_months` and `max_age_months` on the session date.
- **Re-enrolled colour** (BR-12) comes from `term_no > 1`.
- **Expiring soon** (BR-13) means `end_date <= today + 14`.

### 1.3 Classes & Scheduling, Attendance, Compensation & Breaks

```mermaid
erDiagram
  CENTERS ||--o{ BATCHES : hosts
  PROGRAMS ||--o{ BATCHES : "taught as"
  BATCHES ||--o{ SESSIONS : "occurs as"
  HOLIDAYS }o--o{ SESSIONS : blocks
  SESSIONS ||--o{ COACH_ASSIGNMENTS : staffed
  COACHES ||--o{ COACH_ASSIGNMENTS : "assigned"
  SESSIONS ||--o{ ATTENDANCE : "roster row"
  CHILDREN ||--o{ ATTENDANCE : "marked in"
  ENROLMENTS ||--o{ ATTENDANCE : counts
  DEMO_BOOKINGS |o--o| ATTENDANCE : "demo row"
  COMPENSATION_BOOKINGS |o--o| ATTENDANCE : "comp row"
  BREAK_REQUESTS |o--o{ ATTENDANCE : freezes
  SESSIONS ||--o{ COACH_ATTENDANCE : "attended by"
  COACHES ||--o{ COACH_ATTENDANCE : marks
  ENROLMENTS ||--o{ COMPENSATION_CREDITS : earns
  ATTENDANCE ||--o| COMPENSATION_CREDITS : "missed class"
  COMPENSATION_CREDITS ||--o| COMPENSATION_BOOKINGS : "redeemed by"
  SESSIONS ||--o{ COMPENSATION_BOOKINGS : target
  ENROLMENTS ||--o{ BREAK_REQUESTS : pauses

  CENTERS {
    uuid id PK
    string name UK
    text address
    decimal geo_lat
    decimal geo_lng
    enum venue_type "INDOOR/OUTDOOR/MIXED"
    text space_details
    string venue_manager_name
    string venue_manager_phone
    enum status "ACTIVE/INACTIVE"
  }
  PROGRAMS {
    uuid id PK
    string name UK "e.g. Multi-Sports Movers"
    string family "MULTI_SPORTS/GYMNASTICS/YOGA/JUDO"
    int min_age_months
    int max_age_months
    int default_sessions_total
    int term_weeks
    text description_md
    text philosophy_md
    text structure_md
    enum status "ACTIVE/INACTIVE"
  }
  BATCHES {
    uuid id PK
    uuid program_id FK
    uuid center_id FK
    string name
    string days_of_week "ISO days CSV e.g. 2,4"
    string start_time "HH:mm IST"
    string end_time "HH:mm IST"
    int capacity
    date valid_from
    date valid_to
    enum status "ACTIVE/PAUSED/CLOSED"
  }
  SESSIONS {
    uuid id PK
    uuid batch_id FK
    date session_date "IST"
    datetime start_at "UTC"
    datetime end_at "UTC"
    enum status "SCHEDULED/COMPLETED/CANCELLED/RESCHEDULED/HOLIDAY"
    uuid rescheduled_to_session_id FK
    string cancel_reason
    uuid lesson_plan_id FK
    string focus_area
    text outline_md
    datetime plan_published_at
  }
  HOLIDAYS {
    uuid id PK
    enum scope "GLOBAL/CENTER/BATCH"
    uuid scope_id
    date date_from
    date date_to
    enum reason "PUBLIC/RAIN/OTHER"
    string note
  }
  COACH_ASSIGNMENTS {
    uuid id PK
    uuid coach_id FK
    uuid session_id FK
    uuid batch_id FK "set when created from recurrence"
    enum role "COACH_1/COACH_2/COACH_3/DEMO/TRAINEE"
    string recurrence_group_id
    enum recurrence "ONE_OFF/DAILY/WEEKLY/MONTHLY"
    uuid assigned_by FK "must hold SUPER_COACH"
    enum status "ACTIVE/REMOVED"
  }
  ATTENDANCE {
    uuid id PK
    uuid session_id FK
    uuid child_id FK "null for demo-only lead"
    uuid enrolment_id FK "regular and comp rows"
    uuid demo_booking_id FK
    uuid compensation_booking_id FK
    uuid break_request_id FK
    enum kind "REGULAR/DEMO/COMPENSATION"
    enum status "UNMARKED/PRESENT/ABSENT/ON_BREAK/CANCELLED"
    bool locked "true while ON_BREAK"
    uuid marked_by FK
    datetime marked_at
    int version
  }
  COACH_ATTENDANCE {
    uuid id PK
    uuid session_id FK
    uuid coach_id FK
    datetime check_in_at
    datetime check_out_at
    decimal check_in_lat
    decimal check_in_lng
    uuid check_in_photo_media_id FK
    enum status "PRESENT/LATE/ABSENT"
  }
  COMPENSATION_CREDITS {
    uuid id PK
    uuid enrolment_id FK
    uuid source_attendance_id FK "unique"
    enum origin "ABSENCE/LS_CANCELLATION/ADMIN_GRANT"
    enum status "AVAILABLE/HELD/USED/EXPIRED/VOID"
    date expires_on "enrolment end_date"
    int version
  }
  COMPENSATION_BOOKINGS {
    uuid id PK
    uuid credit_id FK
    uuid child_id FK
    uuid target_session_id FK
    enum requested_by_role "PARENT/ADMIN"
    enum status "REQUESTED/CONFIRMED/REJECTED/CANCELLED/ATTENDED/MISSED"
    string decision_reason
    uuid decided_by FK
    datetime decided_at
  }
  BREAK_REQUESTS {
    uuid id PK
    uuid enrolment_id FK
    date from_date
    date to_date
    int sessions_affected "at least 3, BR-21"
    date new_end_date "computed at approval"
    enum status "REQUESTED/APPROVED/REJECTED/CANCELLED/REVOKED"
    enum requested_by_role "PARENT/ADMIN"
    text fee_note "offline collection note"
    string decision_reason
    uuid decided_by FK
    datetime decided_at
  }
  BREAK_FEE_SLABS {
    uuid id PK
    int min_sessions
    int max_sessions
    string fee_display "info only, paid offline"
    date active_from
  }
  ENROLMENTS {
    uuid id PK
  }
  CHILDREN {
    uuid id PK
  }
  COACHES {
    uuid id PK
  }
  DEMO_BOOKINGS {
    uuid id PK
  }
```

**Constraints**
- `attendance`: UNIQUE(`session_id`, `child_id`) where `child_id` is not null, and UNIQUE(`demo_booking_id`).
- `coach_assignments`: UNIQUE(`session_id`, `coach_id`) where status is ACTIVE. A DB trigger rejects inserts where `assigned_by` does not hold `SUPER_COACH`, as defence in depth for BR-23.
- `compensation_credits`: UNIQUE(`source_attendance_id`).
- **Roster** for a session = `attendance` rows ordered by `kind` (DEMO first, BR-07), then COMPENSATION, then REGULAR. ON_BREAK rows are rendered greyed out and locked.

### 1.4 Coaching (coach master, leave, training, levels, lesson plans, dossier)

```mermaid
erDiagram
  COACHES ||--o| COACH_SENSITIVE : "restricted KYC"
  COACHES ||--o{ COACH_DOCUMENTS : files
  COACHES ||--o{ COACH_PAY_RATES : "paid at"
  COACHES ||--o{ COACH_LEAVES : requests
  COACHES ||--o{ COACH_RATINGS : "rated in"
  COACH_LEVELS ||--o{ COACHES : "current level"
  COACHES ||--o{ CREDIT_LEDGER : earns
  TRAININGS ||--o{ TRAINING_ASSIGNMENTS : assigns
  COACHES ||--o{ TRAINING_ASSIGNMENTS : attends
  TRAININGS ||--o{ TRAINING_MATERIALS : includes
  EXTERNAL_FACULTY |o--o{ TRAININGS : delivers
  TRAINING_ASSIGNMENTS |o--o{ CREDIT_LEDGER : awards
  DOSSIER_DOCUMENTS ||--o{ DOSSIER_ACKS : "acknowledged in"
  COACHES ||--o{ DOSSIER_ACKS : acknowledges
  LESSON_PLANS ||--o{ LESSON_PLAN_RATINGS : rated
  COACHES ||--o{ LESSON_PLAN_RATINGS : rates
  PROGRAMS ||--o{ LESSON_PLANS : "for"
  CENTERS ||--o{ FOCUS_SPORT_ASSIGNMENTS : "focus"

  COACHES {
    uuid id PK
    uuid user_id FK
    string employee_code UK
    string display_name
    text public_bio
    uuid profile_photo_media_id FK
    string phone_e164
    string email
    date joined_on
    enum status "ONBOARDING/ACTIVE/INACTIVE"
    uuid current_level_id FK
    int credits_total
    bool is_trainee
  }
  COACH_SENSITIVE {
    uuid coach_id PK
    string aadhaar_last4 "masked copy only"
    bytes aadhaar_masked_enc
    string pan_last4
    bytes pan_enc
    string bank_account_last4
    bytes bank_account_enc
    string ifsc
    bytes upi_id_enc
    bytes emergency_contact_enc
    bytes home_address_enc
    date dob
  }
  COACH_DOCUMENTS {
    uuid id PK
    uuid coach_id FK
    enum doc_type "RESUME/AADHAAR_MASKED/PAN/CONTRACT/SIGNED_POLICY/EMPLOYMENT_LETTER/BANK_PROOF/CERTIFICATE/OTHER"
    enum sensitivity "RESTRICTED/STANDARD"
    string bucket
    string object_key
    string sha256
    int version
    uuid uploaded_by FK
  }
  COACH_PAY_RATES {
    uuid id PK
    uuid coach_id FK
    enum pay_type "HOURLY/PER_SESSION/MONTHLY"
    int rate_paise
    date effective_from
    date effective_to
    text contract_terms_md
  }
  COACH_LEAVES {
    uuid id PK
    uuid coach_id FK
    date date_from
    date date_to
    enum leave_type "FULL_DAY/HALF_DAY"
    enum half "MORNING/EVENING"
    text reason
    enum status "PENDING_SUPER_COACH/RETURNED/REJECTED_BY_SUPER_COACH/PENDING_ADMIN/APPROVED/REJECTED/CANCELLED"
    uuid sc_actor_id FK
    datetime sc_at
    string sc_comment
    uuid admin_actor_id FK
    datetime admin_at
    string admin_comment
  }
  COACH_RATINGS {
    uuid id PK
    uuid coach_id FK
    string period "e.g. 2027-Q1"
    string rubric_version
    json scores
    decimal overall
    uuid rated_by FK
    datetime visible_to_coach_at
  }
  COACH_LEVELS {
    uuid id PK
    int ordinal "-1 trainee, 0, 1, 2"
    string name
    int min_credits
    uuid badge_media_id FK
    string theme_color
  }
  CREDIT_LEDGER {
    uuid id PK
    uuid coach_id FK
    int delta
    string reason
    uuid training_assignment_id FK
    uuid created_by FK
  }
  TRAININGS {
    uuid id PK
    string title
    text description
    enum mode "ONLINE/OFFLINE"
    bool compulsory
    int credits
    date deadline
    datetime start_at
    datetime end_at
    string venue
    string price_info
    text prerequisites
    uuid faculty_id FK
    enum audience "ALL/GROUP/INDIVIDUAL"
    enum trigger_source "PLANNED/OBSERVATION/COACH_FEEDBACK/PARENT_FEEDBACK"
  }
  TRAINING_MATERIALS {
    uuid id PK
    uuid training_id FK
    enum kind "LINK/PDF/VIDEO/IMAGE"
    string url
    uuid media_id FK
  }
  TRAINING_ASSIGNMENTS {
    uuid id PK
    uuid training_id FK
    uuid coach_id FK
    enum status "ASSIGNED/INTERESTED/NOT_INTERESTED/COMPLETED/OVERDUE"
    datetime completed_at
    uuid verified_by FK
  }
  EXTERNAL_FACULTY {
    uuid id PK
    string name
    string organisation
    string contact
  }
  DOSSIER_DOCUMENTS {
    uuid id PK
    string title
    uuid media_id FK
    int version
    bool mandatory
    datetime published_at
  }
  DOSSIER_ACKS {
    uuid coach_id PK
    uuid dossier_document_id PK
    int version PK
    datetime last_opened_at
    datetime acknowledged_at
  }
  LESSON_PLANS {
    uuid id PK
    string title
    date week_start
    uuid program_id FK
    uuid center_id FK "null means all centres"
    string focus_sport
    uuid file_media_id FK
    uuid uploaded_by FK
  }
  LESSON_PLAN_RATINGS {
    uuid lesson_plan_id PK
    uuid coach_id PK
    int rating "1 to 5"
    text comment
  }
  FOCUS_SPORT_ASSIGNMENTS {
    uuid id PK
    uuid center_id FK
    uuid program_id FK
    string quarter "e.g. 2027-Q1"
    string sport
    uuid set_by FK
  }
  PROGRAMS {
    uuid id PK
  }
  CENTERS {
    uuid id PK
  }
```

`coach_sensitive`, `coach_pay_rates` and `RESTRICTED` documents can only be reached through `CoachSensitiveService`. It requires `coach_sensitive:read` (Admin) or self, and writes `VIEW_SENSITIVE` to the audit log (BR-26). Earnings (COACH-07) come from a view: `coach_attendance × coach_pay_rates`.

### 1.5 Child Progress and Media

```mermaid
erDiagram
  PROGRAMS ||--o{ BADGES : offers
  BADGES ||--o{ MILESTONES : groups
  CHILDREN ||--o{ CHILD_BADGES : earns
  BADGES ||--o{ CHILD_BADGES : "awarded as"
  CHILDREN ||--o{ CHILD_MILESTONES : achieves
  MILESTONES ||--o{ CHILD_MILESTONES : "observed as"
  SESSIONS ||--o{ CHILD_MILESTONES : "observed in"
  SESSIONS ||--o{ SESSION_MILESTONE_FOCUS : "focus on"
  MILESTONES ||--o{ SESSION_MILESTONE_FOCUS : "focused in"
  CHILDREN ||--o{ OBSERVATIONS : "assessed in"
  OBSERVATION_TRAITS ||--o{ OBSERVATIONS : axis
  CHILDREN ||--o{ MOBAK_TESTS : takes
  MOBAK_TESTS ||--o{ MOBAK_RESULTS : records
  CHILDREN ||--o{ CERTIFICATES : receives
  CHILDREN ||--o{ MONTHLY_REVIEWS : "reviewed in"
  SESSIONS ||--o{ MEDIA : captures
  MEDIA ||--o{ MEDIA_CHILDREN : tags
  CHILDREN ||--o{ MEDIA_CHILDREN : "appears in"

  BADGES {
    uuid id PK
    uuid program_id FK
    string name
    text description
    uuid image_media_id FK
    uuid locked_image_media_id FK
    int sequence
    text criteria_md
    int milestones_required
  }
  MILESTONES {
    uuid id PK
    uuid badge_id FK
    string name
    enum category "MOVEMENT/SKILL/BEHAVIOUR/SOCIAL"
  }
  SESSION_MILESTONE_FOCUS {
    uuid session_id PK
    uuid milestone_id PK
  }
  CHILD_BADGES {
    uuid child_id PK
    uuid badge_id PK
    enum status "LOCKED/IN_PROGRESS/COMPLETED"
    int progress_pct
    datetime completed_at
  }
  CHILD_MILESTONES {
    uuid id PK
    uuid child_id FK
    uuid milestone_id FK
    uuid session_id FK
    bool observed
    text notes
    enum status "DRAFT/SUBMITTED/CONFIRMED/RETURNED"
    uuid marked_by FK
    uuid confirmed_by FK
    datetime confirmed_at
  }
  OBSERVATION_TRAITS {
    uuid id PK
    string name "radar axis"
    int scale_min
    int scale_max
  }
  OBSERVATIONS {
    uuid id PK
    uuid child_id FK
    uuid trait_id FK
    uuid session_id FK
    int score
    enum status "DRAFT/SUBMITTED/CONFIRMED/RETURNED"
    uuid coach_id FK
    uuid confirmed_by FK
  }
  MOBAK_TESTS {
    uuid id PK
    uuid child_id FK
    enum request_type "PARENT_REQUEST/CURRICULUM"
    enum status "REQUESTED/CONFIRMED/SCHEDULED/CONDUCTED/VERIFIED/PUBLISHED/REJECTED/CANCELLED"
    text fee_note "offline fee, admin note"
    uuid assigned_coach_id FK
    uuid session_id FK
    datetime conducted_at
    uuid verified_by FK
    string report_object_key
  }
  MOBAK_RESULTS {
    uuid id PK
    uuid mobak_test_id FK
    string item_code "THROWING/CATCHING/BOUNCING/DRIBBLING/BALANCING/ROLLING/JUMPING/RUNNING"
    int score
    json raw
  }
  CERTIFICATES {
    uuid id PK
    uuid child_id FK
    uuid enrolment_id FK
    string quarter
    string object_key
    datetime issued_at
  }
  MONTHLY_REVIEWS {
    uuid id PK
    enum scope "BATCH/CHILD"
    uuid batch_id FK
    uuid child_id FK
    string month "YYYY-MM"
    text body_md
    uuid author_id FK
    datetime published_at
  }
  MEDIA {
    uuid id PK
    enum kind "PHOTO/VIDEO/DOCUMENT"
    string bucket
    string object_key
    string derived_key "watermarked"
    string thumb_key
    string mime
    int bytes
    enum context_type "SESSION/EQUIPMENT/TRAINING/DOSSIER/CHILD_PROFILE/COACH_PROFILE/LESSON_PLAN"
    uuid context_id
    uuid session_id FK
    enum status "UPLOADING/PROCESSING/PENDING_REVIEW/APPROVED/REJECTED/WITHDRAWN"
    uuid uploaded_by FK
    uuid reviewed_by FK
    datetime reviewed_at
    string reject_reason
  }
  MEDIA_CHILDREN {
    uuid media_id PK
    uuid child_id PK
  }
  CHILDREN {
    uuid id PK
  }
  SESSIONS {
    uuid id PK
  }
  PROGRAMS {
    uuid id PK
  }
```

Parents see `CHILD_MILESTONES` and `OBSERVATIONS` only when they are `CONFIRMED`, and `MOBAK_TESTS` only when `PUBLISHED` (BR-29). `child_badges` is recalculated when milestones are confirmed: `progress_pct = confirmed observed milestones / milestones_required`.

### 1.6 Equipment, Feedback & Tickets, Messaging, Audit

```mermaid
erDiagram
  EQUIPMENT_ITEMS ||--o{ CENTER_EQUIPMENT : "stocked as"
  CENTERS ||--o{ CENTER_EQUIPMENT : holds
  CENTERS ||--o{ EQUIPMENT_REQUESTS : "raised for"
  EQUIPMENT_ITEMS ||--o{ EQUIPMENT_REQUESTS : "requested"
  CENTERS ||--o{ EQUIPMENT_AUDITS : "verified by"
  USERS ||--o{ TICKETS : raises
  TICKETS ||--o{ TICKET_COMMENTS : threads
  USERS ||--o{ FEEDBACK : writes
  SESSIONS ||--o{ SESSION_REPORTS : "reported in"
  MESSAGE_TEMPLATES ||--o{ NOTIFICATIONS : renders
  ANNOUNCEMENTS ||--o{ NOTIFICATIONS : "fans out"
  USERS ||--o{ NOTIFICATIONS : receives
  USERS ||--o{ AUDIT_LOGS : performs

  EQUIPMENT_ITEMS {
    uuid id PK
    string name UK
    string category
    string unit
    uuid image_media_id FK
  }
  CENTER_EQUIPMENT {
    uuid id PK
    uuid center_id FK
    uuid equipment_item_id FK
    int qty_good
    int qty_needs_maintenance
    int qty_damaged
    int qty_missing
    datetime last_verified_at
  }
  EQUIPMENT_REQUESTS {
    uuid id PK
    uuid center_id FK
    uuid coach_id FK
    uuid equipment_item_id FK
    enum type "NEW/ADDITIONAL/REPLACEMENT/DAMAGED/MISSING"
    int qty
    int approved_qty
    text notes
    json photo_media_ids
    enum status "PENDING_REVIEW/APPROVED/REJECTED/FULFILLED/CANCELLED"
    uuid reviewed_by FK
    uuid fulfilled_by FK
  }
  EQUIPMENT_AUDITS {
    uuid id PK
    uuid center_id FK
    uuid coach_id FK
    json photo_media_ids
    text notes
    uuid verified_by FK
    datetime verified_at
  }
  TICKETS {
    uuid id PK
    string number UK "T-2026-000123"
    uuid raised_by_user_id FK
    enum raised_by_role "PARENT/COACH"
    enum kind "PARENT_TICKET/COACH_COMPLAINT"
    enum department "ADMIN/SUPER_COACH/OTHER_COACHES/MANAGEMENT/VENUE/PARENT/EQUIPMENT/PROGRAM/OTHER"
    uuid child_id FK
    string subject
    text body
    enum status "OPEN/ACKNOWLEDGED/IN_PROGRESS/RESOLVED/CLOSED"
    enum priority "LOW/NORMAL/HIGH"
    uuid assignee_user_id FK
    datetime acknowledged_at
    datetime resolved_at
    bool is_confidential
  }
  TICKET_COMMENTS {
    uuid id PK
    uuid ticket_id FK
    uuid author_id FK
    text body
    bool internal
    json attachment_media_ids
  }
  FEEDBACK {
    uuid id PK
    uuid author_user_id FK
    enum target_type "VENUE/PROGRAM/ADMIN/COACH"
    uuid target_id
    int rating
    text body
    enum review_status "PENDING/APPROVED_VISIBLE/HIDDEN"
    uuid reviewed_by FK
  }
  SESSION_REPORTS {
    uuid id PK
    uuid session_id FK
    uuid coach_id FK
    text how_it_went
    text activities_md
    text problems_md
    int rating
  }
  MESSAGE_TEMPLATES {
    uuid id PK
    string key UK
    enum channel "WHATSAPP/IN_APP/EMAIL"
    string provider_template_name
    string language
    enum wa_category "UTILITY/MARKETING/AUTHENTICATION"
    json variables_schema
    text body_preview
    enum approval_status "DRAFT/SUBMITTED/APPROVED/REJECTED/PAUSED"
    bool active
  }
  NOTIFICATIONS {
    uuid id PK
    uuid user_id FK
    string phone_e164
    uuid child_id FK
    uuid template_id FK
    uuid announcement_id FK
    enum channel "WHATSAPP/IN_APP/EMAIL"
    json payload
    enum status "QUEUED/SCHEDULED/SENT/DELIVERED/READ/FAILED/SKIPPED_NO_CONSENT"
    datetime scheduled_for
    string provider_message_id
    string error
    string dedupe_key UK
    datetime read_in_app_at
  }
  ANNOUNCEMENTS {
    uuid id PK
    string title
    text body
    json audience_filter "centres, programs, batches, parent ids, all"
    json channels
    enum kind "ADHOC/CANCELLATION/RESCHEDULE/HOLIDAY"
    datetime scheduled_for
    uuid created_by FK
  }
  AUDIT_LOGS {
    bigint id PK
    datetime occurred_at
    uuid actor_user_id FK
    enum actor_role
    string action "CREATE/UPDATE/DELETE/VIEW_SENSITIVE/LOGIN/LOGIN_FAILED/OVERRIDE/APPROVE/REJECT/EXPORT"
    string entity_type
    uuid entity_id
    json before
    json after
    string reason
    string ip
    string user_agent
    string request_id
  }
  CENTERS {
    uuid id PK
  }
  USERS {
    uuid id PK
  }
  SESSIONS {
    uuid id PK
  }
```

Support tables not drawn: `faqs` (audience, question, answer_md, sort), `wa_inbound_messages` (wa_id, lead_id, parent_id, body, received_at, provider_msg_id UNIQUE), and `job_outbox_audit` (not needed: pg-boss uses its own `pgboss` schema).

**Message template keys (MSG-05):** `DEMO_CONFIRMED`, `DEMO_ATTENDED_FOLLOWUP`, `DEMO_NO_SHOW_REBOOK`, `WELCOME_TO_CLASS`, `LOGIN_INVITE`, `OTP_LOGIN`, `SESSION_CANCELLED`, `SESSION_RESCHEDULED`, `HOLIDAY_NOTICE`, `COMP_REQUESTED_ACK`, `COMP_CONFIRMED`, `COMP_REJECTED`, `BREAK_APPROVED`, `BREAK_REJECTED`, `ENROLMENT_RENEWED`, `ENROLMENT_EXPIRING`, `MOBAK_CONFIRMED`, `MOBAK_RESULT_READY`, `LEAVE_DECISION` (in-app only), `TICKET_UPDATE`, `ADHOC_ANNOUNCEMENT`.

---

## 2. REST API catalogue

Base path `/api/v1`. JSON. Cookie session auth. Errors use `application/problem+json` (`{type, title, status, code, detail}`). Lists are paginated with `?page&limit` and return `{items, total}`. Role codes: **Pub** = public (captcha + rate limit), **A** = Admin, **SC** = Super Coach, **C** = Coach, **P** = Parent, **Any** = any logged-in user, **Hook** = provider webhook (HMAC). "own" means the result is limited by a scope predicate. Every mutation marked ✎ needs a client confirmation dialog (`confirm: true` and `reason` in the body) and is audited.

### 2.0 Reconciliation with existing frontend services

| Frontend service (documented endpoint) | API in this design | Note |
|---|---|---|
| `locationService` `GET /api/v1/locations` | `GET /api/v1/centers` | `/locations` is kept as a read-only alias during migration |
| `locationService` `GET /api/v1/enquiries?location&stage…` | `GET /api/v1/leads?centerId&stage…` | Enquiry = Lead. Alias `/enquiries` during migration. |
| `enrollmentService` `POST /api/v1/enquiries/:id/enroll` | `POST /api/v1/leads/:id/enrol` (Mark as Enrolled) | Same single-transaction contract (lock lead, dedupe parent by phone/email, create child and enrolment) plus `source=MANUAL` and `paymentNote` |
| `enrollmentService` `PATCH /students/:id`, `PATCH /parents/:id` | `PATCH /children/:id`, `PATCH /parents/:id` | Student = Child |
| `attendanceService` `GET /attendance?location&date&batchId…` | `GET /sessions/:id/roster` and `GET /attendance?…` | The unique key is now (session_id, child_id), not (student, batch, date) |
| `attendanceService` `PUT /attendance/batch` | `PUT /attendance/batch` | Body `{sessionId, entries:[{attendanceId, status}]}` |
| `compensationService` `POST/GET /compensations`, `PATCH /compensations/:id/status` | Same paths | `POST /compensations/:id/schedule` is folded into `POST /compensations` (target session chosen at request time) |
| `scheduleService` `/api/v1/schedules` (CRUD, `/recurring`, `/:id/status`) | `/batches` (recurring definition) and `/sessions` (occurrences), `POST /sessions/:id/cancel` and `/reschedule` | "Schedule" was overloaded |
| `coachLeaveService` statuses | `coach_leaves.status` enum | `Returned for Correction` → `RETURNED` |
| `equipmentService` `REPORT_STATUSES` | `equipment_requests.status` | `REVIEWED` is dropped (review ends in APPROVED or REJECTED) |
| `FeesPaymentsModule`, `PaymentsBilling` | — | **Out of scope (v1.1).** Hidden behind a feature flag. |

### 2.1 Identity & Access

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/auth/login` | Pub | Staff or parent email + password. Returns `mfa_required` for A/SC. |
| POST | `/auth/mfa/verify` | Pub (pending session) | TOTP verification |
| POST | `/auth/otp/request` | Pub | Send a login OTP to a registered parent mobile (WhatsApp, SMS fallback) |
| POST | `/auth/otp/verify` | Pub | Verify the OTP and create a session |
| POST | `/auth/invite/accept` | Pub | Accept an invite token and set a password (parent, coach, staff) |
| POST | `/auth/password/forgot` | Pub | Send a reset link |
| POST | `/auth/password/reset` | Pub | Reset with token |
| POST | `/auth/logout` | Any | Revoke the current session |
| GET | `/auth/me` | Any | Profile, roles, active role, permissions, pending legal docs |
| POST | `/auth/switch-role` | Any | Change the active role (multi-role users) |
| GET | `/legal-documents/pending` | Any | Documents the user must accept (forced T&C, BR-10) |
| GET | `/legal-documents/:id` | Any | Document content |
| POST | `/legal-documents/:id/accept` | Any | Record acceptance (`scrolledToEnd` must be true) |
| POST | `/legal-documents` | A | Publish a new version (T&C, Do's & Don'ts) |
| GET | `/consents?childId=` | P (own), A | Current consent state per purpose |
| POST | `/consents` | P | Grant or withdraw consent per purpose |
| GET | `/users` | A | Staff and parent user list |
| POST | `/users` | A | Invite a staff user (SC, Coach, Admin) |
| PATCH | `/users/:id` | A | Change status or roles ✎ |
| POST | `/users/:id/resend-invite` | A | Re-send the invite |
| GET | `/role-permissions` | A | View the permission matrix |

### 2.2 Public (website)

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/public/programs` | Pub | Programs with age bands and content |
| GET | `/public/centers` | Pub | Active centres |
| GET | `/public/demo-slots?centerId&programId&childAgeMonths` | Pub | Upcoming sessions with free capacity that fit the child's age |
| POST | `/public/enquiries` | Pub | Website enquiry → lead (`NEW`, `priority_flag`) (LEAD-05) |
| POST | `/public/demo-bookings` | Pub | Self-booked demo → lead and demo booking (DEMO-01). It also accepts a `rebookToken` from the WhatsApp link (DEMO-08). |
| GET | `/public/faqs` | Pub | Public FAQ |
| GET | `/health` | Pub | Liveness and readiness |

### 2.3 Leads & Demos

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/leads` | A | Funnel list: filters `stage, source, isActive, priority, centerId, programId, ageFrom, ageTo, q` |
| POST | `/leads` | A | Manual lead (phone, Instagram, walk-in) (LEAD-07, LEAD-08) |
| GET | `/leads/:id` | A | Detail with activities and demos |
| PATCH | `/leads/:id` | A | Edit contact or interest fields |
| POST | `/leads/:id/activities` | A | Log a call or note (`countsAsResponse` resets the lost timer) |
| POST | `/leads/:id/stage` | A | Manual stage change: `CONTACTED`, `CLOSED` (reason) or `LOST` (reason), or reopen |
| POST | `/leads/:id/enrol` | A | **Mark as Enrolled** → onboarding (CUST-01 v1.1) ✎ |
| POST | `/leads/import` | A | CSV import (dedupe by phone) |
| GET | `/leads/export` | A | CSV export (audited `EXPORT`) |
| GET | `/demos` | A, SC | Demo list: filters `centerId, programId, dateFrom, dateTo, status`, sortable (DEMO-03) |
| POST | `/demos` | A | Book a demo for a lead (DEMO-02) |
| POST | `/demos/:id/rebook` | A | Rebook into another session (old booking becomes `RESCHEDULED`) |
| POST | `/demos/:id/cancel` | A | Cancel the booking |
| POST | `/demos/:id/send-booking-link` | A | WhatsApp the parent a self-booking link |

Demo attendance is marked through `PUT /attendance/batch` (Coach) or `PATCH /attendance/:id` (Admin override), because demo rows are part of the roster.

### 2.4 Enrolment & Customers

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/customers` | A | Children with enrolments: filters `programId, centerId, batchId, status, specialNeeds, outOfAgeBand, reEnrolled, expiringWithinDays` (CUST-03, CUST-04) |
| GET | `/children/:id` | A, SC, C (own sessions, limited fields), P (own) | Child profile (role projection) |
| PATCH | `/children/:id` | A, P (own, optional fields and photo) | Update the child ✎ (admin) |
| GET | `/parents/:id` | A, P (self) | Parent profile and children |
| PATCH | `/parents/:id` | A, P (self) | Update the parent (optional fields only, BR-36) |
| GET | `/enrolments` | A, P (own) | Filters `childId, status, batchId, endingBefore` |
| GET | `/enrolments/:id` | A, P (own) | Detail: remaining sessions, end date, comp balance, breaks |
| PATCH | `/enrolments/:id` | A | Edit `sessionsTotal`, `endDate`, `paymentNote`, batch transfer ✎ |
| POST | `/enrolments/:id/renew` | A | **Renew enrolment** (new term, `term_no+1`) ✎ |
| POST | `/enrolments/:id/cancel` | A | Cancel (future roster rows removed) ✎ |
| GET | `/me/children` | P | Child tabs (multi-child, CUST-07) |
| GET | `/me/children/:childId/dashboard` | P | Dashboard aggregate: program, venue, attended/absent, re-enrolment date, comp balance, brief progress (PRT-02) |

### 2.5 Classes & Scheduling

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/centers` | Any (scoped) | Centre list (alias `/locations`) |
| POST | `/centers` | A | Create centre (CLS-01) |
| PATCH | `/centers/:id` | A | Update centre |
| DELETE | `/centers/:id` | A | Soft delete (blocked if active batches exist) ✎ |
| GET | `/programs` | Any | Program master |
| POST | `/programs` | A | Create (CLS-03) |
| PATCH | `/programs/:id` | A | Update |
| DELETE | `/programs/:id` | A | Soft delete ✎ |
| GET | `/batches` | A, SC, C (own) | Batch list |
| POST | `/batches` | A | Create a batch and its recurrence. Enqueues `sessions.generate`. (CLS-02) |
| PATCH | `/batches/:id` | A | Update. Regenerates future sessions. ✎ |
| DELETE | `/batches/:id` | A | Close the batch ✎ |
| GET | `/sessions` | A, SC, C (own), P (own child) | Filters `centerId, batchId, programId, coachId, from, to, status` |
| GET | `/sessions/:id` | A, SC, C (own), P (own) | Session detail (coaches with role badges, plan) |
| POST | `/sessions/:id/cancel` | A | Cancel: `{reason, grantCompCredit}`. Notifies parents. (MSG-02) ✎ |
| POST | `/sessions/:id/reschedule` | A | Move to a new date/time and notify ✎ |
| GET | `/holidays` | Any | Holiday calendar |
| POST | `/holidays` | A | Declare a holiday (public or rain). Marks sessions `HOLIDAY`, notifies. ✎ |
| DELETE | `/holidays/:id` | A | Remove a holiday ✎ |
| GET | `/coach-assignments` | A (view), SC, C (own) | Filters `from, to, centerId, coachId` |
| POST | `/coach-assignments` | **SC only** | Assign coaches `{sessionIds or batchId+from+to+recurrence, coachId, role}` (BR-23, BR-27) |
| PATCH | `/coach-assignments/:id` | SC | Change the role or swap the coach (ad hoc) |
| DELETE | `/coach-assignments/:id` | SC | Remove an assignment |
| GET | `/coaches/availability?sessionId` or `?date&from&to` | SC | Selectable coaches. **Approved leave is excluded** (BR-24). |
| GET | `/me/schedule?from&to` | C | Weekly or monthly schedule with venue details (SESS-07) |
| GET | `/focus-sports` | A, SC, C | Quarterly focus sport per centre/program |
| PUT | `/focus-sports` | SC | Set the focus sport for a quarter (CURR-02) |

### 2.6 Attendance

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/sessions/:id/roster` | C (assigned), A, SC | Roster: DEMO rows first, then COMPENSATION, then REGULAR. ON_BREAK rows locked. Flags shown. |
| PUT | `/attendance/batch` | C (assigned, session day ±1), A | Bulk mark `{sessionId, entries:[{attendanceId, status}]}`. Locked rows are rejected. |
| PATCH | `/attendance/:id` | A | **Override** `{status, reason, confirm:true}`, audited (SESS-04, BR-14) ✎ |
| GET | `/attendance` | A, SC | Filters `childId, sessionId, centerId, from, to, status` |
| GET | `/children/:id/attendance?from&to` | P (own), A | Calendar view and remaining sessions (SESS-11) |
| POST | `/coach-attendance/check-in` | C | Self check-in `{sessionId, lat, lng, photoMediaId}` (SESS-03) |
| POST | `/coach-attendance/check-out` | C | Check out |
| GET | `/coach-attendance` | A, SC, C (own) | Filters `coachId, from, to` (SESS-10) |
| GET | `/reports/sessions?from&to&centerId` | SC, A | Session master list: attendance % and coaches present (SESS-10) |
| GET | `/me/coach-summary?from&to` | C | Consolidated sessions, dates, student counts across centres (SESS-09) |

### 2.7 Compensation & Breaks

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/children/:id/comp-balance` | P (own), A | Available credit count and expiry (the counter) |
| GET | `/compensations/eligible-sessions?childId` | P (own), A | Sessions at any centre, same age group, at least 24 h ahead, before the end date, with capacity (BR-16..18) |
| GET | `/compensations` | A (all), P (own) | Filters `status, childId, from, to` (COMP-07) |
| GET | `/compensations/summary?centerId` | A, SC | Counts only (`comp:summary`): pending allocations, available slots, scheduled, completed |
| POST | `/compensations` | P, A | Parent request (`REQUESTED`, holds a credit) or admin assign (`CONFIRMED` immediately) |
| PATCH | `/compensations/:id/status` | A (`CONFIRMED`, `REJECTED`, `CANCELLED`), P (own: `CANCELLED` if at least 24 h ahead) | Decide or cancel ✎ (admin) |
| GET | `/break-fee-slabs` | P, A | Pricing and duration table (info only, fee paid offline) |
| PUT | `/break-fee-slabs` | A | Maintain the table |
| POST | `/break-requests/preview` | P (own), A | Validate (at least 3 consecutive scheduled sessions) and return the affected sessions and new end date |
| POST | `/break-requests` | P, A | Submit a break request (COMP-08) |
| GET | `/break-requests` | A, P (own) | List |
| POST | `/break-requests/:id/approve` | A | Approve `{feeNote}` → freeze rows and extend the end date (BR-22) ✎ |
| POST | `/break-requests/:id/reject` | A | Reject `{reason}` ✎ |
| POST | `/break-requests/:id/cancel` | P (own, while `REQUESTED`), A (revoke before `from_date`) | Cancel or revoke. Revoke unfreezes rows and restores the end date. ✎ |

### 2.8 Messaging

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/message-templates` | A | List with approval status |
| POST | `/message-templates` | A | Register a template (provider name, variables) |
| PATCH | `/message-templates/:id` | A | Update, activate or deactivate |
| POST | `/announcements/preview-audience` | A | Count recipients for a filter |
| POST | `/announcements` | A | Ad hoc or class-event message to specific parents, a batch, a centre or everyone (MSG-03) |
| GET | `/announcements` | A | History |
| GET | `/notifications` | Any (own) | Notifications panel and Updates tab (MSG-01, MSG-04) |
| POST | `/notifications/:id/read` | Any (own) | Mark as read |
| POST | `/notifications/read-all` | Any (own) | Mark all as read |
| GET | `/notifications/log` | A | Delivery log with status and errors |
| POST | `/webhooks/whatsapp` | Hook | Inbound messages (lead capture, LEAD-09) and delivery status |
| GET | `/faqs` | Any | FAQ by audience |
| POST | `/faqs` | A | Create an FAQ |
| PATCH | `/faqs/:id` | A | Update an FAQ |

### 2.9 Coaching (coach master, leave, training, levels, lesson plans, dossier)

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/coaches` | A, SC (projection without KYC or pay) | Coach master list (COACH-02) |
| POST | `/coaches` | A | Onboard a coach and send an invite (COACH-01) |
| GET | `/coaches/:id` | A, SC (projection), C (self) | Coach detail |
| PATCH | `/coaches/:id` | A | Update ✎ (BR-37) |
| GET | `/coaches/:id/public-profile` | P (coaches of own child), Any | Public bio and photo (PRT-03) |
| GET | `/coaches/:id/sensitive` | A, C (self, masked) | KYC fields. A reveal needs `?reveal=true` + step-up TOTP and is audited `VIEW_SENSITIVE`. |
| PUT | `/coaches/:id/sensitive` | A | Update KYC ✎ |
| GET | `/coaches/:id/documents` | A, SC (STANDARD only), C (self) | Document list |
| POST | `/coaches/:id/documents` | A | Presign an upload (RESTRICTED goes to `kyc-vault`) |
| GET | `/coaches/:id/documents/:docId/content` | A, C (self) | Audited streaming proxy (decrypts) |
| GET | `/coaches/:id/pay-rates` | A, C (self) | Pay rates |
| POST | `/coaches/:id/pay-rates` | A | Add a rate (effective dated) ✎ |
| GET | `/me/earnings?from&to` | C | Level, rate, earnings to date (COACH-07) |
| GET | `/coach-leaves` | A, SC, C (own) | Filters `status, coachId, from, to` |
| GET | `/coach-leaves/calendar?from&to` | A, SC | Leave list: who is unavailable on which days |
| POST | `/coach-leaves` | C | Request leave (COACH-04) |
| PATCH | `/coach-leaves/:id` | C (own, when `RETURNED`) | Edit and resubmit |
| POST | `/coach-leaves/:id/review` | SC | `{decision: RECOMMEND or RETURN or REJECT, comment}` |
| POST | `/coach-leaves/:id/decision` | A | `{decision: APPROVE or REJECT, comment}` ✎ |
| POST | `/coach-leaves/:id/cancel` | C (own, before start) | Cancel |
| GET | `/coach-ratings` | A, SC, C (own, once visible) | Ratings |
| POST | `/coach-ratings` | SC | Enter a rating (COACH-03) |
| GET | `/coach-issues?status&coachId` | A, SC | Faculty issues, newest first (CI-03) |
| POST | `/coach-issues` | SC | Report a faculty issue (CI-01, CI-02) |
| POST | `/coach-issues/:id/resolve` | A | `{note}`; open issues only (CI-04) |
| GET | `/dossier-documents` | C, SC, A | List with own `last_opened_at` and `acknowledged_at` |
| POST | `/dossier-documents` | A | Publish a document or new version |
| POST | `/dossier-documents/:id/open` | C | Stamp last accessed |
| POST | `/dossier-documents/:id/acknowledge` | C | Tick the checkbox (BR-34) |
| GET | `/trainings` | SC, A, C (assigned or ALL) | Training calendar (TRN-02) |
| POST | `/trainings` | SC | Create a training with materials (TRN-01) |
| PATCH | `/trainings/:id` | SC | Update |
| POST | `/trainings/:id/assign` | SC | Assign to coaches or a group |
| GET | `/me/trainings` | C | My assignments |
| POST | `/training-assignments/:id/rsvp` | C | `INTERESTED` or `NOT_INTERESTED` (TRN-03) |
| POST | `/training-assignments/:id/complete` | SC | Verify completion → credit ledger → level recalculation (TRN-04) |
| GET | `/coach-levels` | Any staff | Level ladder |
| PUT | `/coach-levels` | SC | Maintain levels and credit thresholds |
| GET | `/me/level` | C | Level, credits, progress to next level |
| GET | `/external-faculty` | SC | List |
| POST | `/external-faculty` | SC | Add |
| GET | `/lesson-plans` | SC, C (own programs and centres), A | Filters `weekStart, programId, centerId` |
| POST | `/lesson-plans` | SC | Upload a weekly plan (CURR-01) |
| PATCH | `/lesson-plans/:id` | SC | Update |
| POST | `/lesson-plans/:id/ratings` | C | Rate 1–5 (CURR-03) |
| GET | `/lesson-plans/:id/ratings` | SC | View ratings |

### 2.10 Child Progress

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/badges` | Any | Badge catalogue per program |
| POST | `/badges` | SC | Create a badge |
| PATCH | `/badges/:id` | SC | Update a badge |
| GET | `/milestones` | Any staff | Milestone catalogue |
| POST | `/milestones` | SC | Create a milestone |
| GET | `/observation-traits` | Any staff | Radar axes |
| POST | `/observation-traits` | SC | Create a trait |
| PATCH | `/sessions/:id/plan` | SC | Focus area, outline, milestone focus, lesson plan (1–2 weeks ahead, BR-33) |
| GET | `/sessions/:id/evaluations` | C (assigned), SC | Milestone and observation grid for the roster |
| PUT | `/sessions/:id/evaluations` | C (assigned) | Save (`DRAFT`) or submit (`SUBMITTED`) milestones and observations (PROG-01) |
| GET | `/evaluations/pending` | SC | Confirmation queue |
| POST | `/evaluations/decide` | SC | `{ids, decision: CONFIRM or RETURN, comment}` (PROG-02) |
| GET | `/children/:id/progress` | P (own, confirmed only), A, SC, C (own) | Badges, milestone tracker, radar (PROG-03, PROG-04) |
| GET | `/children/:id/next-session` | P (own) | Next session's outline and focus (CURR-05) |
| GET | `/monthly-reviews` | P (own), SC, A | Filters `childId, batchId, month` |
| POST | `/monthly-reviews` | SC | Post a review (CURR-06) |
| GET | `/children/:id/certificates` | P (own), A | Quarterly certificates (PROG-05) |
| GET | `/certificates/:id/download` | P (own), A | Signed URL to the PDF |
| POST | `/mobak-tests` | P (`PARENT_REQUEST`), SC (`CURRICULUM`) | Request a MOBAK test (PROG-06) |
| GET | `/mobak-tests` | A, SC, C (assigned), P (own, published) | List |
| POST | `/mobak-tests/:id/confirm` | A | Confirm `{feeNote, assignedCoachId, sessionId}` (fee offline) ✎ |
| POST | `/mobak-tests/:id/reject` | A | Reject `{reason}` |
| PUT | `/mobak-tests/:id/results` | C (assigned) | Enter item scores → `CONDUCTED` |
| POST | `/mobak-tests/:id/verify` | SC | Verify → `VERIFIED` → `pdf.mobak-report` job → `PUBLISHED` |
| GET | `/mobak-tests/:id/report` | P (own), A, SC | Signed URL to the results PDF |
| GET | `/children/:id/mobak-history` | P (own), SC | Progress metrics (PROG-07) |

### 2.11 Media

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/media/uploads` | C, SC, A, P (child photo only) | Create a `media` row (`UPLOADING`) and return a presigned PUT |
| POST | `/media/:id/complete` | uploader | Mark uploaded → `PROCESSING` → `media.process` job |
| PUT | `/media/:id/tags` | C, SC | Tag the children shown (consent enforcement) |
| GET | `/media` | SC, A | Review queue: `status=PENDING_REVIEW`, filters `sessionId, centerId` |
| POST | `/media/:id/review` | SC | `{decision: APPROVE or REJECT, reason}` (CURR-07) |
| DELETE | `/media/:id` | SC, A | Withdraw (`WITHDRAWN`) ✎ |
| GET | `/sessions/:id/media` | P (child attended, consent filter), C, SC, A | Approved media for a session |
| GET | `/me/children/:childId/media` | P | Gallery across the child's sessions |
| GET | `/media/:id/view-url` | authorised viewers | 5-minute signed GET of the watermarked derivative, inline |

### 2.12 Equipment

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/equipment-items` | A, SC, C | Master list |
| POST | `/equipment-items` | A | Create (EQP-01) |
| PATCH | `/equipment-items/:id` | A | Update |
| GET | `/centers/:id/equipment` | A, SC, C (assigned centre, read-only) | Stock per centre (EQP-02) |
| PATCH | `/centers/:id/equipment/:itemId` | A, SC | Adjust quantities (audited) (EQP-03) |
| GET | `/equipment-requests` | A, SC, C (own) | List |
| POST | `/equipment-requests` | C | Raise a request (new, additional, replacement, damaged, missing) with photos |
| POST | `/equipment-requests/:id/review` | SC | `{decision: APPROVE or REJECT, approvedQty}` |
| POST | `/equipment-requests/:id/fulfil` | A | Mark fulfilled → stock updated |
| POST | `/equipment-requests/:id/cancel` | C (own, pending) | Cancel |
| POST | `/equipment-audits` | C | Upload photos of stored equipment (EQP-04) |
| GET | `/equipment-audits` | SC, A | List |
| POST | `/equipment-audits/:id/verify` | SC | Mark verified |

### 2.13 Feedback, Tickets & Complaints

| Method | Path | Roles | Purpose |
|---|---|---|---|
| POST | `/session-reports` | C (assigned) | Session feedback (FDBK-01) |
| GET | `/session-reports` | SC, A | List |
| POST | `/feedback` | P | Feedback about venue, program, admin or coach (FDBK-02) |
| GET | `/feedback` | A (all), SC (coach and program targets) | List |
| POST | `/feedback/:id/moderate` | SC | `APPROVED_VISIBLE` or `HIDDEN` (BR-30) |
| GET | `/me/feedback` | C | Approved feedback about me |
| POST | `/tickets` | P (`PARENT_TICKET`), C (`COACH_COMPLAINT` + department) | Raise (FDBK-03, FDBK-04) |
| GET | `/tickets` | A (all except confidential management complaints), SC (department routed), P and C (own) | List |
| GET | `/tickets/:id` | as above | Detail with thread |
| POST | `/tickets/:id/comments` | participants and handlers | Reply (`internal` for staff notes) |
| POST | `/tickets/:id/assign` | A | Assign a handler |
| POST | `/tickets/:id/status` | handler (A or SC); raiser (reopen or close) | `ACKNOWLEDGED`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`, reopen |

### 2.14 Audit & BI

| Method | Path | Roles | Purpose |
|---|---|---|---|
| GET | `/audit-logs` | A | Filters `actorId, entityType, entityId, action, from, to` (PLAT-02) |
| GET | `/audit-logs/entity/:type/:id` | A | History tab per record |
| GET | `/bi/leads?groupBy=source,center,program,ageBand&from&to` | A | Enquiries, demo requests, attended, conversions (BI-01) |
| GET | `/bi/customers` | A | Live customers, ending within 2 weeks, re-enrolments (BI-02) |
| GET | `/bi/comp-breaks?from&to` | A | Comp requests, taken, balances, breaks (COMP-07) |
| GET | `/bi/sessions?from&to` | A, SC | Attendance %, coach attendance (SESS-10) |

**Endpoint count:** 2.1: 21 · 2.2: 7 · 2.3: 14 · 2.4: 12 · 2.5: 27 · 2.6: 10 · 2.7: 13 · 2.8: 14 · 2.9: 43 · 2.10: 26 · 2.11: 9 · 2.12: 13 · 2.13: 12 · 2.14: 6 → **227 endpoints**.

---

## 3. State machines

### 3.1 Lead

```mermaid
stateDiagram-v2
  [*] --> NEW : web enquiry, WhatsApp inbound, manual add
  NEW --> CONTACTED : admin logs call or reply
  NEW --> DEMO_REQUESTED : demo booked (web or admin)
  CONTACTED --> DEMO_REQUESTED : demo booked
  CONTACTED --> CLOSED : not interested
  NEW --> CLOSED : not interested
  DEMO_REQUESTED --> DEMO_ATTENDED : coach marks PRESENT
  DEMO_REQUESTED --> DEMO_NO_SHOW : coach marks ABSENT
  DEMO_NO_SHOW --> DEMO_REQUESTED : rebooked
  DEMO_ATTENDED --> DEMO_REQUESTED : second demo booked
  DEMO_ATTENDED --> CONVERTED : Mark as Enrolled
  CONTACTED --> CONVERTED : Mark as Enrolled without demo
  DEMO_ATTENDED --> CLOSED : not interested
  NEW --> LOST : 30 days without response (nightly)
  CONTACTED --> LOST : 30 days without response
  DEMO_REQUESTED --> LOST : 30 days without response
  DEMO_ATTENDED --> LOST : 30 days without response
  DEMO_NO_SHOW --> LOST : 30 days without response
  LOST --> CONTACTED : parent re-engages (reopen)
  CLOSED --> CONTACTED : reopen
  CONVERTED --> [*]
```

`is_active` is a flag, not a state: it is true while `created_at` is less than 14 days ago (BR-01), and is recomputed nightly and on read.

### 3.2 Demo booking

```mermaid
stateDiagram-v2
  [*] --> BOOKED : web or admin booking, confirmation WhatsApp
  BOOKED --> ATTENDED : coach marks PRESENT
  BOOKED --> NO_SHOW : coach marks ABSENT
  ATTENDED --> NO_SHOW : admin override (follow-up re-scheduled)
  NO_SHOW --> ATTENDED : admin override (follow-up re-scheduled)
  BOOKED --> CANCELLED : admin or parent cancels
  BOOKED --> RESCHEDULED : rebooked to another session
  NO_SHOW --> RESCHEDULED : rebooked (new booking created)
  ATTENDED --> [*]
  RESCHEDULED --> [*]
  CANCELLED --> [*]
```

### 3.3 Enrolment

```mermaid
stateDiagram-v2
  [*] --> SCHEDULED : Mark as Enrolled, start date in future
  [*] --> ACTIVE : Mark as Enrolled, start date today or past
  SCHEDULED --> ACTIVE : start date reached (nightly)
  ACTIVE --> ON_BREAK : approved break period begins
  ON_BREAK --> ACTIVE : break period ends
  ACTIVE --> COMPLETED : end date passed (nightly)
  ACTIVE --> COMPLETED : renewed (new term enrolment created)
  SCHEDULED --> CANCELLED : admin cancels
  ACTIVE --> CANCELLED : admin cancels
  ON_BREAK --> CANCELLED : admin cancels
  COMPLETED --> [*]
  CANCELLED --> [*]
```

Renewal (`POST /enrolments/:id/renew`) creates a new enrolment with `renewal_of_id`, `term_no+1` and `source=MANUAL`, starting the day after the old `end_date`. The old enrolment completes at its end date. Unused comp credits expire at the old end date (BR-17; carry-over is an open question).

### 3.4 Compensation request (`compensation_bookings`) and credit

```mermaid
stateDiagram-v2
  [*] --> REQUESTED : parent books (credit HELD)
  [*] --> CONFIRMED : admin assigns manually (credit USED)
  REQUESTED --> CONFIRMED : admin confirms (credit USED, roster row added, WhatsApp)
  REQUESTED --> REJECTED : admin rejects (credit back to AVAILABLE)
  REQUESTED --> CANCELLED : parent cancels (credit AVAILABLE)
  CONFIRMED --> CANCELLED : cancel at least 24h before (credit AVAILABLE, row removed)
  CONFIRMED --> ATTENDED : coach marks PRESENT
  CONFIRMED --> MISSED : coach marks ABSENT (no new credit)
  REQUESTED --> REJECTED : auto-reject when session starts unconfirmed
  ATTENDED --> [*]
  MISSED --> [*]
  REJECTED --> [*]
  CANCELLED --> [*]
```

```mermaid
stateDiagram-v2
  [*] --> AVAILABLE : regular row marked ABSENT, or LS cancellation with grant
  AVAILABLE --> HELD : comp requested
  HELD --> AVAILABLE : request rejected or cancelled
  HELD --> USED : request confirmed
  AVAILABLE --> USED : admin assigns
  USED --> AVAILABLE : confirmed booking cancelled
  AVAILABLE --> EXPIRED : enrolment end date passed (nightly)
  AVAILABLE --> VOID : admin overrides source row to PRESENT
  EXPIRED --> [*]
  USED --> [*]
  VOID --> [*]
```

### 3.5 Break request

```mermaid
stateDiagram-v2
  [*] --> REQUESTED : parent or admin submits (at least 3 consecutive sessions)
  REQUESTED --> APPROVED : admin approves after offline fee, rows frozen, end date extended
  REQUESTED --> REJECTED : admin rejects
  REQUESTED --> CANCELLED : parent withdraws
  APPROVED --> REVOKED : admin revokes before from_date, rows unfrozen, end date restored
  APPROVED --> [*]
  REJECTED --> [*]
  CANCELLED --> [*]
  REVOKED --> [*]
```

### 3.6 Coach leave

```mermaid
stateDiagram-v2
  [*] --> PENDING_SUPER_COACH : coach submits
  PENDING_SUPER_COACH --> PENDING_ADMIN : super coach recommends (initial approval)
  PENDING_SUPER_COACH --> RETURNED : super coach returns for correction
  PENDING_SUPER_COACH --> REJECTED_BY_SUPER_COACH : super coach rejects
  RETURNED --> PENDING_SUPER_COACH : coach edits and resubmits
  PENDING_ADMIN --> APPROVED : admin final approval
  PENDING_ADMIN --> REJECTED : admin rejects
  PENDING_SUPER_COACH --> CANCELLED : coach cancels
  PENDING_ADMIN --> CANCELLED : coach cancels
  APPROVED --> CANCELLED : coach cancels before start (admin notified)
  APPROVED --> [*]
  REJECTED --> [*]
  REJECTED_BY_SUPER_COACH --> [*]
  CANCELLED --> [*]
```

On `APPROVED`, the coach is excluded from `/coaches/availability` for those dates, and the `leave.conflict-check` job alerts the super coach about existing assignments.

### 3.7 Equipment request

```mermaid
stateDiagram-v2
  [*] --> PENDING_REVIEW : coach raises request
  PENDING_REVIEW --> APPROVED : super coach approves (qty may be changed)
  PENDING_REVIEW --> REJECTED : super coach rejects
  PENDING_REVIEW --> CANCELLED : coach cancels
  APPROVED --> FULFILLED : admin fulfils, centre stock updated
  FULFILLED --> [*]
  REJECTED --> [*]
  CANCELLED --> [*]
```

### 3.8 Media approval

```mermaid
stateDiagram-v2
  [*] --> UPLOADING : presigned URL issued
  UPLOADING --> PROCESSING : upload completed
  PROCESSING --> PENDING_REVIEW : derivatives ready (thumb, watermark, transcode)
  PROCESSING --> REJECTED : invalid file (MIME or size)
  PENDING_REVIEW --> APPROVED : super coach approves
  PENDING_REVIEW --> REJECTED : super coach rejects
  APPROVED --> WITHDRAWN : super coach or admin withdraws
  APPROVED --> [*]
  REJECTED --> [*]
  WITHDRAWN --> [*]
```

`UPLOADING` rows older than 24 h are cleaned up by `media.cleanup`.

### 3.9 Milestone confirmation (`child_milestones`, same for `observations`)

```mermaid
stateDiagram-v2
  [*] --> DRAFT : coach marks observed or not observed
  DRAFT --> SUBMITTED : coach submits session evaluation
  SUBMITTED --> CONFIRMED : super coach confirms (visible to parent, badge progress recalculated)
  SUBMITTED --> RETURNED : super coach returns with comment
  RETURNED --> SUBMITTED : coach corrects and resubmits
  CONFIRMED --> [*]
```

### 3.10 Ticket (parent ticket and coach complaint)

```mermaid
stateDiagram-v2
  [*] --> OPEN : parent or coach raises
  OPEN --> ACKNOWLEDGED : handler acknowledges (coach complaint ack, FDBK-03)
  OPEN --> IN_PROGRESS : handler starts
  ACKNOWLEDGED --> IN_PROGRESS : handler starts
  IN_PROGRESS --> RESOLVED : handler resolves with note
  RESOLVED --> CLOSED : raiser confirms or admin closes
  RESOLVED --> IN_PROGRESS : raiser reopens
  CLOSED --> [*]
```

### 3.11 MOBAK test (supporting)

```mermaid
stateDiagram-v2
  [*] --> REQUESTED : parent requests
  [*] --> SCHEDULED : super coach adds curriculum test
  REQUESTED --> CONFIRMED : admin confirms (fee offline, fee_note)
  REQUESTED --> REJECTED : admin rejects
  REQUESTED --> CANCELLED : parent cancels
  CONFIRMED --> SCHEDULED : coach and session assigned
  SCHEDULED --> CONDUCTED : coach enters results
  CONDUCTED --> VERIFIED : super coach verifies
  CONDUCTED --> SCHEDULED : super coach returns for re-test
  VERIFIED --> PUBLISHED : PDF report generated
  PUBLISHED --> [*]
  REJECTED --> [*]
  CANCELLED --> [*]
```

---

## 4. Domain service rules (implemented and unit tested)

| Service method | Rules (BA IDs) |
|---|---|
| `LeadService.capture()` | Dedupe by `phone_e164` against open leads, merge source refs (BR-04). Web source → `priority_flag` (LEAD-06). |
| `LeadService.ageAll()` | `is_active = created_at > now-14d` (BR-01). Open stage and `last_activity_at < now-30d` → `LOST` (BR-02). |
| `DemoService.book()` | Session in the future, capacity, program fits the child's age. Creates an `attendance(kind=DEMO)` row (BR-07). Enqueues `DEMO_CONFIRMED` (BR-05). |
| `DemoService.onMarked()` | Increments `mark_version`, cancels the previous follow-up job, enqueues `demo.followup` with a 4 h + 0–60 min delay shifted into quiet hours (BR-06). |
| `EnrolmentService.activate()` (Mark as Enrolled) | Lead not already `CONVERTED`. Parent dedupe by phone/email. Batch capacity. Computes `base_end_date` from the batch calendar. Creates roster rows. `source=MANUAL`. Invite and welcome jobs (CUST-01, BR-09). |
| `EnrolmentService.renew()` | `term_no+1` (BR-12), new roster rows |
| `AttendanceService.markBatch()` | Coach must be assigned. The date window is session day ±1. Locked rows rejected (BR-22). An ABSENT regular row creates a credit (BR-15). Comp rows update the booking. Demo rows call `DemoService.onMarked()`. |
| `AttendanceService.override()` | Admin only, `confirm` and `reason` required, audited `OVERRIDE` (BR-14). Credit voided or created to match. |
| `CompensationService.request()` | Credit `AVAILABLE` (BR-19). Target starts at least 24 h from now in IST (BR-16) and on or before `end_date` (BR-17). Program age band fits the child (BR-18). Capacity. No duplicate on the same session. |
| `CompensationService.confirm()` | Credit → `USED`, roster row `kind=COMPENSATION`, `COMP_CONFIRMED` WhatsApp (BR-20). Attending a comp increments `sessions_attended` on the source enrolment (BR-15). |
| `BreakService.preview()` and `approve()` | At least 3 **consecutive scheduled** sessions of the batch (holidays skipped, not counted) (BR-21). On approval in one transaction: rows → `ON_BREAK`, `locked=true`; `end_date` extended by walking the batch calendar forward N sessions; new roster rows created; `BREAK_APPROVED` sent (BR-22). |
| `SchedulingService.assign()` | Actor role must be SUPER_COACH (BR-23). Coach is not on approved leave overlapping the session (BR-24). No double booking at overlapping times. Role is one of COACH_1/2/3, DEMO or TRAINEE (BR-27). |
| `CoachLeaveService.review()` and `decide()` | Two-step approval (BR-25) |
| `ProgressService.confirm()` | Recalculate `child_badges` (BR-31). Parent read models filter `CONFIRMED` (BR-29). |
| `MediaService.visibleToParent()` | `APPROVED`, the child is on that session's roster, and all tagged children have consent (BR-28) |
| `FeedbackService.moderate()` | Coach sees only `APPROVED_VISIBLE` (BR-30) |

---

## 5. RBAC permission matrix

`✔` = allowed · `own` = limited to own scope · `—` = denied. The server enforces this through `role_permissions` and scope predicates.

| Permission key | Admin | Super Coach | Coach | Parent |
|---|---|---|---|---|
| `lead:read` / `lead:write` | ✔ / ✔ | — | — | — (public form only) |
| `lead:enrol` (Mark as Enrolled) | ✔ | — | — | — |
| `demo:read` | ✔ | ✔ | own sessions (roster) | — |
| `demo:write` (book, rebook, cancel) | ✔ | — | — | via public booking |
| `customer:read` | ✔ | ✔ (no special-needs notes export) | own sessions, limited fields | own children |
| `customer:write` | ✔ | — | — | own (optional fields) |
| `enrolment:write` (edit, renew, cancel) | ✔ | — | — | — |
| `master:write` (centres, programs, batches, holidays) | ✔ | — | — | — |
| `session:event` (cancel, reschedule) | ✔ | — | — | — |
| `session:plan` (focus, outline) | — | ✔ | — | — |
| `coach_assignment:write` | **—** (BR-23) | ✔ | — | — |
| `coach_assignment:read` | ✔ | ✔ | own | coach profiles of own child |
| `attendance:mark` | ✔ | — | own sessions | — |
| `attendance:override` | ✔ (confirm + reason) | — | — | — |
| `attendance:read` | ✔ | ✔ | own sessions | own children |
| `coach_attendance:self` | — | — | ✔ | — |
| `coach_attendance:read` | ✔ | ✔ | own | — |
| `comp:request` | ✔ (assign) | — | — | own children |
| `comp:decide` | ✔ | — | — | — |
| `break:request` | ✔ | — | — | own children |
| `break:decide` | ✔ | — | — | — |
| `coach:read` | ✔ | ✔ (projection, no KYC or pay) | self | public profile |
| `coach:write` | ✔ | — | — | — |
| `coach_sensitive:read` | ✔ (audited reveal) | **—** (BR-26) | self (masked) | — |
| `coach_rating:write` | — | ✔ | read own | — |
| `coach_issue:report` | — | ✔ | — | — |
| `coach_issue:read` | ✔ | ✔ | — | — |
| `coach_issue:resolve` | ✔ | — | — | — |
| `leave:request` | — | — | ✔ | — |
| `leave:review` (initial) | — | ✔ | — | — |
| `leave:decide` (final) | ✔ | — | — | — |
| `training:write` | — | ✔ | RSVP own | — |
| `lesson_plan:write` | — | ✔ | rate | — |
| `dossier:write` / `dossier:ack` | ✔ / — | — / — | — / ✔ | — |
| `evaluation:write` (milestones, observations) | — | — | own sessions | — |
| `evaluation:confirm` | — | ✔ | — | — |
| `progress:read` | ✔ | ✔ | own sessions | own (confirmed only) |
| `mobak:request` | — | ✔ (curriculum) | — | own children |
| `mobak:confirm` | ✔ | — | — | — |
| `mobak:results` / `mobak:verify` | — / — | — / ✔ | assigned / — | — |
| `media:upload` | ✔ | ✔ | ✔ | child photo |
| `media:approve` | — | ✔ | — | — |
| `media:view` | ✔ | ✔ | own sessions | approved, own child's sessions, no download |
| `equipment:master` | ✔ | quantities | view own centre | — |
| `equipment_request:create` / `:review` / `:fulfil` | — / — / ✔ | — / ✔ / — | ✔ / — / — | — |
| `feedback:create` | — | — | session report | ✔ |
| `feedback:moderate` | — | ✔ | — | — |
| `ticket:create` | — | — | complaint | ✔ |
| `ticket:handle` | ✔ | department routed | — | — |
| `announcement:send` / `template:write` | ✔ / ✔ | — | — | — |
| `audit:read` | ✔ | — | — | — |
| `bi:read` | ✔ | sessions only | — | — |
| `user:manage` | ✔ | — | — | — |

---

## 6. Background jobs (pg-boss)

Times are IST (`tz: 'Asia/Kolkata'`). "Event" jobs are enqueued in the same transaction as the triggering change.

| Job name | Trigger | Timing | Action | Idempotency key |
|---|---|---|---|---|
| `notification.send` | Any `notify()` | Immediate, or `startAfter` if inside quiet hours | Render the template, call the provider adapter, update the `notifications` row. Throttled to N per minute (WhatsApp tier). | `dedupe_key` |
| `notification.fanout` | `POST /announcements`, session cancel or reschedule, holiday | Immediate or `scheduled_for` | Resolve the audience → `notification.send` per recipient | `announcement_id` |
| `demo.followup` | Demo marked (coach or override) | **4 h + random 0–60 min**, then pushed into 09:00–20:30 | Re-read the booking. If `mark_version` matches: ATTENDED → `DEMO_ATTENDED_FOLLOWUP` + admin conversion task (DEMO-09); NO_SHOW → `DEMO_NO_SHOW_REBOOK` with rebook link. | `demo-followup:<id>:<mark_version>` |
| `enrolment.onboard` | Mark as Enrolled | Immediate | Create or invite the parent user (`LOGIN_INVITE`), `WELCOME_TO_CLASS` WhatsApp | `enrol:<enrolment_id>` |
| `leads.ageing` | Cron | Daily 00:30 | Recompute `is_active`. Auto-`LOST` after 30 days without response. Log `SYSTEM` activity. | date |
| `enrolments.daily` | Cron | Daily 00:45 | `SCHEDULED → ACTIVE`, `ACTIVE ↔ ON_BREAK`, `→ COMPLETED` after `end_date`. Expire credits. Send `ENROLMENT_EXPIRING` at T-14 days (BR-13). | date |
| `sessions.generate` | Cron + batch create/update + holiday change | Daily 01:00 and on event | Materialise sessions 8 weeks ahead minus holidays. Create roster rows for active enrolments. | `batch:<id>:<date>` |
| `comp.auto-reject` | Cron | Hourly | `REQUESTED` comp bookings whose target starts in under 24 h → `REJECTED`, credit released, parent notified | booking id |
| `leave.conflict-check` | Leave → `APPROVED` | Immediate | Find active assignments overlapping the leave → in-app alert to the super coach (BA 3.4 step 6) | leave id |
| `media.process` | `POST /media/:id/complete` | Immediate (concurrency 2) | MIME sniff, size check, EXIF strip, thumbnail, watermarked derivative, video transcode → `PENDING_REVIEW` | media id |
| `media.cleanup` | Cron | Daily 02:00 | Delete abandoned `UPLOADING` objects older than 24 h | date |
| `pdf.mobak-report` | MOBAK → `VERIFIED` | Immediate | Render the results PDF → `reports` bucket → `PUBLISHED` → `MOBAK_RESULT_READY` | test id |
| `pdf.certificates` | Cron | Quarter end + 1 day, 03:00 | Quarterly certificate per active child (PROG-05) | `child:quarter` |
| `training.overdue` | Cron | Daily 01:30 | Compulsory assignments past the deadline → `OVERDUE`, notify coach and super coach | date |
| `bi.refresh` | Cron | Daily 02:30 | `REFRESH MATERIALIZED VIEW CONCURRENTLY` for BI views | date |
| `audit.partition` | Cron | 25th of each month | Create next month's `audit_logs` partition | month |
| `retention.purge` | Cron | Monthly, 1st at 03:30 | DPDP: purge PII of leads not converted for 12 months, anonymise long-inactive children (after notice) | month |
| `wa.inbound` | `POST /webhooks/whatsapp` | Immediate | Match the parent or lead by phone. Unknown number → `Lead(source=WHATSAPP)`. Log `WHATSAPP_IN` (counts as response). Delivery receipts update `notifications`. | `provider_msg_id` |

Backups (`pg_dump`, bucket mirror) run in the separate `backup` container's cron, outside pg-boss, so they still work when the app is down.

---

## 7. Backend folder structure (`server/`)

```text
server/
├─ package.json  tsconfig.json  Dockerfile  .env.example
├─ prisma/
│  ├─ schema.prisma            # models from §1 (snake_case @@map)
│  ├─ migrations/
│  ├─ sql/                     # audit trigger, BI materialized views, partition function
│  └─ seed.ts                  # roles/permissions, programs (Graspers…Players, Flippers, Yogis, Art of Falling), centres
├─ src/
│  ├─ server.ts                # API entrypoint (Fastify)
│  ├─ worker.ts                # pg-boss worker entrypoint (registers src/jobs)
│  ├─ app.ts                   # buildApp(): plugins + module routes
│  ├─ config/env.ts            # Zod-validated env
│  ├─ plugins/
│  │  ├─ auth.ts               # session cookie → req.user, requireAuth
│  │  ├─ rbac.ts               # requirePermission(), scope helpers
│  │  ├─ audit.ts              # Prisma extension + audit(reason) helper
│  │  ├─ errors.ts             # problem+json mapping
│  │  ├─ rate-limit.ts  captcha.ts  request-id.ts  openapi.ts
│  ├─ lib/
│  │  ├─ prisma.ts  boss.ts    # clients (boss.send inside tx)
│  │  ├─ time-ist.ts           # IST helpers, quiet hours, calendar walk
│  │  ├─ crypto.ts             # AES-GCM field + stream encryption
│  │  ├─ s3.ts                 # MinIO presign, get/put
│  │  └─ pdf/                  # mobak-report.tsx, certificate.tsx (@react-pdf/renderer)
│  ├─ integrations/
│  │  ├─ messaging/provider.ts # MessagingProvider interface
│  │  ├─ messaging/aisensy.ts  interakt.ts  sandbox.ts
│  │  └─ email/smtp.ts
│  ├─ modules/
│  │  ├─ identity/  public/  leads/  demos/  enrolment/  customers/
│  │  ├─ scheduling/  attendance/  compensation/  breaks/  messaging/
│  │  ├─ coaches/  leave/  training/  lesson-plans/  dossier/
│  │  ├─ progress/  mobak/  media/  equipment/  feedback/  tickets/
│  │  └─ audit/  bi/
│  │     # each module: routes.ts · schemas.ts (Zod in/out DTOs) · service.ts
│  │     #              repo.ts (scoped queries) · policy.ts · events.ts · service.test.ts
│  └─ jobs/
│     ├─ registry.ts           # names, cron schedules, retry policy
│     └─ handlers/             # one file per job in §6
└─ test/
   ├─ authz.matrix.test.ts     # role × endpoint expectations from §5
   ├─ rules/                   # BR-xx scenario tests (comp 24h, break ≥3, lead ageing…)
   └─ fixtures/whatsapp/
infra/
├─ docker-compose.yml          # caddy, web-public, api, api-migrate, worker, postgres, minio, backup
├─ Caddyfile
└─ backup/                     # dump, encrypt, mirror, restore-verify scripts
```


### Added 2026-12-05 (Admin governance screens)

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/settings/audit-log?includeSignIns&limit` | `audit:read` | Trail without changed values |
| GET | `/settings/role-permissions` | `user:manage` | Read only |
| GET, PUT | `/legal-documents/draft` | `legal:publish` | Working copy of the parent terms |
| POST | `/legal-documents/draft/publish` | `legal:publish` | Publishes TERMS and PARENT_DOS_DONTS, acceptance not yet required |
| GET | `/legal-documents/acceptances` | `legal:publish` | Who accepted which version |


### Added 2026-12-05 (reports and academy settings)

| Method | Path | Permission | Notes |
|---|---|---|---|
| GET | `/analytics/summary` | `bi:read` | Counts for the analytics screen (BI-01, BI-02) |
| GET | `/exports/:entity?from&to&programId` | `customer:list` | EX-01 every export audited; EX-02 formula-safe cells |
| GET, PUT | `/settings/academy-profile` | signed in / `master:write` | Name, tagline, contacts |
| GET, PUT | `/settings/brand-palette` | signed in / `master:write` | Four colours; `null` resets |
