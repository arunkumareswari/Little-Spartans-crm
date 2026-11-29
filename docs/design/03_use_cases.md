# 03 · Use Cases

**Version:** 1.0 · **Date:** 28 Nov 2026 · Business rule IDs (`BR-xx`) and requirement IDs (`LEAD-01` etc.) refer to `docs/requirements/02_business_analysis.md`. Endpoints and entities refer to `02_LLD.md`. Scope v1.1 applies: no payments and no B2B.

Mermaid has no native UML use-case diagram, so each diagram below is a flowchart drawn in use-case style: actors are on the left in grey boxes, use cases are the rounded "stadium" shapes inside the system boundary, and dotted arrows show `include` and `extend` relationships.

## Actors

| Actor | Type | Description |
|---|---|---|
| Visitor | Primary, anonymous | Prospective parent on the public website |
| Parent | Primary | Enrolled family. Can have several children. |
| Coach | Primary | Delivers sessions. Uses a mobile phone at the venue. |
| Super Coach | Primary | Coaching lead: scheduling, approvals, training, content |
| Admin | Primary | Back office: CRM, enrolment, masters, overrides, messaging |
| System / Scheduler | Secondary, internal | pg-boss cron and delayed jobs |
| WhatsApp provider | Secondary, external | BSP that sends templates and delivers inbound messages and receipts |

---

## 1. Use case diagrams

### 1.1 Visitor and Parent

```mermaid
flowchart LR
  VIS["Visitor"]:::actor
  PAR["Parent"]:::actor
  subgraph sys["Little Spartans Platform"]
    UC01(["UC-01 Submit website enquiry"]):::uc
    UC02(["UC-02 Book demo online"]):::uc
    UC70(["UC-70 Log in (OTP / password)"]):::uc
    UC14(["UC-14 First login: accept T&C"]):::uc
    UC16(["UC-16 View child dashboard"]):::uc
    UC17(["UC-17 Update profile and consents"]):::uc
    UC28(["UC-28 View attendance and remaining sessions"]):::uc
    UC30(["UC-30 Book compensation class"]):::uc
    UC33(["UC-33 Request break"]):::uc
    UC37(["UC-37 View notifications and updates"]):::uc
    UC50(["UC-50 View progress and badges"]):::uc
    UC51(["UC-51 Request MOBAK test"]):::uc
    UC55(["UC-55 Download MOBAK report / certificate"]):::uc
    UC59(["UC-59 View session media"]):::uc
    UC65(["UC-65 Give feedback"]):::uc
    UC68(["UC-68 Raise ticket"]):::uc
  end
  VIS --- UC01
  VIS --- UC02
  PAR --- UC02
  PAR --- UC70
  PAR --- UC16
  PAR --- UC17
  PAR --- UC28
  PAR --- UC30
  PAR --- UC33
  PAR --- UC37
  PAR --- UC50
  PAR --- UC51
  PAR --- UC55
  PAR --- UC59
  PAR --- UC65
  PAR --- UC68
  UC70 -. "include (first time)" .-> UC14
  classDef actor fill:#e8e8e8,stroke:#555,color:#111
  classDef uc fill:#fff4e6,stroke:#e8590c,color:#111
```

### 1.2 Admin: CRM, enrolment, attendance, compensation and breaks

```mermaid
flowchart LR
  ADM["Admin"]:::actor
  subgraph sys["Little Spartans Platform"]
    UC03(["UC-03 Add lead manually"]):::uc
    UC04(["UC-04 Work lead funnel"]):::uc
    UC05(["UC-05 Book / rebook demo for parent"]):::uc
    UC06(["UC-06 View demo list"]):::uc
    UC11(["UC-11 Mark as Enrolled"]):::uc
    UC13(["UC-13 Onboard family"]):::uc
    UC12(["UC-12 Renew enrolment"]):::uc
    UC15(["UC-15 View customers and flags"]):::uc
    UC18(["UC-18 Manage centres, programs, batches"]):::uc
    UC19(["UC-19 Declare class event"]):::uc
    UC24(["UC-24 Decide coach leave (final)"]):::uc
    UC27(["UC-27 Override attendance"]):::uc
    UC31(["UC-31 Decide comp request"]):::uc
    UC32(["UC-32 Assign comp manually"]):::uc
    UC34(["UC-34 Approve / create break"]):::uc
  end
  ADM --- UC03
  ADM --- UC04
  ADM --- UC05
  ADM --- UC06
  ADM --- UC11
  ADM --- UC12
  ADM --- UC15
  ADM --- UC18
  ADM --- UC19
  ADM --- UC24
  ADM --- UC27
  ADM --- UC31
  ADM --- UC32
  ADM --- UC34
  UC11 -. "include" .-> UC13
  UC04 -. "extend" .-> UC05
  UC04 -. "extend" .-> UC11
  classDef actor fill:#e8e8e8,stroke:#555,color:#111
  classDef uc fill:#e7f5ff,stroke:#1971c2,color:#111
```

