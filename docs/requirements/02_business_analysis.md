> ⚠️ **Scope change v1.1 (28 Nov 2026):** the **B2B (schools)** module and **online payments / invoicing** are **out of scope** for this project and deferred to the future. Wherever this document mentions B2B, schools, Razorpay, invoices, financials or discounts, see `04_scope_change_v1.1.md`, which takes precedence.

# Little Spartans – New Website & Consoles: Business Analysis Report

**Source:** "LS New Website – Data" requirements PDF (19 pp.) · **Prepared by:** BA, IT services team · **Date:** 28 Nov 2026
**Scope covered:** Admin Console B2C (19 items), Admin Console B2B (5), Super Coach Console (11), Coach Console (10), Parent Console (17) = **62 source items**.

Legend for source references: `AB2C-n` = Admin B2C item n, `AB2B-n`, `SC-n` = Super Coach, `CO-n` = Coach, `PA-n` = Parent.

---

## 1. User Roles & Permission Matrix

### 1.1 Roles

| Role | Description | Notes / assumptions |
|---|---|---|
| **Admin** (B2C + B2B ops) | Back-office: leads, demos, customers, payments, masters (centers, programs, coaches, equipment), messaging, approvals | Possibly several admin users; the PDF does not separate Admin from Finance or Owner. Suggest a **Super Admin / Owner** sub-role for financials and coach PII. |
| **Super Coach** (also "Head Coach") | Coaching lead across B2C and B2B: coach scheduling, training, lesson plans, content approval, quality control | The only role that can assign coaches. "Head coach" (SC-2) and "admin coach" (PA-15) are assumed to mean this role. To confirm. |
| **Coach** | Delivers sessions; marks attendance, milestones and feedback; raises equipment requests and complaints | Coach types: Coach 1/2/3, Demo coach, Trainee (SC-3, CO-2) |
| **Parent** | B2C customer; can have several children | Gets login automatically once paid (AB2C-3) |
| **School contact** (B2B) | School-side user | **Implied, never defined.** The school enters student lists (AB2B-5), updates cancellations (AB2B-4d) and views sports-day plans and drill videos (SC-11). Needs its own login or portal. |
| **Website visitor / lead** | Anonymous; can enquire and book a demo | No login |

### 1.2 Permission Matrix
`V` = view, `C` = create, `E` = edit, `D` = delete, `A` = approve/confirm, `—` = no access, `own` = own records only.

| Resource / action | Admin | Super Coach | Coach | Parent | School contact |
|---|---|---|---|---|---|
| Leads & enquiries (web / WhatsApp / Insta / phone) | V C E | — | — | C (via web form) | — |
| Demo bookings | V C E | V | V (in attendance list) | C (book / rebook) | — |
| Demo attendance (present/absent) | V E (with confirm dialog) | V | C E | — | — |
| Customer / child profiles | V C E | V (assigned centers) | V (own classes, limited fields) | V E own | — |
| Special-needs / out-of-age flags | V C E | V | V (own classes) | — | — |
| Centers, sessions, programs (Class master) | V C E D | V | V (own) | V (own program) | — |
| **Coach assignment to center / program / school** | **— (locked, AB2C-19d)** | **C E D** | V own | V (coach profile) | V (school schedule) |
| Coach master data (incl. Aadhaar, PAN, bank, pay) | V C E (audited) | V **excl.** account, PAN, Aadhaar | V own (read-only) | — | — |
| Coach rating | V | C E | V own | — | — |
| Coach leave | **A (final)** | **A (initial)**, V leave list | C own (assumed; gap) | — | — |
| Student attendance | V **E** (override, logged) | V | C E (session day) | V own child | V (assumed, B2B) |
| Coach attendance | V | V | C own | — | — |
| Compensation (comp) classes | V C (assign) **A** | V | V (flag on sheet) | C (book), V balance | — |
| Break fee / break | V C (assign) **A** | — | V (row greyed out) | C (request + pay) | — |
| Payments, invoices, revenue | V C (B2B invoice upload) | — | — | V / download own invoice | V own invoice (assumed) |
| Discounts | TBD | — | — | TBD | — |
| Events / class cancellations / holidays | C E | V | V | V (notifications) | V; **C** (B2B cancellations, AB2B-4d) |
| Ad-hoc broadcast messages | C (to specific or all) | — | — | V | V (B2B) |
| Equipment master | C E D | V; **A** requests; E quantities | V own center; C requests; C photos | — | — |
| Coach training (content, credits, calendar) | V | C E D | V; RSVP for optional | — | — |
| Coach levels / badges / jerseys | V | C (credit rules) | V own; order jerseys | — | — |
| Lesson plans and focus sport | V | C E (weekly plan, quarterly focus sport) | V own classes; rate | — | — |
| Session focus / outline (upcoming) | V | C (1–2 weeks ahead) | V | V (next session only) | — |
| Session photos / videos | V | **A** (approve and publish) | C (upload) | V only, no download | — |
| Milestones / behaviours / badges | V | **A** (confirm) | C (mark observed) | V once confirmed | — |
| MOBAK test | V; **A** (confirm paid order, assumed) | A (results) | C (conduct, enter results) | C (order and pay); V and download PDF | — |
| Monthly review (B2C) / end-of-month report (B2B) | V | C | — | V | V |
| School curriculum / sports day plans / drill videos | V | C E | V (assumed) | — | V |
| B2B client, contract, school calendar | V C E | V | — | — | V own (assumed) |
| B2B student lists | V | V | V (assigned schools) | — | **C E** |
| Coach session feedback | V | V | C | — | — |
| Parent feedback about a coach | V | **A** (moderate before coach sees) | V (after approval) | C | — |
| Complaints (coach) | V (by dept) | V (by dept) | C, V acknowledgement | — | — |
| Tickets (parent) | V E (resolve) | — | — | C, V own | — |
| Coach dossier (policy docs) | C E | V | V; acknowledge (checkbox) | — | — |
| Audit log | V | — | — | — | — |
| T&Cs / Do's & Don'ts acceptance | C E content; V acceptance log | — | — | A (forced accept on first login) | — |

