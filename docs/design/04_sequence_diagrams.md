# 04 · Sequence Diagrams

**Version:** 1.0 · **Date:** 28 Nov 2026 · Endpoints, entities, job names and template keys are the ones defined in `02_LLD.md`. Use case IDs refer to `03_use_cases.md`.

**Common participants:** `SPA` (React portals), `SITE` (Next.js public site), `API` (Fastify), `DB` (PostgreSQL), `Q` (the pg-boss queue, stored in the same Postgres), `WK` (worker), `WA` (WhatsApp BSP), `S3` (MinIO).
**Common behaviour, not repeated in every diagram:** every API call passes authentication, `requirePermission` and scope checks. Every mutation writes to `audit_logs` in the same transaction. Jobs are enqueued inside the business transaction. `notification.send` writes an in-app notification as well as sending the WhatsApp template.

---

## 1. Website enquiry → lead (UC-01)

```mermaid
sequenceDiagram
  autonumber
  actor V as Visitor
  participant SITE as Public site
  participant API
  participant DB
  participant SPA as Admin SPA
  V->>SITE: Fill enquiry form (parent name, phone, child age, program)
  SITE->>API: POST /api/v1/public/enquiries + captcha token
  API->>API: Verify captcha, rate limit, Zod validate, normalise phone to E.164
  API->>DB: SELECT open lead by phone_e164
  alt No open lead
    API->>DB: INSERT leads (stage NEW, source WEBSITE, priority_flag true, is_active true)
  else Open lead exists
    API->>DB: UPDATE leads (merge fields, last_activity_at now)
  end
  API->>DB: INSERT lead_activities (SYSTEM, counts_as_response true)
  API-->>SITE: 201 {leadId}
  SITE-->>V: Thank-you page ("we will call you")
  SPA->>API: GET /api/v1/leads?priority=true
  API-->>SPA: Lead highlighted "Call on priority" (LEAD-06)
```

## 2. Demo booking (web and admin) with WhatsApp confirmation (UC-02, UC-05)

```mermaid
sequenceDiagram
  autonumber
  actor V as Parent or Visitor
  actor A as Admin
  participant SITE as Public site
  participant SPA as Admin SPA
  participant API
  participant DB
  participant Q as pg-boss
  participant WK as Worker
  participant WA as WhatsApp BSP
  alt Web self-booking
    V->>SITE: Choose centre, program, child age
    SITE->>API: GET /api/v1/public/demo-slots?centerId&programId&childAgeMonths
    API->>DB: Future sessions, age band fits, capacity left
    API-->>SITE: Slots
    V->>SITE: Pick slot, enter contact details
    SITE->>API: POST /api/v1/public/demo-bookings
    API->>DB: Upsert lead by phone (source WEBSITE)
  else Admin books for parent
    A->>SPA: Open lead, click Book demo, pick session
    SPA->>API: POST /api/v1/demos {leadId, sessionId}
  end
  API->>DB: BEGIN
  API->>DB: Lock session row, re-check capacity
  API->>DB: INSERT demo_bookings (BOOKED, booked_via)
  API->>DB: INSERT attendance (kind DEMO, status UNMARKED)
  API->>DB: UPDATE leads SET stage DEMO_REQUESTED
  API->>Q: send notification.send (DEMO_CONFIRMED, dedupe demo-confirm:bookingId)
  API->>DB: COMMIT
  API-->>SITE: 201 booking (web path)
  API-->>SPA: 201 booking (admin path)
  Q->>WK: notification.send
  WK->>DB: Render template variables (date, venue, time, do's and don'ts)
  WK->>WA: sendTemplate DEMO_CONFIRMED
  WA-->>WK: provider_message_id
  WK->>DB: UPDATE notifications SET status SENT
  WA-->>V: WhatsApp confirmation
  WA->>API: POST /api/v1/webhooks/whatsapp (delivered)
  API->>DB: UPDATE notifications SET status DELIVERED
```

## 3. Coach marks demo attendance → delayed 4–5 h follow-up (UC-07, UC-08)