### 1.3 Admin: operations and platform

```mermaid
flowchart LR
  ADM["Admin"]:::actor
  subgraph sys["Little Spartans Platform"]
    UC35(["UC-35 Send announcement"]):::uc
    UC36(["UC-36 Manage templates and FAQ"]):::uc
    UC38(["UC-38 Onboard / maintain coach master"]):::uc
    UC52(["UC-52 Confirm MOBAK request"]):::uc
    UC60(["UC-60 Manage equipment master"]):::uc
    UC63(["UC-63 Fulfil equipment request"]):::uc
    UC69(["UC-69 Handle ticket / complaint"]):::uc
    UC71(["UC-71 Manage users and roles"]):::uc
    UC72(["UC-72 View audit log"]):::uc
    UC73(["UC-73 View BI dashboards"]):::uc
    UC70(["UC-70 Log in with MFA"]):::uc
  end
  ADM --- UC70
  ADM --- UC35
  ADM --- UC36
  ADM --- UC38
  ADM --- UC52
  ADM --- UC60
  ADM --- UC63
  ADM --- UC69
  ADM --- UC71
  ADM --- UC72
  ADM --- UC73
  classDef actor fill:#e8e8e8,stroke:#555,color:#111
  classDef uc fill:#e7f5ff,stroke:#1971c2,color:#111
```

### 1.4 Super Coach

```mermaid
flowchart LR
  SC["Super Coach"]:::actor
  subgraph sys["Little Spartans Platform"]
    UC06(["UC-06 View demo list"]):::uc
    UC20(["UC-20 Assign coaches to sessions"]):::uc
    UC23(["UC-23 Review coach leave (initial)"]):::uc
    UC29(["UC-29 View session master list"]):::uc
    UC39(["UC-39 View coach master list"]):::uc
    UC40(["UC-40 Rate coach"]):::uc
    UC41(["UC-41 Set up training"]):::uc
    UC43(["UC-43 Upload lesson plan, set focus sport"]):::uc
    UC47(["UC-47 Plan session focus"]):::uc
    UC49(["UC-49 Confirm evaluations"]):::uc
    UC54(["UC-54 Verify MOBAK results"]):::uc
    UC56(["UC-56 Post monthly review"]):::uc
    UC58(["UC-58 Review session media"]):::uc
    UC62(["UC-62 Review equipment request"]):::uc
    UC66(["UC-66 Moderate feedback"]):::uc
    UC69(["UC-69 Handle routed complaint"]):::uc
  end
  SC --- UC06
  SC --- UC20
  SC --- UC23
  SC --- UC29
  SC --- UC39
  SC --- UC40
  SC --- UC41
  SC --- UC43
  SC --- UC47
  SC --- UC49
  SC --- UC54
  SC --- UC56
  SC --- UC58
  SC --- UC62
  SC --- UC66
  SC --- UC69
  classDef actor fill:#e8e8e8,stroke:#555,color:#111
  classDef uc fill:#ebfbee,stroke:#2f9e44,color:#111
```

### 1.5 Coach