---

## 2. Module List & Requirements Catalogue

Priority uses MoSCoW for MVP: **M** = Must, **S** = Should, **C** = Could, **W** = Won't for MVP. Complexity: **S** = small, **M** = medium, **L** = large, **XL** = very large.

### 2.1 Modules

| Module | Code | Covers |
|---|---|---|
| Lead & CRM | LEAD | AB2C-1, 2, 7, 8, 9 |
| Demo management | DEMO | AB2C-10 |
| Customer & onboarding | CUST | AB2C-3, 11, 12; PA-3 |
| Class / center / program master | CLS | AB2C-19 |
| Session, attendance & scheduling | SESS | AB2C-5; SC-3, 5; CO-1, 2, 5 |
| Compensation & break | COMP | AB2C-14, 16; PA-10, 11 |
| Payments, invoicing & finance | FIN | AB2C-6, 15; AB2B-3; PA-8 (payment parts) |
| Notifications & messaging | MSG | AB2C-13; AB2B-4c; PA-14 |
| Business intelligence | BI | AB2C-4; SC-5 |
| Coach management (HR) | COACH | AB2C-17; SC-1, 2, 4; CO-3, 4, 5 |
| Coach training & levels | TRN | SC-6; CO-9 |
| Curriculum & content | CURR | SC-7, 8, 9, 11; PA-4, 5 |
| Child progression | PROG | CO-8; PA-6, 15 |
| Equipment | EQP | AB2C-18; CO-10 |
| Feedback, complaints & tickets | FDBK | CO-6, 7; PA-12, 13 |
| B2B school management | B2B | AB2B-1 to 5; SC-9, 10, 11 |
| Parent portal UX | PRT | PA-1, 2, 7, 9, 16 |
| Commerce & value-added services | VAS | PA-8, 17; CO-9 (jerseys) |
| Platform (auth, audit, roles) | PLAT | AB2C-3b, 5d–e, 12 |

### 2.2 Requirements Catalogue