```mermaid
sequenceDiagram
  autonumber
  actor C as Coach
  participant SPA as Coach SPA
  participant API
  participant DB
  participant Q as pg-boss
  participant WK as Worker
  participant WA as WhatsApp BSP
  actor P as Parent
  C->>SPA: Open today's session
  SPA->>API: GET /api/v1/sessions/{id}/roster
  API-->>SPA: Rows, DEMO first and highlighted
  C->>SPA: Mark demo child PRESENT or ABSENT, submit
  SPA->>API: PUT /api/v1/attendance/batch {sessionId, entries}
  API->>DB: BEGIN, check coach assigned and session day window
  API->>DB: UPDATE attendance SET status, marked_by, version+1
  API->>DB: UPDATE demo_bookings SET status ATTENDED or NO_SHOW, mark_version+1
  API->>DB: UPDATE leads SET stage DEMO_ATTENDED or DEMO_NO_SHOW
  opt Earlier follow-up job exists
    API->>Q: cancel(followup_job_id)
  end
  API->>API: runAt = markedAt + 4h + random 0-60 min, shifted into 09:00-20:30 IST
  API->>Q: send demo.followup {bookingId, markVersion} startAfter runAt
  API->>DB: UPDATE demo_bookings SET followup_job_id
  API->>DB: COMMIT
  API-->>SPA: 200
  Note over Q: about 4-5 hours later
  Q->>WK: demo.followup
  WK->>DB: Reload booking
  alt mark_version changed (admin corrected)
    WK->>WK: Exit, newer job owns it
  else ATTENDED
    WK->>WA: sendTemplate DEMO_ATTENDED_FOLLOWUP
    WK->>DB: INSERT lead_activities (conversion task for admin)
  else NO_SHOW
    WK->>WA: sendTemplate DEMO_NO_SHOW_REBOOK with rebook link
  end
  WK->>DB: UPDATE demo_bookings SET followup_sent_at
  WA-->>P: Follow-up WhatsApp
```

## 4. Demo → Mark as Enrolled → onboarding (UC-11, UC-13)

```mermaid
sequenceDiagram
  autonumber
  actor A as Admin
  participant SPA as Admin SPA
  participant API
  participant DB
  participant Q as pg-boss
  participant WK as Worker
  participant WA as WhatsApp BSP
  actor P as Parent
  Note over A: Fee collected offline (cash, UPI, bank transfer)
  A->>SPA: Lead (DEMO_ATTENDED), click Mark as Enrolled
  SPA->>API: GET /api/v1/batches?programId&centerId
  API-->>SPA: Batches with free capacity
  A->>SPA: Confirm parent and child details, program, batch, start date, sessions total, payment note
  SPA->>SPA: Confirmation dialog
  SPA->>API: POST /api/v1/leads/{id}/enrol {confirm true, ...}
  API->>DB: BEGIN, SELECT lead FOR UPDATE (stage not CONVERTED)
  API->>DB: Find parent by phone or email
  alt New family
    API->>DB: INSERT users (INVITED, role PARENT), parents
  else Existing parent
    API->>DB: Reuse parent (child added to account)
  end
  API->>DB: INSERT children, guardianships
  API->>API: base_end_date = walk batch calendar for sessions_total, skipping holidays
  API->>DB: INSERT enrolments (source MANUAL, payment_note, term_no 1, status ACTIVE or SCHEDULED)
  API->>DB: INSERT attendance rows (kind REGULAR, UNMARKED) for generated sessions
  API->>DB: UPDATE leads SET stage CONVERTED, converted_parent_id
  API->>DB: INSERT audit_logs (CREATE enrolment)
  API->>Q: send enrolment.onboard {enrolmentId}
  API->>DB: COMMIT
  API-->>SPA: 201 enrolment (child now on batch roster)
  Q->>WK: enrolment.onboard
  opt Parent user INVITED
    WK->>DB: Create invite token (72h, hashed)
    WK->>WA: sendTemplate LOGIN_INVITE (OTP login or set-password link)
  end
  WK->>WA: sendTemplate WELCOME_TO_CLASS (batch, venue, time)
  WA-->>P: Invite and welcome messages
```

## 5. Parent first login with forced T&C (UC-70, UC-14)