```mermaid
flowchart LR
  CO["Coach"]:::actor
  subgraph sys["Little Spartans Platform"]
    UC21(["UC-21 View coaching schedule"]):::uc
    UC26(["UC-26 Check in / check out"]):::uc
    UC25(["UC-25 Mark student attendance"]):::uc
    UC07(["UC-07 Mark demo attendance"]):::uc
    UC48(["UC-48 Record milestones and observations"]):::uc
    UC57(["UC-57 Upload session media"]):::uc
    UC64(["UC-64 Submit session report"]):::uc
    UC22(["UC-22 Request leave"]):::uc
    UC42(["UC-42 RSVP training, view level"]):::uc
    UC44(["UC-44 View / rate lesson plan"]):::uc
    UC45(["UC-45 Read and acknowledge dossier"]):::uc
    UC46(["UC-46 View own profile and earnings"]):::uc
    UC53(["UC-53 Conduct MOBAK, enter results"]):::uc
    UC61(["UC-61 Raise equipment request"]):::uc
    UC67(["UC-67 Raise complaint"]):::uc
  end
  CO --- UC21
  CO --- UC26
  CO --- UC25
  CO --- UC48
  CO --- UC57
  CO --- UC64
  CO --- UC22
  CO --- UC42
  CO --- UC44
  CO --- UC45
  CO --- UC46
  CO --- UC53
  CO --- UC61
  CO --- UC67
  UC25 -. "include" .-> UC07
  classDef actor fill:#e8e8e8,stroke:#555,color:#111
  classDef uc fill:#f3f0ff,stroke:#7048e8,color:#111
```

### 1.6 System / Scheduler and WhatsApp provider

```mermaid
flowchart LR
  SYS["System / Scheduler"]:::actor
  WA["WhatsApp provider"]:::actor
  subgraph sys["Little Spartans Platform"]
    UC08(["UC-08 Send demo follow-up (4-5h)"]):::uc
    UC09(["UC-09 Age leads, mark lost"]):::uc
    UC13(["UC-13 Onboard family"]):::uc
    UC74(["UC-74 Daily enrolment and session jobs"]):::uc
    UC10(["UC-10 Capture WhatsApp inbound"]):::uc
    UCN(["Send template notification"]):::uc
  end
  SYS --- UC08
  SYS --- UC09
  SYS --- UC13
  SYS --- UC74
  WA --- UC10
  UC08 -. "include" .-> UCN
  UC13 -. "include" .-> UCN
  UC74 -. "include" .-> UCN
  UCN --- WA
  classDef actor fill:#e8e8e8,stroke:#555,color:#111
  classDef uc fill:#f8f9fa,stroke:#495057,color:#111
```

---

## 2. Use case catalogue

Abbreviations: **A** Admin, **SC** Super Coach, **C** Coach, **P** Parent, **V** Visitor, **SYS** System, **WA** WhatsApp provider.