| ID | Requirement (summary) | Source | Pri | Cx |
|---|---|---|---|---|
| **LEAD-01** | Single lead database that brings together Website, WhatsApp, Instagram and phone leads | AB2C-1 | M | L |
| LEAD-02 | Auto-flag leads: Active (<2 weeks old) or Inactive (≥2 weeks) | AB2C-2a | M | S |
| LEAD-03 | Funnel stages: Enquiry → Demo Requested → Demo Attended → Converted / Lost / Closed | AB2C-2b, 7e | M | M |
| LEAD-04 | Auto-mark Lost after 1 month without a response (before, during or after the demo) | AB2C-2c | M | M |
| LEAD-05 | Website enquiry form (name, phone, child age, program or general) auto-creates a lead | AB2C-7a–c | M | S |
| LEAD-06 | Priority highlight for new web enquiries that need a call-back | AB2C-7d | M | S |
| LEAD-07 | Manual lead entry (phone / walk-in) | AB2C-8 | M | S |
| LEAD-08 | Instagram enquiries: manual entry (MVP); automatic import is an open question | AB2C-9 | M (manual) / C (auto) | S / L |
| LEAD-09 | WhatsApp lead capture (inbound messages create or update a lead) | AB2C-1 | S | L |
| **DEMO-01** | Parent self-books a demo on the website (center, program, slot) | AB2C-10a | M | M |
| DEMO-02 | Admin books a demo for a parent, or sends the booking link | AB2C-10b | M | S |
| DEMO-03 | Demo list view, sortable and filterable by center, date and program | AB2C-10c | M | S |
| DEMO-04 | Automated WhatsApp confirmation on booking (date, location, time, do's and don'ts) | AB2C-10d | M | M |
| DEMO-05 | Demo children appear on the coach attendance sheet, tagged "Demo", at the top in a distinct colour | AB2C-10e; CO-2 | M | S |
| DEMO-06 | Coach marks demo present or absent | AB2C-10f | M | S |
| DEMO-07 | Follow-up message 4–5 h after marking (Attended: thanks and next steps; Absent: regret and offer rebook) | AB2C-10g | M | M |
| DEMO-08 | Rebooking via WhatsApp automation, website or admin | AB2C-10h | S (web/admin M; WhatsApp bot S) | M–L |
| DEMO-09 | Conversion task for admin after an attended demo (manual call or WhatsApp automation, to be decided) | AB2C-10i | M | S |
| **CUST-01** | On payment, auto-onboard: assign to batch attendance sheet, create login, send welcome message | AB2C-11 | M | M |
| CUST-02 | Automatic web login for paid customers (see security note §5.3) | AB2C-3a–b | M | S |
| CUST-03 | Customer list filterable by program and location | AB2C-3c | M | S |
| CUST-04 | Flags: special needs; outside the program's age band (colour or keyword) | AB2C-3d–e | M | S |
| CUST-05 | Re-enrolment marker (colour or keyword per re-enrolment count) | AB2C-4b-vi | S | S |
| CUST-06 | First login: forced, scroll-to-accept T&Cs modal; Do's and Don'ts document; invoice download | AB2C-12 | M | S |
| CUST-07 | Multi-child parent account with tabs to switch between children | PA-3 | M | M |
| **CLS-01** | Add, edit and delete centers (location, space details, indoor/outdoor, venue manager contact) | AB2C-19a–b; CO-1 | M | M |
| CLS-02 | Sessions / batches (day, timing, batch size, program) | AB2C-19a–b | M | M |
| CLS-03 | Program master (name, age group, duration, etc.) assignable to centers | AB2C-19c | M | S |
| CLS-04 | Lock: admin cannot assign coaches; only the super coach can | AB2C-19d | M | S |
| **SESS-01** | Admin view of remaining sessions and end date for every child | AB2C-5a | M | S |
| SESS-02 | Coach attendance sheet (regular, demo, comp, break-greyed rows) | CO-2 | M | M |
| SESS-03 | Coach self-attendance for each class | CO-2 | M | S (M with geo-check) |
| SESS-04 | Admin attendance override with confirmation dialog | AB2C-5c–d | M | S |
| SESS-05 | Super coach scheduling: assign coaches to centers, classes and schools; roles Coach 1/2/3, Demo, Training; daily, weekly or monthly recurrence; ad-hoc add, remove or reschedule | SC-3 | M | XL |
| SESS-06 | Coaches on leave hidden or unselectable in scheduling | SC-4 note | M | M |
| SESS-07 | Coach schedule view (weekly/monthly) with venue details | CO-1 | M | S |
| SESS-08 | Coach sees co-coaches for each class; demo or trainee coach indicated | CO-2 | S | S |
| SESS-09 | Coach consolidated data across centers and schools (sessions, dates, student counts) | CO-5 | S | M |
| SESS-10 | Super coach session master list (attendance %, coaches present) and coach attendance by date range | SC-5 | S | M |
| SESS-11 | Parent attendance calendar, remaining sessions, next re-enrolment date | PA-9 | M | S |
| **COMP-01** | Comp entitlement: each missed class adds 1 credit | PA-10; AB2C-14b,d | M | M |
| COMP-02 | Parent books a comp in any same-age-group session at any center, ≥24 h ahead, within the enrolment period | PA-10; AB2C-14d,i | M | L |
| COMP-03 | Admin confirms the comp request; confirmation via WhatsApp and portal | PA-10; AB2C-14h | M | S |
| COMP-04 | Admin manually assigns a comp | AB2C-14g | M | S |
| COMP-05 | Comp button locked at 0 credits or past the re-enrolment date | AB2C-14f; PA-10 | M | S |
| COMP-06 | Comp child shown on the target class attendance sheet, flagged "Compensation" | AB2C-14d | M | S |
| COMP-07 | Admin comp dashboard (requests, taken, balances) | AB2C-5b, 14a,e | M | S |
| COMP-08 | Break request: parent selects the sessions to miss (>2 consecutive), sees the pricing table, pays the break fee | PA-11 | M | L |
| COMP-09 | Admin confirms the break, or assigns a break manually | AB2C-16c; PA-11 | M | S |
| COMP-10 | Break effects: rows greyed out and locked on the attendance sheet; re-enrolment date extended automatically | AB2C-16b,d; PA-11 | M | M |
| **FIN-01** | Online payment for program fees, break fee and MOBAK (payment gateway to be decided) | AB2C-6, 15; PA-11, 15 | M | L |
| FIN-02 | Auto-generated invoices from a fixed template (design TBD), downloadable by the parent | AB2C-6b, 12c | M | M |
| FIN-03 | Revenue view: program fees, break fees, venue bookings, birthday parties | AB2C-6a | S | M |
| FIN-04 | Venue booking and birthday party bookings (source of revenue; **no capture flow is specified**) | AB2C-6a | C | L |
| FIN-05 | Discounts | AB2C-15 | W (TBD) | M |
| FIN-06 | Recording offline payments (cash, UPI, bank transfer) with txn ref | implied; AB2B-3b | M | S |
| **MSG-01** | Notification engine: in-portal notification panel and WhatsApp for every event | AB2C-13a | M | L |
| MSG-02 | Class events: cancellation, reschedule, public or rain holiday, entered by admin and broadcast to affected parents | AB2C-13b | M | M |
| MSG-03 | Ad-hoc message composer (specific parents, batch, center or all) | AB2C-13c | M | M |
| MSG-04 | Parent "Updates" tab (coaches, sessions, holidays) | PA-14 | S | S |
| MSG-05 | Template library (demo confirm/attended/absent, welcome, comp, break, cancellation, holiday, reschedule) | Notes col. | M | S |
| **BI-01** | Lead metrics by location, age, center, program: enquiries by source, demo requests, attended, conversions | AB2C-4b i–iii | M | M |
| BI-02 | Customer metrics: live customers, enrolments ending within 2 weeks | AB2C-4b iv–v | M | S |
| BI-03 | Advanced analytics (trends, cohort, revenue by center) | AB2C-4a | C | L |
| **COACH-01** | Coach onboarding and master data (resume, signed documents, Aadhaar, PAN, bank, pay, contract) with checks and safeguards | AB2C-17 | M | M |
| COACH-02 | Super coach master list without bank, PAN or Aadhaar fields (field-level security) | SC-1 | M | S |
| COACH-03 | Coach rating (offline scoring entered online; scale TBD); visible to the coach | SC-2 | S | S |
| COACH-04 | Leave workflow: coach requests → super coach initial approval → admin final approval; leave list | SC-4 | M | M |
| COACH-05 | Coach dossier: documents, "last accessed" stamp, per-document acknowledgement checkbox, reminder pop-up | CO-3 | S | S |
| COACH-06 | Coach views own personal documents | CO-4 | S | S |
| COACH-07 | Coach earnings: level, hourly rate, earnings to date (from attendance × rate) | CO-5 | S | M |
| **TRN-01** | Training setup (group or individual; links, photos, videos; deadline; credits; compulsory or optional; online or offline; venue, price, prerequisites; external faculty) | SC-6 | S | L |
| TRN-02 | Training calendar | SC-6; CO-9 | S | S |
| TRN-03 | Coach RSVP for optional training (will take up / not interested) | CO-9 | S | S |
| TRN-04 | Credits → levels (Trainee → L0 → L1…), progress bar, congratulatory message, level colour theme | SC-6; CO-9 | S | M |
| TRN-05 | MCQ tests within the system (red-text question) | SC-6 | C | L |
| TRN-06 | Jersey and badge ordering per level | CO-9 | W | M |
| **CURR-01** | Weekly lesson plan upload; coaches view plans for their classes | SC-7; CO-2 | M | S |
| CURR-02 | Focus sport per center/program, changeable each quarter | SC-7 | S | S |
| CURR-03 | Coach rates lesson plans; super coach views ratings | SC-7 | C | S |
| CURR-04 | Lesson plan builder linked to equipment stock (future) | SC-7 (red) | W | XL |
| CURR-05 | Session focus area and outline uploaded 1–2 weeks ahead; parent sees the next upcoming session | PA-4 | S | M |
| CURR-06 | Monthly review posted by the super coach for parents | PA-4 | S | S |
| CURR-07 | Session photo/video: coach upload → super coach approval → published to session; parent view-only | SC-8 | S | L |
| CURR-08 | Program details content pages (overview, philosophy, structure, technical notes) | PA-5 | M | S |
| **PROG-01** | Milestone focus per session; coach marks observed / not observed, plus behaviours | CO-8 | M | M |
| PROG-02 | Super coach confirmation of milestones before the parent sees them | PA-6 | M | S |
| PROG-03 | Badge progress bar (locked badges faded; unlocked badges have details on hover) | PA-6; PA-2 | M | L |
| PROG-04 | Habits/observations radar (spider) chart | PA-6 | S | M |
| PROG-05 | Quarterly certificate PDF download (design exists) | PA-8 | S | S |
| PROG-06 | MOBAK test: order and pay → confirm → assign → conduct → super coach confirms → parent views and downloads PDF | PA-15 | S | L |
| PROG-07 | MOBAK as curriculum for older kids ("teamers"): regular data and progress metrics | PA-15 | C | M |
| **EQP-01** | Equipment master (items, quantity per center) | AB2C-18 | S | S |
| EQP-02 | Coach view of center equipment; request additional, damaged or replacement items with quantity | CO-10 | S | M |
| EQP-03 | Super coach approves requests and edits quantities | AB2C-18; CO-10 | S | S |
| EQP-04 | Equipment photo upload for verification | CO-10 | C | S |
| **FDBK-01** | Coach session feedback form (content TBD) | CO-6 | S | S |
| FDBK-02 | Parent feedback form (venue, program, admin, coach); coach-related feedback moderated by the super coach before the coach sees it | PA-12; CO-6 | S | M |
| FDBK-03 | Coach complaint box with department routing and acknowledgement | CO-7 | S | M |
| FDBK-04 | Parent ticketing (raise, track, resolve; admin tab) | PA-13 | M | M |
| **B2B-01** | School client record (contacts, contract, pricing, T&C, sports day date, holiday calendar, schedule and duration, assigned coaches) | AB2B-1 | S | M |
| B2B-02 | Program details (academic year plan, monthly/weekly takeaways, focus sport) | AB2B-2 | S | S |
| B2B-03 | Invoice generation/upload and payment reference | AB2B-3 | S | S |
| B2B-04 | School class management (cancellations, reschedules, holidays, auto-messages to the school contact, school-side cancellations) | AB2B-4 | S | M |
| B2B-05 | School student lists entered by the school, viewable by admin | AB2B-5 | C | M |
| B2B-06 | School curriculum: yearly/quarterly plans and end-of-month report per client | SC-9 | S | S |
| B2B-07 | School coaching schedule assignment and notification to the school | SC-10 | S | M |
| B2B-08 | Sports day plans, themes, event flows and drill videos viewable by the school | SC-11 | C | M |
| B2B-09 | School contact portal/login (implied by B2B-05, B2B-04d, B2B-08) | gap | S | M |
| **PRT-01** | Friendly, colourful, uncluttered UI; mobile-first | PA-1 | M | M |
| PRT-02 | Parent dashboard (optional profile fields and child photo, program/venue, attended/absent, re-enrolment date, comp balance, brief feedback, quarterly progress and badges) | PA-2 | M | M |
| PRT-03 | Coach profiles for the child's coaches | PA-7 | S | S |
| PRT-04 | FAQ section (content TBD) | PA-16 | S | S |
| **VAS-01** | Badge sticker or medal orders (paid) – "coming soon" | PA-8 | W | M |
| VAS-02 | Recommended books, discount coupons, recommended practitioners, merchandise store – "coming soon" | PA-17 | W | L–XL |
| **PLAT-01** | Role-based access control, field-level security for coach PII | all | M | M |
| PLAT-02 | Audit log (version changes, access, data changes) | AB2C-5e | M | M |
| PLAT-03 | Confirmation dialogs on critical edits | AB2C-5d | M | S |
| PLAT-04 | Scheduled jobs (lead ageing, lost marking, demo follow-ups, enrolment expiry alerts) | derived | M | M |
| PLAT-05 | Public marketing website / CMS (implied by the document title "New Website") | gap | M | L |