```mermaid
sequenceDiagram
  autonumber
  actor P as Parent
  participant SPA as Parent SPA
  participant API
  participant DB
  participant WA as WhatsApp BSP
  P->>SPA: Enter registered mobile
  SPA->>API: POST /api/v1/auth/otp/request {phone, captcha}
  API->>DB: Find active or invited user, store OTP hash (5 min, 5 tries)
  API->>WA: sendTemplate OTP_LOGIN
  WA-->>P: OTP
  P->>SPA: Enter OTP
  SPA->>API: POST /api/v1/auth/otp/verify
  API->>DB: Verify, user status ACTIVE, INSERT auth_sessions
  API-->>SPA: Set-Cookie session (HttpOnly, Secure)
  SPA->>API: GET /api/v1/auth/me
  API->>DB: Legal documents requiring acceptance without a matching acceptance
  API-->>SPA: pendingLegalDocuments [TERMS v3, PARENT_DOS_DONTS v2]
  SPA->>SPA: Blocking modal, no close button, Accept disabled until scrolled to end
  P->>SPA: Scroll to end, Accept
  SPA->>API: POST /api/v1/legal-documents/{id}/accept {scrolledToEnd true}
  API->>DB: INSERT document_acceptances (ip, ua)
  SPA->>SPA: Show Do's and Don'ts, then consent screen
  P->>SPA: Choose consents (photo display, progress assessment, WhatsApp)
  SPA->>API: POST /api/v1/consents
  API->>DB: INSERT consents (policy_version, PORTAL_CHECKBOX)
  SPA->>API: GET /api/v1/me/children
  API-->>SPA: Child tabs, dashboard unlocked
  Note over API: Until acceptance, every other endpoint returns 403 TERMS_PENDING
```

## 6. Parent books a compensation class (UC-30, UC-31)

```mermaid
sequenceDiagram
  autonumber
  actor P as Parent
  actor A as Admin
  participant SPA
  participant API
  participant DB
  participant Q as pg-boss
  participant WK as Worker
  participant WA as WhatsApp BSP
  actor C as Coach
  P->>SPA: Open Compensation tab
  SPA->>API: GET /api/v1/children/{id}/comp-balance
  API-->>SPA: available 2, expires_on 2027-03-31
  alt Balance 0 or past end date
    SPA-->>P: Book button locked (BR-19, BR-17)
  else Balance above 0
    SPA->>API: GET /api/v1/compensations/eligible-sessions?childId
    API->>DB: Sessions at any centre, program age band fits child, start at least 24h from now IST, on or before end_date, capacity left
    API-->>SPA: Eligible sessions
    P->>SPA: Pick a session, submit
    SPA->>API: POST /api/v1/compensations {childId, targetSessionId}
    API->>DB: BEGIN, re-validate rules, SELECT AVAILABLE credit FOR UPDATE
    API->>DB: UPDATE compensation_credits SET status HELD
    API->>DB: INSERT compensation_bookings (REQUESTED, PARENT)
    API->>Q: notification.send COMP_REQUESTED_ACK
    API->>DB: COMMIT
    API-->>SPA: 201, counter now 1
  end
  A->>SPA: Compensation queue
  SPA->>API: GET /api/v1/compensations?status=REQUESTED
  A->>SPA: Confirm (dialog)
  SPA->>API: PATCH /api/v1/compensations/{id}/status {CONFIRMED, confirm true}
  API->>DB: BEGIN, re-check 24h and capacity
  API->>DB: UPDATE credit USED, booking CONFIRMED
  API->>DB: INSERT attendance (kind COMPENSATION, target session)
  API->>Q: notification.send COMP_CONFIRMED
  API->>DB: COMMIT
  Q->>WK: notification.send
  WK->>WA: sendTemplate COMP_CONFIRMED
  WA-->>P: Confirmation
  C->>SPA: Open target session roster
  SPA->>API: GET /api/v1/sessions/{id}/roster
  API-->>SPA: Child shown flagged Compensation
  Note over API,DB: Not decided by T-24h, comp.auto-reject releases the credit
```

## 7. Break request → approval → freeze and extend end date (UC-33, UC-34)