### 2.1 Leads & Demos

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-01 | V | Submit website enquiry | None | 1) Visitor fills in parent name, phone, child age, program (or "general"), consent notice. 2) Captcha passes. 3) `POST /public/enquiries` creates a `Lead` (`NEW`, source `WEBSITE`, `priority_flag`). 4) Admin list shows it highlighted. | 2a) Captcha or rate limit fails → error. 3a) Open lead with the same phone exists → merged, activity logged. | LEAD-05, LEAD-06, BR-04 |
| UC-02 | V, P | Book demo online | Sessions with free capacity exist | 1) Choose centre and program. Child age filters the slots (`GET /public/demo-slots`). 2) Pick a slot and submit contact details. 3) Lead created or merged → `DEMO_REQUESTED`. `DemoBooking` `BOOKED`. Roster row `kind=DEMO`. 4) WhatsApp `DEMO_CONFIRMED` (date, venue, time, do's and don'ts). | 1a) No slots → offer an enquiry instead (UC-01). 2a) Rebook token from the WhatsApp link → old booking `RESCHEDULED`. | DEMO-01, DEMO-04, DEMO-05, DEMO-08, BR-05, BR-07 |
| UC-03 | A | Add lead manually | Logged in as Admin | 1) Quick-add form (source PHONE, INSTAGRAM, WALK_IN or REFERRAL). 2) Dedupe by phone. 3) Lead `NEW` saved. | 2a) Duplicate → open the existing lead. | LEAD-07, LEAD-08 |
| UC-04 | A | Work lead funnel | Lead exists | 1) Filter by stage, source, active/inactive, centre, program, age. 2) Open a lead, call, log the activity (resets the 30-day timer). 3) Stage → `CONTACTED`, or close with a reason (`CLOSED`). | 3a) Book a demo (extends to UC-05). 3b) Mark as Enrolled (extends to UC-11). 3c) Reopen a `LOST` or `CLOSED` lead. | LEAD-02, LEAD-03, BR-01..03 |
| UC-05 | A | Book / rebook demo for a parent | Lead exists | 1) Pick a session from available demo slots. 2) `POST /demos` (or `/demos/:id/rebook`). 3) Lead → `DEMO_REQUESTED`. Roster row created. WhatsApp confirmation. | 1a) Send a self-booking link instead (`/demos/:id/send-booking-link`). 2a) Session full → error. | DEMO-02, DEMO-08, BR-05 |
| UC-06 | A, SC | View demo list | Logged in | 1) List demos and filter or sort by centre, date, program, status. | — | DEMO-03 |
| UC-07 | C | Mark demo attendance | Coach assigned to the session. Session day. | 1) Demo rows appear at the top of the roster, highlighted. 2) Coach marks PRESENT or ABSENT (in the same submit as UC-25). 3) Booking → `ATTENDED` or `NO_SHOW`. Lead stage updated. `demo.followup` scheduled 4–5 h later. | 2a) Admin later corrects it (UC-27) → follow-up re-scheduled with the new outcome. | DEMO-05, DEMO-06, BR-06, BR-07 |
| UC-08 | SYS | Send demo follow-up | Demo marked, delay elapsed | 1) Job wakes, reloads the booking, checks `mark_version`. 2) ATTENDED → `DEMO_ATTENDED_FOLLOWUP` + admin conversion task. NO_SHOW → `DEMO_NO_SHOW_REBOOK` with a rebook link. | 1a) Version changed (re-marked) → job exits. 1b) Inside quiet hours → deferred to 09:00 IST. | DEMO-07, DEMO-09, BR-06 |
| UC-09 | SYS | Age leads, mark lost | Nightly cron | 1) Recompute `is_active` (under 14 days old). 2) Open leads with no response for 30 days → `LOST` with a system activity. | — | LEAD-02, LEAD-04, BR-01, BR-02 |
| UC-10 | WA | Capture WhatsApp inbound | Webhook signature valid | 1) Inbound message received. 2) Match a parent or lead by phone. 3) Unknown → new `Lead(source=WHATSAPP)`. Known lead → `WHATSAPP_IN` activity (counts as response). | 1a) Delivery receipt → update the `notifications` status. | LEAD-09, BR-04 |

### 2.2 Enrolment & Customers

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-11 | A | **Mark as Enrolled** | Lead open (normally `DEMO_ATTENDED`). Fee collected offline. | 1) Admin clicks "Mark as Enrolled" on the lead. 2) Form is pre-filled: parent (name, phone, email), child (name, DOB, special needs), program, batch, start date, sessions total, optional `payment_note`. 3) Confirm dialog. 4) `POST /leads/:id/enrol` in one transaction: parent upserted, child, guardianship, `Enrolment(source=MANUAL)`, roster rows, lead `CONVERTED`. 5) Includes UC-13. | 2a) Parent already exists (phone/email) → child added to the existing account. 2b) Child outside the program's age band → warning, flag shown. 4a) Batch full → error, choose another batch. | CUST-01 (v1.1), BR-09, BR-11, scope v1.1 §2 |
| UC-12 | A | Renew enrolment | Enrolment `ACTIVE` or recently `COMPLETED` | 1) "Renew" → new sessions total and start date (default: day after `end_date`). 2) Confirm. 3) New enrolment `term_no+1`, re-enrolled colour, roster rows, `ENROLMENT_RENEWED` WhatsApp. | — | CUST-05, BR-12, scope v1.1 §2 |
| UC-13 | SYS | Onboard family | UC-11 committed | 1) `enrolment.onboard` job: create or invite the parent user (`INVITED`). 2) Send `LOGIN_INVITE` (OTP login / set-password link). 3) Send `WELCOME_TO_CLASS` (batch, venue, time). | 1a) Parent already active → only the welcome is sent. 2a) WhatsApp fails → email + in-app notice. | CUST-01, CUST-02, BR-08, BR-09 |
| UC-14 | P | First login: accept T&C | Invited parent | 1) Log in by OTP or the invite link. 2) Blocking modal with T&C, scroll to the end required. 3) Accept → `document_acceptances`. 4) Do's & Don'ts shown. 5) Consent screen (per purpose). | 2a) Parent tries to close → impossible. All APIs except auth and legal return 403 `TERMS_PENDING`. | CUST-06 (no invoice, v1.1), BR-10 |
| UC-15 | A | View customers and flags | — | 1) Filter by program, centre, batch, special needs, out-of-age, re-enrolled, expiring in 14 days. 2) See remaining sessions and end date per child. | — | CUST-03, CUST-04, SESS-01, BR-11..13 |
| UC-16 | P | View child dashboard | Logged in, T&C accepted | 1) Child tabs (multi-child). 2) Program, venue, attended/absent counts, re-enrolment date, comp balance, brief progress, next session outline. | — | CUST-07, PRT-02, BR-36 |
| UC-17 | P | Update profile and consents | Logged in | 1) Edit optional fields (address, child photo). 2) Grant or withdraw consents per purpose. | 2a) Photo consent withdrawn → the child's tagged media is hidden from other parents. | BR-36, DPDP |