---

## 3. Key Business Workflows

### 3.1 Lead → Demo → Conversion → Onboarding
1. A lead arrives from the website form, a WhatsApp message, an Instagram DM (admin enters it manually), or a phone call (admin enters it manually). The record holds name, phone, child age, program interest and **source**.
2. The system creates the lead with status **Enquiry** and flag **Active**. Web enquiries are highlighted as "Call on priority".
3. Admin calls the parent. The outcome is either **Closed** (not interested) or **Demo Requested**.
4. The demo is booked: the parent self-books on the website, or admin books it for them (or sends the link). The status changes to **Demo Requested**, with center, program, date and slot.
5. A WhatsApp demo confirmation goes out immediately (date, location, time, do's and don'ts).
6. The demo child appears on the coach attendance sheet for that session, tagged **Demo** and pinned to the top in colour.
7. The coach marks Present or Absent.
8. 4–5 h after marking:
   - Present → "Thanks, how was it, next steps" message; status **Demo Attended**; a conversion task goes to admin.
   - Absent → "Sorry we missed you, rebook?" message; the parent rebooks (WhatsApp, web or admin), which returns to step 4.
9. Admin follows up to convert (manually or by WhatsApp automation, to be decided).
10. The parent pays (gateway or offline, recorded). Status **Converted**.
11. **Auto-onboarding:** the child is added to the batch attendance sheet, the parent account is created (or the child is added to an existing parent account), login details are sent, a welcome WhatsApp is sent, and the invoice is generated.
12. On first login the parent must scroll through and accept the T&Cs (blocking modal), view the Do's and Don'ts, and can download the invoice.
13. Background rules: the lead becomes **Inactive** at 14 days old. If there is no response for 30 days at any pre-conversion stage, the lead becomes **Lost**.