```mermaid
sequenceDiagram
  autonumber
  actor P as Parent
  actor A as Admin
  participant SPA
  participant API
  participant DB
  participant Q as pg-boss
  participant WA as WhatsApp BSP
  P->>SPA: Open Break tab
  SPA->>API: GET /api/v1/break-fee-slabs
  API-->>SPA: Pricing and duration table (info only, paid offline)
  P->>SPA: Select from and to dates
  SPA->>API: POST /api/v1/break-requests/preview {enrolmentId, from, to}
  API->>DB: Scheduled sessions of the batch in the range (holidays skipped)
  alt Fewer than 3 consecutive sessions
    API-->>SPA: 422 BREAK_TOO_SHORT (normal absence and comp apply)
  else 3 or more consecutive
    API-->>SPA: sessionsAffected 4, newEndDate preview
    P->>SPA: Submit
    SPA->>API: POST /api/v1/break-requests
    API->>DB: INSERT break_requests (REQUESTED, PARENT)
    API-->>SPA: 201
  end
  Note over A,P: Admin collects break fee offline
  A->>SPA: Break requests, Approve, enter fee note, confirm dialog
  SPA->>API: POST /api/v1/break-requests/{id}/approve {feeNote, confirm true}
  API->>DB: BEGIN, SELECT enrolment FOR UPDATE, re-validate
  API->>DB: UPDATE attendance SET status ON_BREAK, locked true, break_request_id (rows in range)
  API->>API: new end_date = walk batch calendar forward N sessions after current end_date
  API->>DB: UPDATE enrolments SET end_date, version+1
  API->>DB: INSERT attendance rows for the extension sessions
  API->>DB: UPDATE break_requests SET APPROVED, new_end_date, fee_note, decided_by
  API->>DB: INSERT audit_logs (APPROVE break, before and after end_date)
  API->>Q: notification.send BREAK_APPROVED
  API->>DB: COMMIT
  API-->>SPA: 200
  Q-->>WA: sendTemplate BREAK_APPROVED (through worker)
  WA-->>P: Break confirmed, new re-enrolment date
  Note over DB: Coach roster shows these rows greyed out, PUT and PATCH on locked rows return 409
```

## 8. Coach leave → super coach → admin → scheduling excludes the coach (UC-22..24)

```mermaid
sequenceDiagram
  autonumber
  actor C as Coach
  actor SC as Super Coach
  actor A as Admin
  participant SPA
  participant API
  participant DB
  participant Q as pg-boss
  participant WK as Worker
  C->>SPA: Request leave (dates, full or half day, reason)
  SPA->>API: POST /api/v1/coach-leaves
  API->>DB: INSERT coach_leaves (PENDING_SUPER_COACH)
  API->>Q: notification.send to super coaches (in-app)
  SC->>SPA: Leave queue and leave list
  SPA->>API: GET /api/v1/coach-leaves?status=PENDING_SUPER_COACH
  alt Needs correction
    SC->>SPA: Return with comment
    SPA->>API: POST /api/v1/coach-leaves/{id}/review {RETURN}
    API->>DB: status RETURNED
    C->>SPA: Edit and resubmit
    SPA->>API: PATCH /api/v1/coach-leaves/{id}
    API->>DB: status PENDING_SUPER_COACH
  end
  SC->>SPA: Recommend (initial approval)
  SPA->>API: POST /api/v1/coach-leaves/{id}/review {RECOMMEND}
  API->>DB: status PENDING_ADMIN, sc_actor_id, sc_at
  A->>SPA: Final approval
  SPA->>API: POST /api/v1/coach-leaves/{id}/decision {APPROVE, confirm true}
  API->>DB: status APPROVED, admin_actor_id, audit
  API->>Q: send leave.conflict-check and LEAVE_DECISION
  API-->>SPA: 200
  Q->>WK: leave.conflict-check
  WK->>DB: Active coach_assignments overlapping leave dates
  WK->>DB: INSERT notifications (super coach: reassign sessions X, Y)
  SC->>SPA: Open scheduling for a session in the leave range
  SPA->>API: GET /api/v1/coaches/availability?sessionId
  API->>DB: Active coaches NOT IN approved leave overlapping session, no clashing assignment
  API-->>SPA: Coach on leave not listed (BR-24)
```

## 9. Super coach assigns coaches to sessions (UC-20)