### 2.3 Classes & Scheduling

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-18 | A | Manage centres, programs, batches | — | 1) CRUD centre (venue details). 2) CRUD program (age band, duration, content). 3) CRUD batch (days, times, capacity). 4) `sessions.generate` materialises sessions. | 1a) Delete a centre with active batches → blocked. | CLS-01..03 |
| UC-19 | A | Declare class event | Sessions exist | 1) Cancel or reschedule a session, or declare a holiday (public or rain) for a centre or globally. 2) Confirm. 3) Sessions updated, roster rows `CANCELLED`, optional comp credit granted. 4) Affected parents notified (WhatsApp + in-app). | — | MSG-02, AB2C-13b |
| UC-20 | SC | Assign coaches to sessions | Sessions exist | 1) Choose a batch or session and a date range. 2) Pick a coach from available coaches (approved leave hidden). 3) Pick a role (Coach 1/2/3, Demo, Trainee) and recurrence. 4) Save. | 2a) Ad hoc swap after a leave or absence. 4a) Clash with another assignment → error. Admin attempt → 403. | SESS-05, SESS-06, BR-23, BR-24, BR-27 |
| UC-21 | C | View coaching schedule | Assigned sessions | 1) Weekly or monthly view with venue details, co-coaches and roles (demo/trainee badges), lesson plan link. | — | SESS-07, SESS-08 |
| UC-22 | C | Request leave | — | 1) Dates, full or half day, reason. 2) Submit → `PENDING_SUPER_COACH`. | 2a) Returned for correction → edit and resubmit. 2b) Cancel before start. | COACH-04 |
| UC-23 | SC | Review leave (initial) | Leave pending | 1) View request and leave list. 2) Recommend → `PENDING_ADMIN`, or return, or reject. | — | BR-25 |
| UC-24 | A | Decide leave (final) | Leave `PENDING_ADMIN` | 1) Approve or reject. 2) Coach notified. 3) If approved: excluded from availability, conflict alert to the super coach. | — | BR-24, BR-25 |

### 2.4 Attendance

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-25 | C | Mark student attendance | Assigned to the session. Session day ±1. | 1) Open the roster (demo first, then comp, then regular; break rows greyed out and locked; flags shown). 2) Mark PRESENT or ABSENT. 3) Submit `PUT /attendance/batch`. 4) Regular ABSENT → comp credit +1. Comp rows → booking ATTENDED or MISSED. Includes UC-07 for demo rows. | 2a) Locked (break) rows cannot be changed. 3a) Outside the window → 403, ask an admin. | SESS-02, COMP-06, BR-07, BR-15, BR-22 |
| UC-26 | C | Check in / check out | Assigned session | 1) Check in with location and photo. 2) Check out after the session. | 1a) Location far from the centre → flagged for super coach review. | SESS-03 |
| UC-27 | A | Override attendance | Row exists, not locked | 1) Change status. 2) Confirmation dialog with a mandatory reason. 3) `PATCH /attendance/:id`, audited `OVERRIDE`. 4) Side effects: credit created or voided, demo follow-up re-scheduled. | 2a) Cancel → no change. | SESS-04, BR-14, PLAT-03 |
| UC-28 | P | View attendance and remaining sessions | — | 1) Calendar with present, absent, break, comp, holidays. 2) Remaining sessions and next re-enrolment date. | — | SESS-11 |
| UC-29 | SC | View session master list | — | 1) Date range → sessions with attendance % and coaches present. 2) Coach attendance list for the period. | — | SESS-10 |