### 3.2 Compensation (Comp) Class Booking
1. The child misses a class (marked absent) and the comp balance goes up by 1.
2. The parent opens the Compensation tab. If the balance is 0, or the current date is past the re-enrolment/enrolment end date, the button is **locked**.
3. The system lists sessions at **any center** for programs that match the **child's age group**, starting ≥24 h from now and ending on or before the enrolment end date, with capacity available (assumed).
4. The parent picks one or more sessions, up to the balance, and submits.
5. The request goes to admin for confirmation. (Conflict: AB2C-14 says "auto-booked". See §5.)
6. Admin confirms. The balance goes down by 1 per session, the child appears on that session's sheet flagged **Compensation**, and a WhatsApp and portal confirmation is sent.
7. Alternative path: admin assigns a comp manually after talking to the parent (same steps 3–6, initiated by admin).
8. The comp counts towards the child's total assigned classes.

### 3.3 Break Fee
1. The parent opens the Break tab and selects the planned sessions to miss.
2. Validation: there must be **more than 2 consecutive sessions** (i.e. ≥3). Otherwise the break is rejected, and the normal absence and comp path applies.
3. The pricing/duration table is shown and the fee is calculated from the break length.
4. The parent pays the break fee.
5. Admin confirms. (Alternatively, admin creates the break manually.)
6. On confirmation, the sessions are **frozen**: the child's row is greyed out and locked on those dates (coach and admin cannot mark it), the **re-enrolment date is extended** by the number of frozen sessions, and a confirmation message is sent.
7. Break fee revenue shows in Financials, and the break shows on the admin session data view.

### 3.4 Coach Leave Approval
1. The coach submits a leave request (dates, reason). *The Coach Console does not list this feature; added as a gap.*
2. The super coach reviews it and marks **initial approval** or rejects.
3. Admin gives **final approval** or rejects.
4. The coach is notified.
5. Approved leave appears in the **Leave List**. In scheduling, the coach is hidden or unselectable for those dates.
6. If the coach was already scheduled on those dates, the super coach is alerted to reassign (ad-hoc add or reschedule).

### 3.5 Equipment Request
1. Admin maintains the equipment master (items, quantity per center).
2. The coach views the center's equipment list (read-only).
3. The coach raises a request: additional, damaged or replacement item, with quantity and an optional photo.
4. The super coach reviews it, then approves, rejects or modifies the quantity.
5. Fulfilment/procurement is **not specified** (assumed admin). After that, the stock is updated in the master.
6. Separately, the coach uploads periodic photos of stored equipment for verification.

### 3.6 Session Photo/Video Approval
1. The coach uploads photos or videos against a specific session.
2. The super coach queue shows pending media. The super coach approves or rejects each item.
3. Approved media is published to that session in the parent portal for parents of children in that session, **view-only, no download**.
4. Prerequisite (recommended): parental media consent captured at onboarding. Children without consent are excluded or blurred.

### 3.7 Milestone / Badge Confirmation
1. The super coach defines the milestone focus for each session 1–2 weeks ahead. The parent sees the outline for the next session.
2. After the session, the coach marks each child's milestone as observed or not observed, plus behaviours and habits.
3. The super coach reviews and confirms.
4. Confirmed milestones show in the parent's milestone tracker. The badge progress bar advances, and when a badge's criteria are met the badge unlocks (faded → coloured, details on hover).
5. Habit observations feed the radar chart.
6. At the end of the quarter, a certificate PDF is available. (Sticker or medal ordering is "coming soon".)