```mermaid
sequenceDiagram
  autonumber
  actor SC as Super Coach
  actor A as Admin
  participant SPA
  participant API
  participant DB
  participant Q as pg-boss
  SC->>SPA: Scheduling board, choose batch and date range
  SPA->>API: GET /api/v1/sessions?batchId&from&to
  SPA->>API: GET /api/v1/coaches/availability?date&from&to
  API-->>SPA: Selectable coaches (leave excluded)
  SC->>SPA: Assign coach as COACH_1, recurrence WEEKLY
  SPA->>API: POST /api/v1/coach-assignments {batchId, from, to, recurrence, coachId, role}
  API->>API: requirePermission coach_assignment:write (SUPER_COACH only)
  API->>DB: BEGIN
  loop Each session in range
    API->>DB: Check leave overlap and time clash for coach
    API->>DB: INSERT coach_assignments (role, recurrence_group_id, assigned_by)
  end
  API->>DB: COMMIT
  API->>Q: notification.send to coach (in-app schedule update)
  API-->>SPA: 201 {created, skipped with reasons}
  Note over A,API: Admin calling the same endpoint gets 403 (BR-23). DB trigger also rejects non super coach assigned_by.
  SC->>SPA: Ad hoc swap for one session
  SPA->>API: PATCH /api/v1/coach-assignments/{id} {coachId}
  API-->>SPA: 200
```

## 10. Coach attendance marking + admin override with confirmation and audit (UC-26, UC-25, UC-27)

```mermaid
sequenceDiagram
  autonumber
  actor C as Coach
  actor A as Admin
  participant SPA
  participant API
  participant DB
  C->>SPA: Check in at venue
  SPA->>API: POST /api/v1/coach-attendance/check-in {sessionId, lat, lng, photoMediaId}
  API->>DB: INSERT coach_attendance (PRESENT or LATE)
  SPA->>API: GET /api/v1/sessions/{id}/roster
  API-->>SPA: Demo, comp, regular rows, break rows locked
  C->>SPA: Mark children, submit
  SPA->>API: PUT /api/v1/attendance/batch
  API->>DB: BEGIN
  loop Each entry
    alt Row locked (ON_BREAK)
      API->>API: reject entry 409 ROW_LOCKED
    else REGULAR marked ABSENT
      API->>DB: UPDATE attendance, INSERT compensation_credits (AVAILABLE, expires_on end_date)
    else REGULAR marked PRESENT
      API->>DB: UPDATE attendance, enrolments.sessions_attended+1
    else COMPENSATION row
      API->>DB: UPDATE attendance, booking ATTENDED or MISSED, source enrolment sessions_attended+1 if present
    end
  end
  API->>DB: COMMIT
  API-->>SPA: 200 with per-row results
  Note over A: Later, parent reports discrepancy
  A->>SPA: Child attendance, change ABSENT to PRESENT
  SPA->>SPA: Confirmation dialog with mandatory reason (BR-14)
  A->>SPA: Confirm
  SPA->>API: PATCH /api/v1/attendance/{id} {status PRESENT, reason, confirm true, version}
  API->>DB: BEGIN, optimistic lock on version
  API->>DB: UPDATE attendance SET status PRESENT
  API->>DB: UPDATE compensation_credits SET status VOID (if still AVAILABLE)
  API->>DB: UPDATE enrolments counters
  API->>DB: INSERT audit_logs (OVERRIDE, before ABSENT, after PRESENT, reason, ip)
  API->>DB: COMMIT
  API-->>SPA: 200
  Note over API: Credit already USED means the override is rejected with 409 CREDIT_IN_USE unless the booking is cancelled first
```

## 11. Session photo upload → super coach approval → parent view-only signed URL (UC-57..59)