### 2.5 Compensation & Breaks

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-30 | P | Book compensation class | Comp balance > 0, enrolment active | 1) Open the Comp tab (counter shown). 2) Eligible sessions listed: any centre, same age group, at least 24 h ahead, before the end date, with capacity. 3) Pick one or more (up to the balance) and submit. 4) Bookings `REQUESTED`, credits `HELD`, acknowledgement sent. | 1a) Balance 0 or past the end date → button locked. 3a) Session becomes ineligible → error. 4a) Parent cancels while `REQUESTED` → credit released. | COMP-01, COMP-02, COMP-05, BR-16..19 |
| UC-31 | A | Decide comp request | Booking `REQUESTED` | 1) Review the queue. 2) Confirm → credit `USED`, child added to the target roster flagged "Compensation", `COMP_CONFIRMED` WhatsApp. | 2a) Reject with reason → credit `AVAILABLE`, `COMP_REJECTED`. 2b) Not decided by T-24h → auto-rejected. | COMP-03, COMP-06, BR-20 |
| UC-32 | A | Assign comp manually | Child has an available credit | 1) After talking to the parent, pick an eligible session. 2) Confirm dialog. 3) Booking created directly `CONFIRMED`, WhatsApp sent. | — | COMP-04, BR-20 |
| UC-33 | P | Request break | Enrolment active | 1) Open the Break tab and view the pricing table (info only). 2) Select a date range. `POST /break-requests/preview` shows the sessions affected and the new end date. 3) Submit → `REQUESTED`. | 2a) Fewer than 3 consecutive sessions → rejected with an explanation (normal absence and comp apply). 3a) Withdraw while `REQUESTED`. | COMP-08, BR-21 |
| UC-34 | A | Approve / create break | Request `REQUESTED`, or admin creates one | 1) Collect the fee offline and enter `fee_note`. 2) Approve (confirm dialog). 3) Rows → `ON_BREAK`, locked. `end_date` extended. `BREAK_APPROVED` sent. | 2a) Reject with reason. 2b) Admin creates the break directly for the parent. 3a) Revoke before the start → rows unfrozen, end date restored. | COMP-09, COMP-10, BR-22, scope v1.1 §2 |

### 2.6 Messaging

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-35 | A | Send announcement | Approved template exists | 1) Compose a message, choose the audience (specific parents, batch, centre, all), preview the count. 2) Send now or schedule. 3) Fan-out → WhatsApp + in-app. | 3a) Recipient opted out → in-app only (`SKIPPED_NO_CONSENT` for WhatsApp). | MSG-03 |
| UC-36 | A | Manage templates and FAQ | — | 1) Register the BSP template name, variables and category. Activate. 2) Maintain the FAQ. | — | MSG-05, PRT-04 |
| UC-37 | P (any user) | View notifications and updates | Logged in | 1) Notifications panel and Updates tab list events (coaches, sessions, holidays). 2) Mark as read. | — | MSG-01, MSG-04 |