### 3.8 MOBAK Test
1. The parent orders a MOBAK test and pays the fee.
2. Admin or the head coach confirms the request.
3. The request is routed to the super coach and the child's session coach.
4. The coach conducts the test and enters the results.
5. The super coach confirms the results.
6. The parent views the results and downloads a printable PDF.
7. For older kids ("teamers"), MOBAK is part of the curriculum: results are collected periodically with no order or payment, and the parent sees progress metrics over time after super coach confirmation.

---

## 4. Business Rules

| # | Rule | Source |
|---|---|---|
| BR-01 | A lead is **Active** if created less than 14 days ago; otherwise it is **Inactive**. *(Basis to confirm: created date vs last activity)* | AB2C-2a |
| BR-02 | A lead becomes **Lost** after **1 month with no response**, whether before, during or after the demo. | AB2C-2c |
| BR-03 | Lead funnel states: Demo Requested, Attended, Converted, Lost. Enquiries end as **Closed** or **Demo Requested**. | AB2C-2b, 7e |
| BR-04 | Every lead source (web, WhatsApp, Instagram, phone) ends up in one lead DB. Web enquiries and demo bookings enter the funnel automatically. | AB2C-1, 7c, 10a |
| BR-05 | Every demo booking triggers an automatic WhatsApp confirmation. | AB2C-10d |
| BR-06 | The post-demo message is sent **4–5 hours after** the coach marks attendance, with different content for attended and absent. | AB2C-10g |
| BR-07 | Demo children are shown on the coach sheet labelled "Demo", at the top, in a distinct colour. | AB2C-10e; CO-2 |
| BR-08 | Every paid customer automatically gets a web login. Username = registered email. *(Password rule replaced, see §5.3.)* | AB2C-3a–b |
| BR-09 | Paid customers are onboarded automatically: batch assignment, login and welcome message. | AB2C-11 |
| BR-10 | The T&C pop-up on first login cannot be closed without scrolling to the end and accepting. | AB2C-12a |
| BR-11 | Special-needs children and children outside the program's age band carry a visual flag. | AB2C-3d–e |
| BR-12 | Each re-enrolment gives the customer a distinct colour or keyword. | AB2C-4b-vi |
| BR-13 | BI shows customers whose enrolment ends **within 2 weeks**. | AB2C-4b-v |
| BR-14 | Every attendance change by admin requires an explicit confirmation dialog. All version, access and change details are logged. | AB2C-5c–e |
| BR-15 | Every missed class adds **one** comp credit. Taken comps count towards total assigned classes. | PA-10; AB2C-14b |
| BR-16 | A comp can be booked only **≥24 hours before** the session starts. | PA-10 |
| BR-17 | Comps are only available **within the enrolment period**. None are available past the re-enrolment date. | PA-10; AB2C-14i |
| BR-18 | Comp booking offers only programs matching the child's **age group**, at any center. | PA-10; AB2C-14d |
| BR-19 | When the comp balance is 0, the comp button is locked. Each booking reduces the balance by 1. | AB2C-14f; PA-10 |
| BR-20 | Comp requests need admin confirmation. Every comp assignment auto-triggers WhatsApp. | PA-10; AB2C-14h |
| BR-21 | A break fee applies only when the absence is **more than 2 consecutive sessions** (≥3). The price varies with duration and is shown before confirming. | PA-11 |
| BR-22 | A confirmed break freezes those sessions (no marking by coach or admin) and extends the re-enrolment date automatically. | AB2C-16b,d; PA-11 |
| BR-23 | **Admin cannot assign coaches** to centers or programs. Only the super coach can. | AB2C-19d |
| BR-24 | Coaches on approved leave are **hidden or unselectable** in scheduling for the leave dates. | SC-4 |
| BR-25 | Leave needs two approvals: super coach (initial), then admin (final). | SC-4 |
| BR-26 | The super coach cannot see coach bank account, PAN or Aadhaar. | SC-1 |
| BR-27 | Coach roles per session: Coach 1, 2, 3, Demo, Training. Demo and trainee coaches are visibly indicated. | SC-3; CO-2 |
| BR-28 | Parents see session media only after super coach approval, and cannot download it. | SC-8 |
| BR-29 | Milestones and MOBAK results are visible to parents only after super coach confirmation. | PA-6, 15 |
| BR-30 | Coaches see parent feedback about them only after the super coach marks it "OK". | CO-6 |
| BR-31 | Badges stay locked (faded) until earned. | PA-6 |
| BR-32 | Focus sport per center/program can change each quarter. | SC-7 |
| BR-33 | The session focus area is set 1–2 weeks before the session. Parents see only the next session's outline. | PA-4 |
| BR-34 | Coaches must acknowledge every dossier document. Otherwise a reminder pops up. | CO-3 |
| BR-35 | Coach level comes from accumulated training credits. Trainee → L0 after the required trainings, then L1, L2… | SC-6; CO-9 |
| BR-36 | Profile data such as address and photo is optional for parents and is never forced. | PA-2 |
| BR-37 | Changes to coach master data need checks and safeguards (approval or confirmation, and logging). | AB2C-17b |

---

## 5. Gaps, Ambiguities & Risks