```mermaid
sequenceDiagram
  autonumber
  actor C as Coach
  actor SC as Super Coach
  actor P as Parent
  participant SPA
  participant API
  participant DB
  participant S3 as MinIO
  participant Q as pg-boss
  participant WK as Worker
  C->>SPA: Select photos for session
  SPA->>API: POST /api/v1/media/uploads {sessionId, mime, bytes}
  API->>DB: INSERT media (UPLOADING, context SESSION)
  API->>S3: Presign PUT media-originals/key (5 min, size and type limit)
  API-->>SPA: {mediaId, uploadUrl}
  SPA->>S3: PUT file
  SPA->>API: PUT /api/v1/media/{id}/tags {childIds}
  SPA->>API: POST /api/v1/media/{id}/complete
  API->>DB: status PROCESSING
  API->>Q: send media.process
  Q->>WK: media.process
  WK->>S3: GET original
  WK->>WK: MIME sniff, strip EXIF and GPS, thumbnail, watermark derivative
  WK->>S3: PUT media-derived/key
  WK->>DB: status PENDING_REVIEW, derived_key, thumb_key
  SC->>SPA: Media review queue
  SPA->>API: GET /api/v1/media?status=PENDING_REVIEW
  SC->>SPA: Approve
  SPA->>API: POST /api/v1/media/{id}/review {APPROVE}
  API->>DB: status APPROVED, reviewed_by, audit
  P->>SPA: Open session gallery
  SPA->>API: GET /api/v1/sessions/{id}/media
  API->>DB: APPROVED media where child on roster and all tagged children have display consent
  API-->>SPA: Media list (thumb ids only)
  SPA->>API: GET /api/v1/media/{id}/view-url
  API->>S3: Presign GET media-derived/key, 5 min, inline disposition
  API-->>SPA: Signed URL
  SPA->>S3: GET derivative
  SPA-->>P: Displayed, no download control, context menu disabled
```

## 12. Milestone marked by coach → super coach confirms → parent progress and badges (UC-48..50)

```mermaid
sequenceDiagram
  autonumber
  actor SC as Super Coach
  actor C as Coach
  actor P as Parent
  participant SPA
  participant API
  participant DB
  SC->>SPA: Plan session 1-2 weeks ahead
  SPA->>API: PATCH /api/v1/sessions/{id}/plan {focusArea, outline, milestoneIds}
  API->>DB: UPDATE sessions, INSERT session_milestone_focus
  P->>SPA: Dashboard
  SPA->>API: GET /api/v1/children/{id}/next-session
  API-->>SPA: Outline and focus of next session only (BR-33)
  Note over C: After the session
  C->>SPA: Evaluation grid
  SPA->>API: GET /api/v1/sessions/{id}/evaluations
  C->>SPA: Tick observed milestones, score traits, submit
  SPA->>API: PUT /api/v1/sessions/{id}/evaluations {items, submit true}
  API->>DB: UPSERT child_milestones and observations (SUBMITTED)
  SC->>SPA: Confirmation queue
  SPA->>API: GET /api/v1/evaluations/pending
  alt Looks right
    SC->>SPA: Confirm
    SPA->>API: POST /api/v1/evaluations/decide {ids, CONFIRM}
    API->>DB: BEGIN, status CONFIRMED, confirmed_by
    API->>DB: Recalculate child_badges progress_pct, COMPLETED if requirement met
    API->>DB: COMMIT
  else Needs correction
    SC->>SPA: Return with comment
    SPA->>API: POST /api/v1/evaluations/decide {ids, RETURN, comment}
    API->>DB: status RETURNED, coach notified in-app
  end
  P->>SPA: Progress tab
  SPA->>API: GET /api/v1/children/{id}/progress
  API->>DB: CONFIRMED milestones and observations only (BR-29)
  API-->>SPA: Badge bar (locked badges faded), milestone tracker, radar data
```

## 13. MOBAK request → test → results PDF (UC-51..55)