### 2.7 Coaching

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-38 | A | Onboard / maintain coach master | — | 1) Create a coach (profile, contact). 2) Upload documents (resume, contract, masked Aadhaar, PAN, bank proof → `kyc-vault`). 3) Enter KYC and pay rates. 4) Invite sent. | 3a) Edit with confirm and audit. 3b) Reveal KYC → step-up TOTP, audited. | COACH-01, BR-37 |
| UC-39 | SC | View coach master list | — | 1) Master list, expand a record. Bank, PAN, Aadhaar and pay are not present in the response. | — | COACH-02, BR-26 |
| UC-40 | SC | Rate coach | Rating scale configured | 1) Enter period scores (from the offline review). 2) Publish → visible to the coach. | — | COACH-03 |
| UC-41 | SC | Set up training | — | 1) Create a training (mode, compulsory, credits, deadline, venue, price info, prerequisites, faculty, materials). 2) Assign to all, a group or individuals. 3) Verify completion → credits → level recalculated. | 3a) Level up → congratulatory in-app message. | TRN-01, TRN-02, TRN-04, BR-35 |
| UC-42 | C | RSVP training, view level | Assigned | 1) Training calendar. 2) Mark optional trainings interested or not. 3) View level, credits and progress bar. | — | TRN-03, TRN-04 |
| UC-43 | SC | Upload lesson plan, set focus sport | — | 1) Upload a weekly plan per program/centre. 2) Set the quarterly focus sport. 3) View coach ratings. | — | CURR-01..03, BR-32 |
| UC-44 | C | View / rate lesson plan | Plan exists for own classes | 1) Open the plan from a session. 2) Rate 1–5 with a comment. | — | CURR-01, CURR-03 |
| UC-45 | C | Read and acknowledge dossier | Dossier documents published | 1) Open a document (last accessed stamped). 2) Tick acknowledge. | 1a) Unacknowledged mandatory documents → reminder pop-up at each login. | COACH-05, BR-34 |
| UC-46 | C | View own profile and earnings | — | 1) Own documents and details (KYC masked). 2) Level, hourly rate, earnings to date. 3) Consolidated sessions and student counts across centres. | — | COACH-06, COACH-07, SESS-09 |

### 2.8 Child Progress

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-47 | SC | Plan session focus | Session 1–2 weeks ahead | 1) Set the focus area, outline and milestone focus, and link the lesson plan. 2) Publish → parent sees the next session's outline. | — | CURR-05, BR-33 |
| UC-48 | C | Record milestones and observations | Assigned. Session held. | 1) Grid of children × focus milestones: observed or not. 2) Habit/behaviour trait scores. 3) Save draft, then submit → `SUBMITTED`. | 3a) Returned by the super coach → correct and resubmit. | PROG-01 |
| UC-49 | SC | Confirm evaluations | Items `SUBMITTED` | 1) Review the queue per session. 2) Confirm → `CONFIRMED`, badge progress recalculated, parent can see it. | 2a) Return with a comment. | PROG-02, BR-29, BR-31 |
| UC-50 | P | View progress and badges | Confirmed data | 1) Badge progress bar (locked badges faded, details on hover). 2) Milestone tracker. 3) Radar chart. 4) Monthly reviews. | — | PROG-03, PROG-04, CURR-06, BR-29, BR-31 |
| UC-51 | P | Request MOBAK test | Child enrolled | 1) Request the test (fee info shown, paid offline). 2) `REQUESTED`. | 2a) Cancel while `REQUESTED`. | PROG-06, scope v1.1 §2 |
| UC-52 | A | Confirm MOBAK request | `REQUESTED`, fee collected offline | 1) Enter `fee_note`, assign the coach and session. 2) Confirm → `SCHEDULED`, super coach and coach notified, `MOBAK_CONFIRMED` sent. | 1a) Reject with reason. | PROG-06 |
| UC-53 | C | Conduct MOBAK, enter results | Assigned test | 1) Run the test, enter item scores → `CONDUCTED`. | — | PROG-06 |
| UC-54 | SC | Verify MOBAK results | `CONDUCTED` | 1) Review scores. 2) Verify → PDF generated → `PUBLISHED` → parent notified. | 2a) Return for re-test. | PROG-06, PROG-07, BR-29 |
| UC-55 | P | Download MOBAK report / certificate | `PUBLISHED` report or issued certificate | 1) Download the PDF through a short-lived signed URL. | — | PROG-05, PROG-06 |
| UC-56 | SC | Post monthly review | — | 1) Write a review per batch or child for the month. 2) Publish → visible to parents. | — | CURR-06 |