### 5.1 Contradictions and ambiguities
1. **Comp booking: auto or approval?** AB2C-14c says comps are "auto booked by parent". PA-10 says the "booking request will go to admin who will then confirm". This needs one rule.
2. **Comp entitlement basis.** AB2C-14d says "based on the number of holidays… 2 days off = 2 comps". PA-10 says "every missed class". Do classes cancelled by LS (rain, coach unavailable) also earn comps? Do unexcused absences? Is there a cap?
3. **Comp validity wording varies:** "outside the reenrollment period date", "within their enrolment period", "beyond their reenrollment date". Assumed to mean the current enrolment end date. Capacity limits for comp children in the target batch are not addressed.
4. **Break flow order:** AB2C-16c says self-assigned by the parent. PA-11 says the parent pays, then admin confirms. What happens if admin rejects after payment (refund)? What is the advance notice requirement? Is there a maximum break length? Can a break overlap holidays?
5. **"Active lead <2 weeks old":** measured from the created date or the last interaction? "1 month no response" needs tracking of inbound responses. That is only automatic if WhatsApp inbound is integrated; otherwise admin must log calls.
6. **"Paid demos must be automatically onboarded" (AB2C-11):** are demos paid, or does this mean "converted (paid) customers"?
7. **"Admin coach" (PA-15) and "head coach" (SC-2):** is this a distinct role, or the super coach?
8. **CO-2:** "demo names… easily visible to the **parents**". Probably a typo for coaches.
9. **Coach leave request:** there is no request feature in the Coach Console, although SC-4 depends on it.
10. **Lesson plan rating** by coaches (SC-7) is not in the Coach Console.
11. **The School contact role and portal are not defined,** but schools enter student lists, update cancellations and view sports-day content.
12. **Venue bookings and birthday parties** appear as revenue streams with no booking module.
13. **Equipment fulfilment** after super coach approval (procurement, stock update, cost) is unspecified.
14. **Coach earnings:** the formula (hourly × attended hours? per session? level-based rate?) and the source of truth for payroll are not defined.
15. **Badge and milestone model:** badges, criteria, the milestone-to-badge mapping and the observation scales are all "to be provided". This is the client's "most important" feature and it is blocked on content.
16. **Re-enrolment / renewal process** is not described (reminders, payment, carrying comp balances over?).
17. **"Teamers"** age band and MOBAK cadence are not defined.
18. **"Coming soon"** items: should they be visible as placeholders in the MVP UI?

### 5.2 Risks
- **WhatsApp dependency:** much of the automation depends on the WhatsApp Business API. It needs a BSP (e.g. Meta Cloud API, Gupshup, Interakt, AiSensy), Meta-approved templates, per-conversation costs and opt-in. A WhatsApp chatbot for rebooking adds significant scope.
- **Instagram auto-import:** the Instagram Messaging API needs a Business/Creator account linked to a Facebook Page and Meta app review. Lead fields (child age, program) will not be structured. Medium-to-high effort.
- **Children's data and privacy:** India's **DPDP Act 2023** requires verifiable parental consent for processing children's data. Photos and videos of minors need explicit consent. The special-needs flag is sensitive health-adjacent data and needs restricted visibility and a retention policy.
- **Coach PII:** storing Aadhaar, PAN and bank details needs encryption at rest, field-level access, masking (store **masked Aadhaar** only, per UIDAI guidance) and an access audit.
- **"No download" for media** can only deter, not prevent (screenshots). Use watermarking, signed short-lived URLs, and disable right-click and save.
- **Scheduling engine (XL)** with recurrence, roles, leave exclusion, comp capacity and B2B calendars is the most complex component and drives the timeline.
- **Content readiness:** templates, T&Cs, badge images, rating scales, FAQ, progression rules and invoice design are all pending from the client. This is a schedule risk.
- **GST and invoicing compliance:** invoices must be GST-compliant (GSTIN, HSN/SAC, sequential numbering). If turnover crosses the threshold, e-invoicing may apply for B2B (schools).
- **Payment reconciliation:** a mix of gateway and offline payments, and break-fee refunds.