```mermaid
sequenceDiagram
  autonumber
  actor P as Parent
  actor A as Admin
  actor C as Coach
  actor SC as Super Coach
  participant SPA
  participant API
  participant DB
  participant Q as pg-boss
  participant WK as Worker
  participant S3 as MinIO
  participant WA as WhatsApp BSP
  P->>SPA: Request MOBAK test
  SPA->>API: POST /api/v1/mobak-tests {childId}
  API->>DB: INSERT mobak_tests (PARENT_REQUEST, REQUESTED)
  Note over A,P: Fee collected offline
  A->>SPA: Confirm, enter fee note, choose coach and session
  SPA->>API: POST /api/v1/mobak-tests/{id}/confirm {feeNote, assignedCoachId, sessionId, confirm true}
  API->>DB: CONFIRMED then SCHEDULED, audit
  API->>Q: notification.send MOBAK_CONFIRMED (parent) and in-app (coach, super coach)
  C->>SPA: Conduct test, enter item scores
  SPA->>API: PUT /api/v1/mobak-tests/{id}/results {items}
  API->>DB: INSERT mobak_results, status CONDUCTED
  SC->>SPA: Review results
  SPA->>API: POST /api/v1/mobak-tests/{id}/verify
  API->>DB: status VERIFIED, verified_by
  API->>Q: send pdf.mobak-report
  Q->>WK: pdf.mobak-report
  WK->>DB: Load child, results, history
  WK->>WK: Render PDF (react-pdf)
  WK->>S3: PUT reports/mobak/id.pdf
  WK->>DB: status PUBLISHED, report_object_key
  WK->>WA: sendTemplate MOBAK_RESULT_READY
  P->>SPA: View results, Download
  SPA->>API: GET /api/v1/mobak-tests/{id}/report
  API->>S3: Presign GET (5 min)
  API-->>SPA: Signed URL
  SPA->>S3: GET PDF
```

## 14. Lead ageing nightly job (UC-09)

```mermaid
sequenceDiagram
  autonumber
  participant CRON as pg-boss cron
  participant WK as Worker
  participant DB
  CRON->>WK: leads.ageing (daily 00:30 Asia/Kolkata, singleton per date)
  WK->>DB: UPDATE leads SET is_active = (created_at > now - 14 days) WHERE stage is open
  WK->>DB: SELECT open leads (NEW, CONTACTED, DEMO_REQUESTED, DEMO_ATTENDED, DEMO_NO_SHOW) WHERE last_activity_at < now - 30 days
  loop Batches of 500
    WK->>DB: BEGIN
    WK->>DB: UPDATE leads SET stage LOST, lost_reason NO_RESPONSE_30D
    WK->>DB: INSERT lead_activities (STAGE_CHANGE, SYSTEM)
    WK->>DB: INSERT audit_logs (system actor)
    WK->>DB: COMMIT
  end
  WK->>DB: INSERT job summary (counts) for admin dashboard
  Note over DB: last_activity_at moves on inbound WhatsApp, logged calls and bookings. A lost lead that re-engages is reopened to CONTACTED.
```

## 15. Ticket raise → resolve (UC-68, UC-69)

```mermaid
sequenceDiagram
  autonumber
  actor P as Parent
  actor A as Admin
  participant SPA
  participant API
  participant DB
  participant Q as pg-boss
  participant WA as WhatsApp BSP
  P->>SPA: Raise ticket (subject, description, child, attachment)
  SPA->>API: POST /api/v1/tickets {kind PARENT_TICKET}
  API->>DB: INSERT tickets (OPEN, number T-2026-000123, department routed)
  API->>Q: in-app notification to admins
  API-->>SPA: 201 ticket number
  A->>SPA: Tickets tab
  SPA->>API: GET /api/v1/tickets?status=OPEN
  A->>SPA: Acknowledge and assign self
  SPA->>API: POST /api/v1/tickets/{id}/status {ACKNOWLEDGED}
  SPA->>API: POST /api/v1/tickets/{id}/assign {userId}
  A->>SPA: Reply to parent
  SPA->>API: POST /api/v1/tickets/{id}/comments {body, internal false}
  API->>Q: notification.send TICKET_UPDATE
  Q-->>WA: TICKET_UPDATE (through worker)
  A->>SPA: Resolve with note
  SPA->>API: POST /api/v1/tickets/{id}/status {RESOLVED, note}
  API->>DB: status RESOLVED, resolved_at, audit
  alt Parent satisfied
    P->>SPA: Close
    SPA->>API: POST /api/v1/tickets/{id}/status {CLOSED}
  else Parent not satisfied
    P->>SPA: Reopen with comment
    SPA->>API: POST /api/v1/tickets/{id}/status {IN_PROGRESS}
  end
  Note over A,P: Coach complaints use the same flow with kind COACH_COMPLAINT and department routing to admin or super coach
```