### 2.9 Media

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-57 | C | Upload session media | Assigned session | 1) Select photos or videos → presigned upload. 2) Tag children. 3) Complete → processing → `PENDING_REVIEW`. | 3a) Invalid type or too large → `REJECTED`. | CURR-07 |
| UC-58 | SC | Review session media | Items pending | 1) Preview the watermarked version. 2) Approve or reject with a reason. | 2a) Withdraw approved media later. | CURR-07, BR-28 |
| UC-59 | P | View session media | Approved, own child attended, consent satisfied | 1) Open the session gallery. 2) Media streamed through a 5-minute signed URL, no download control. | 1a) A tagged child lacks display consent → item hidden. | BR-28 |

### 2.10 Equipment

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-60 | A | Manage equipment master | — | 1) CRUD items. 2) Set quantities per centre. | — | EQP-01 |
| UC-61 | C | Raise equipment request | Assigned to the centre | 1) View the centre's equipment (read-only). 2) Raise a request (type, quantity, photos). 3) Optionally upload stored-equipment photos (audit). | 2a) Cancel while pending. | EQP-02, EQP-04 |
| UC-62 | SC | Review equipment request | Pending | 1) Approve (adjust quantity) or reject. | — | EQP-03 |
| UC-63 | A | Fulfil equipment request | Approved | 1) Mark fulfilled → centre stock updated (audited). | — | EQP-03 (assumed admin) |

### 2.11 Feedback, Tickets & Complaints

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-64 | C | Submit session report | Session held | 1) How it went, activities, problems, rating. | — | FDBK-01 |
| UC-65 | P | Give feedback | Logged in | 1) Choose the target (venue, program, admin, coach), rating and comment. 2) Saved `PENDING`. Admin can see it. | — | FDBK-02 |
| UC-66 | SC | Moderate feedback | Coach-targeted feedback pending | 1) Mark OK (`APPROVED_VISIBLE`) → the coach can see it, or hide it. | — | BR-30 |
| UC-67 | C | Raise complaint | — | 1) Choose a department (admin, super coach, other coaches, management, venue, parent, equipment, other). 2) Submit → ticket `OPEN`, routed. 3) Acknowledgement shown when the handler acknowledges. | 2a) Complaint about management or admin → confidential, visible only to designated admins. | FDBK-03 |
| UC-68 | P | Raise ticket | Logged in | 1) Subject, description, optional child and attachment. 2) Ticket `OPEN`. Track status and thread. | 2a) Reopen after resolution. | FDBK-04 |
| UC-69 | A, SC | Handle ticket / complaint | Ticket routed to the handler | 1) Acknowledge. 2) Comment or work it (`IN_PROGRESS`). 3) Resolve with a note → raiser notified. 4) Close. | 3a) Raiser reopens. | FDBK-03, FDBK-04 |

### 2.12 Identity, Audit, BI, System

| UC-ID | Actor | Name | Preconditions | Main flow | Alternative flows | Rules / reqs |
|---|---|---|---|---|---|---|
| UC-70 | All | Log in | Account active or invited | 1) Parent: mobile → OTP (or email + password). Staff: email + password (+ TOTP for A/SC). 2) Session cookie issued. 3) Pending legal documents → UC-14. | 1a) 5 failures → 15-minute lockout. 1b) Forgot password → reset link. | PLAT-01, BR-08 (secure variant, BA §5.3) |
| UC-71 | A | Manage users and roles | — | 1) Invite staff, assign roles, suspend users, resend invites. | — | PLAT-01 |
| UC-72 | A | View audit log | — | 1) Filter by actor, entity, action, date. 2) Per-record history tab. | — | PLAT-02, BR-14 |
| UC-73 | A | View BI dashboards | — | 1) Lead metrics by source, centre, program and age. 2) Live customers, expiring in 2 weeks, re-enrolments. 3) Comp and break stats. | — | BI-01, BI-02, BR-13 |
| UC-74 | SYS | Daily enrolment and session jobs | Cron | 1) Generate sessions 8 weeks ahead minus holidays. 2) Move enrolment states (start, break, complete). 3) Expire comp credits past the end date. 4) T-14 expiry reminder. | — | SESS-01, BR-13, BR-17 |

**Total: 74 use cases.**