### 5.3 Security Concern: Default Password
**Proposed rule:** password = first 4 letters of the child's name + birth year (e.g. `aarv2019`).
**Problem:** the password can be guessed by anyone who knows the family (classmates' parents, coaches, social media posts). The search space is tiny: about 120 years × common names. It never expires, the same pattern applies to every account, and the email username is easy to find. This would expose children's data, photos and progress, and creates a DPDP compliance risk.

**Recommended alternative (in order of preference):**
1. **Mobile OTP login** (phone number + 6-digit OTP via SMS or WhatsApp). There is no password to leak, and it is the norm for Indian consumer apps. Email OTP or magic link as a fallback.
2. Otherwise, a **one-time activation link** (expires in 24–72 h) sent by email or WhatsApp on onboarding. The parent sets their own password (minimum 8 characters, checked against breached-password lists). Add rate limiting and lockout after 5 failed attempts.
3. If a generated password is unavoidable, use a **random 10+ character temporary password** with **forced change on first login**, combined with the T&C acceptance step.
- Admin, super coach and coach accounts: enforce **MFA** (TOTP or OTP), since they access PII for many children and coach financial data.

### 5.4 Clarification Questions for the Client
1. **Instagram (red text):** do you want Instagram DMs and comments imported into leads automatically? Is your Instagram a Business account linked to a Facebook Page? Is manual entry acceptable for MVP?
2. **MCQ tests (red text):** should coach training include online MCQ quizzes with auto-scoring and a pass mark that gates credits? What volume of questions, and who authors them?
3. **Lesson plan builder (red text, future):** confirm this is out of MVP and that uploading PDFs/documents is enough for now.
4. **Discounts (TBD):** what discount types exist (sibling, multi-quarter, early-bird, referral, coupon codes)? Who approves them? Do they stack?
5. **Payment gateway:** do you have a preferred provider (Razorpay, PayU, Cashfree, Stripe India)? Do you need UPI AutoPay or recurring payments? Will offline payments (cash, UPI, bank transfer) continue, and who records them?
6. **Invoice and GST:** is LS GST-registered? Who provides the invoice template, GSTIN, SAC code and numbering series? Do you need separate invoices for break fees and MOBAK? Credit notes for refunds?
7. **WhatsApp provider:** do you already use a WhatsApp Business API provider or number? Who pays the per-message costs? Should rebooking happen through an interactive WhatsApp bot or a link to the website?
8. **Data volumes:** how many leads per month, active children, sessions per week and media uploads per month? Is there historical data to migrate (spreadsheets, existing CRM)?
9. **Scale:** how many centers, programs, batches, coaches, super coaches, admin users, parents and schools today, and expected in 2 years?
10. **Mobile app vs web:** is a responsive web app (PWA) enough for parents and coaches, or are native iOS/Android apps expected? Coaches mark attendance on the field, so offline or low-connectivity support may matter.
11. **Content ownership:** who writes and maintains T&Cs, Do's and Don'ts, message templates, FAQ, program pages, badge definitions and images, the coach rating scale, training content and the coach dossier? What are the delivery dates?
12. **Public website:** is the marketing website (redesign or CMS) in scope, or only the consoles and the enquiry and demo forms?
13. **Comp rules:** auto-confirm or admin approval? Do LS-cancelled classes earn comps? Is there a cap? Are comps forfeited at the end of the enrolment period or carried over on re-enrolment?
14. **Break rules:** pricing table, advance notice, maximum duration, and refund if rejected.
15. **Lead ageing:** is "2 weeks" measured from creation or the last interaction? How is "no response" recorded?
16. **Roles:** is the "head coach" or "admin coach" the same as the super coach? Will there be more than one super coach (e.g. per region)? Does a Finance or Owner role need separate access?
17. **School portal:** will school staff log in (to enter student lists, cancellations and view plans), or will admin act on their behalf?
18. **Coach pay:** what is the earnings formula? Should the system feed payroll or only display figures? Should coach self-attendance be geo-verified?
19. **Venue and birthday-party bookings:** are these in scope as booking flows, or entered manually as revenue only?
20. **Badges and progression:** the full badge catalogue, milestone-to-badge mapping, radar-chart dimensions and the MOBAK scoring format.
21. **Consent:** may we add a photo/video consent and data-processing consent at onboarding? What retention period applies to children's and leads' data?
22. **Authentication:** do you agree to replace the name + birth-year password with OTP or activation-link login (§5.3)?
23. **Languages:** English only, or regional languages for parent messages?
24. **Hosting, budget and timeline:** target launch date, and any constraints (e.g. Google Workspace, existing domain or hosting)?

---

## 6. Suggested Phasing

### Phase 1 – MVP: run the B2C business end-to-end (≈ core "Must" items)
- **PLAT:** RBAC, secure login (OTP or activation link), audit log, confirmation dialogs, scheduled jobs.
- **LEAD:** unified lead DB (web form, manual phone and Instagram entry), funnel stages, active/inactive and lost automation, priority flag.
- **DEMO:** web and admin booking, demo list, WhatsApp confirmation, demo tagging on coach sheet, attendance, 4–5 h follow-up, web and admin rebooking.
- **CUST:** auto-onboarding, multi-child accounts, T&C gate, special-needs and age flags.
- **CLS:** centers, sessions, programs; coach-assignment lock.
- **SESS:** super coach scheduling (core recurrence and roles), leave exclusion, coach schedule and attendance, admin override, remaining sessions.
- **COACH:** coach master with PII protection; leave workflow (including the coach request screen).
- **COMP:** comp credits and booking with all rules; break request, fee, freeze and extension.
- **FIN:** payment gateway, offline payment recording, GST invoice auto-generation and download.
- **MSG:** WhatsApp and in-portal notifications, class events, ad-hoc messages, templates.
- **BI:** core lead and customer counts (BI-01, BI-02).
- **PRT:** parent dashboard, attendance calendar, program pages, ticketing (FDBK-04), weekly lesson plan upload and view (CURR-01).
- **PROG (lite):** coach milestone marking with super coach confirmation and a basic milestone list for parents. *This brings the client's key differentiator into MVP, provided the badge content is ready. If not, it moves to Phase 2.*

### Phase 2 – Coaching quality, progression and B2B
- Full badge progress bar, radar chart, quarterly certificate PDF (PROG-03 to 05); MOBAK order-to-results flow (PROG-06).
- Session focus/outline for parents, monthly review, focus sport, session photo/video approval (CURR-02, 05, 06, 07).
- Coach training, calendar, credits and levels (TRN-01 to 04); coach rating; dossier; earnings view; consolidated data.
- Equipment module (EQP-01 to 04).
- Feedback (coach session, moderated parent feedback), complaint box, Updates tab, FAQ, coach profiles.
- **B2B module** and school contact portal (B2B-01 to 09).
- WhatsApp inbound lead capture and WhatsApp rebooking bot; revenue dashboard; super coach session analytics.
- Discounts (once rules are defined).

### Phase 3 – Growth and future
- Instagram automatic lead import; MCQ tests in training.
- Lesson plan builder linked to equipment stock (CURR-04).
- MOBAK curriculum tracking for teamers (PROG-07); advanced BI.
- Commerce: badge stickers and medals, coach jerseys and badges, merchandise store, coupons, recommended books and practitioners (VAS).
- Venue and birthday-party booking flows; native mobile apps if the PWA proves insufficient.
