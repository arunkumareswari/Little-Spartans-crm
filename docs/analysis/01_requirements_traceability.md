# 01 · Requirements Traceability & Gap Analysis (Frontend Prototype)

_Prepared 28 Nov 2026 · BA + senior frontend review · Repo: `little-spartans-crm` (React 18 + Vite, localStorage only)_

**Baseline:** `docs/requirements/LS_Requirements.pdf` (19 pp.), `02_business_analysis.md` (requirement IDs, BR-xx rules, workflows), **overridden by** `04_scope_change_v1.1.md`: B2B schools, online payments/invoicing/fees/revenue/discounts are **out of scope**. Enrolment is activated manually by admin ("Mark as Enrolled" / "Renew enrolment"). Break and MOBAK fees are collected offline, so the system only handles requests and approvals.

**Method:** static read of the code (no source changed). There is no backend, so each item is judged on its UI, flow and client-side logic (`src/context/CrmContext.jsx`, `src/services/*`). Line numbers refer to the files as they were on the review date.

Legend: ✅ Implemented in UI · 🟡 Partial (exists but a rule or field is wrong or missing) · ❌ Missing · ⏸ Deferred ("W"/future item, not scored)

---

## 1. Summary scorecard

### 1.1 In-scope requirements by portal (101 scored IDs)

| Portal | ✅ Implemented | 🟡 Partial | ❌ Missing | Total | Coverage (✅ + ½·🟡) |
|---|---|---|---|---|---|
| Admin | 10 | 16 | 7 | 33 | 55 % |
| Super Coach | 3 | 4 | 8 | 15 | 33 % |
| Coach | 3 | 9 | 9 | 21 | 36 % |
| Parent | 5 | 8 | 7 | 20 | 45 % |
| Platform / public website / automation | 0 | 4 | 8 | 12 | 17 % |
| **Total** | **21** | **41** | **39** | **101** | **41 %** |

How the count was built:
- The BA catalogue has 120 IDs.
- Excluded as out of scope (v1.1): FIN-01 to FIN-06 and B2B-01 to B2B-09. FIN-06 is replaced by an optional `enrolment.payment_note`, tracked under CUST-01.
- Deferred, not scored (⏸): CURR-04, TRN-06, VAS-01 and VAS-02. These are "coming soon" items.

### 1.2 Out-of-scope / unrequested features currently in the UI

| Bucket | Count |
|---|---|
| Out of scope by v1.1 (payments, fees, invoices, revenue, tax, SMS payment reminders) | **11** |
| Not in requirements at all (competitions, support portal, branding, motivational modal, glow, ranks, etc.) | **19** |
| Orphaned or dead modules still in the bundle | **13 files** |

See §3 for the full list.

### 1.3 Headline business-rule violations (client-side logic)

| Rule | Required | Prototype |
|---|---|---|
| BR-01 Active lead | < 14 days | **≤ 5 days**, then "Stale" (`src/services/enquiryFunnelService.js:116-194`) |
| BR-02 Lost lead | Auto after 1 month without a response | **Never automatic.** The UI says "No response for 5 days" (`EnquiryManagement.jsx:1136, 2097`). Leads that have a demo can never become Lost because of the order of checks (`enquiryFunnelService.js:149-162`). |
| BR-07 Demo kids on coach sheet | At the top, tagged "Demo", distinct colour | **Not on the coach sheet at all** (`CoachPortalView.jsx:385-390` uses enrolled students only) |
| BR-11 Special-needs / out-of-age flags | Colour or keyword | **Absent** (free-text `medicalNote` only) |
| BR-12 Re-enrolment marker | Colour or keyword per renewal | **Absent** |
| BR-14 Admin attendance change | Confirmation dialog + full audit log | **No dialog.** Partial history log only. |
| BR-16/17/18 Comp booking | ≥ 24 h ahead, within enrolment, same age group, any centre | **None enforced.** The rule used instead is a 30-day expiry that is not in the requirements (`compensationService.js:38, 108-119`). |
| BR-19 Comp button lock | Locked at 0 credits or past end date | **Absent** |
| BR-21/22 Break | More than 2 consecutive sessions, rows greyed and locked, end date extended | **Whole feature absent** |
| BR-23 Admin cannot assign coaches | Locked | **Admin assigns coaches in 3 places** (§2, CLS-04) |
| BR-24 Coaches on leave hidden in scheduling | Hidden or unselectable | Only in the admin "replacement" drawer. Not in admin create, super-coach create or reassign. |
| BR-28 Photos | View-only, no download | No media feature at all ("Moments That Matter" placeholder) |
| BR-30 Parent feedback | Moderated by super coach before the coach sees it | Saved as `status: 'Published'`. Toast says "shared with academy coaches" (`CrmContext.jsx:3496-3508`). |

---

## 2. Traceability matrix (in-scope requirements)

Portal: **A** = Admin, **SC** = Super Coach, **C** = Coach, **P** = Parent, **X** = platform / public website / automation.

### 2.1 Lead & CRM (LEAD)

| ID | Portal | Requirement (short) | Status | Evidence | Notes: what's wrong or missing |
|---|---|---|---|---|---|
| LEAD-01 | A | Single lead DB for Web, WhatsApp, Instagram and phone | 🟡 | `EnquiryManagement.jsx`; `ENQUIRY_SOURCES` in `services/demoService.js:7-13` | One list with a source tag (Website / Instagram / WhatsApp / Manual-Walk-in / Other). No source feeds in automatically; every lead is typed in. |
| LEAD-02 | A | Active (< 2 weeks) / Inactive (≥ 2 weeks) flag | 🟡 | `enquiryFunnelService.js:108-194` (`resolveLeadStatus`) | Threshold is **5 days** and is measured from `lastParentResponse`, not 14 days from creation. The term is "Stale", not "Inactive". The same thresholds are hard-coded in UI copy at `EnquiryManagement.jsx:1064, 1078, 2040-2097, 2676-2677, 2797` and `enquiryFunnelService.js:287-292`. |
| LEAD-03 | A | Funnel: Enquiry → Demo Requested → Demo Attended → Converted / Lost / **Closed** | 🟡 | `LEAD_STATUS` `enquiryFunnelService.js:7-16`; KPI strip `EnquiryManagement.jsx:1040-1160` | The **Closed (not interested)** end state is missing. The follow-up outcome "Not Interested at this time" (`:2557`) does not close the lead. Extra states "New" and "Stale" are not in the PDF. |
| LEAD-04 | A/X | Auto-mark Lost after 1 month without a response | ❌ | `enquiryFunnelService.js:159-162` | Only a manual "Mark as Lost" exists (`EnquiryManagement.jsx:641-662`). `autoMarkedLost` is never set to `true` anywhere. The Lost check runs **after** the Demo Requested check, so a lead with a booked demo can never become Lost. |
| LEAD-05 | X | Website enquiry form auto-creates a lead | ❌ | — | No public form. "Website" is only a dropdown value. Needs the public site (PLAT-05) and an API. |
| LEAD-06 | A | "Call on priority" highlight for new web enquiries | ❌ | — | No priority badge, colour or sort. The "New" chip (≤ 2 days, `enquiryFunnelService.js:213`) applies to every source, not just web. |
| LEAD-07 | A | Manual lead entry (phone / walk-in) | ✅ | Add Enquiry modal `EnquiryManagement.jsx:~2200-2290`; quick modal `AdminDashboard.jsx:1479-1580` | The dashboard quick modal hard-codes `childAge: 6` and the default program "Junior Football Champions" (`AdminDashboard.jsx:300-310`). |
| LEAD-08 | A | Instagram enquiries entered manually (MVP) | ✅ | Source = Instagram in the same form (`EnquiryManagement.jsx:2259-2272`) | Auto-import stays an open question (Phase 3). |
| LEAD-09 | X | WhatsApp inbound creates or updates a lead | ❌ | — | Needs a backend and a BSP. Only the source tag exists. |

### 2.2 Demo management (DEMO)

| ID | Portal | Requirement | Status | Evidence | Notes |
|---|---|---|---|---|---|
| DEMO-01 | X | Parent self-books a demo on the website | ❌ | — | No public booking page. |
| DEMO-02 | A | Admin books a demo, or sends a booking link | 🟡 | "Schedule Demo" action `EnquiryManagement.jsx:1646-1660`, `addDemo` `CrmContext.jsx:1284` | Booking works. "Send booking link" is missing. Admin also picks a **coach** for the demo, which conflicts with BR-23 (see CLS-04). |
| DEMO-03 | A | Demo list sortable / filterable by centre, date, program | ✅ | `DemoManagementModule.jsx:513-650` (date presets, location, status, program) | OK. |
| DEMO-04 | X | Automatic WhatsApp confirmation on booking | ❌ | `addDemo` `CrmContext.jsx:1284-1318` creates no notification at all | Not even an in-portal notification. No do's and don'ts content. |
| DEMO-05 | C | Demo kids on coach attendance sheet, tagged "Demo", **on top, distinct colour** | ❌ | Coach sheet rows `CoachPortalView.jsx:385-414` (`filterStudentsForAttendance` with enrolled students only) | Demo children never reach the coach sheet. BR-07 is not implemented. |
| DEMO-06 | C | Coach marks demo present / absent | 🟡 | Admin-only status change `DemoManagementModule.jsx:179, 399` (`updateDemoStatus`) | The **admin** marks it, not the coach. Statuses mix Completed / Attended / No Show. |
| DEMO-07 | X | Follow-up message 4–5 h after marking (attended vs absent) | ❌ | — | No delayed job and no templates (PLAT-04, MSG-05). |
| DEMO-08 | A | Rebook via WhatsApp, web or admin | 🟡 | Reschedule modal `DemoManagementModule.jsx:352-385, 1216-1296` | Admin path only. |
| DEMO-09 | A | Conversion task for admin after an attended demo | 🟡 | `convertDemoToStudent` `CrmContext.jsx:1726`; convert modal `DemoManagementModule.jsx:~400-431` | Conversion action exists. There is no "to call / to convert" task queue or reminder. |

### 2.3 Customer & onboarding (CUST)

| ID | Portal | Requirement | Status | Evidence | Notes |
|---|---|---|---|---|---|
| CUST-01 | A | **v1.1:** "Mark as Enrolled" (program, batch, start date, number of sessions) → onboarding (login, batch sheet, welcome) | 🟡 | `enrollFromEnquiry` `CrmContext.jsx:1239`; `services/enrollmentService.js:260-590`; package activation `activateStudentPackage` `CrmContext.jsx:1087` | It takes **three separate steps in two modules**: (1) convert in Enquiries or Demos, (2) "Activate package" in **Fees & Payments › Students Class Packages**, which is out of scope, and (3) nothing for the welcome message. Session count and validity are hard-coded at 24 classes / 3 months (`services/packageService.js:8-10`). The optional `payment_note` field is missing. `AdminDashboard.jsx:1389-1478` and `StudentManagement.jsx:~180-210` also let admin create a kid directly, bypassing the funnel and onboarding. |
| CUST-02 | X | Automatic web login for enrolled customers | 🟡 | `generateParentPassword` `enrollmentService.js:38-42` → `Spartan@<last-4 phone digits>`, stored as `tempPasswordDisplay`; `SpartzenLoginPage.jsx:184-195` accepts `admin123`, `password`, etc. for every account | Account is created automatically, but the password is guessable and shown in plain text. Replace with OTP or an activation link (BA §5.3). |
| CUST-03 | A | Customer list filterable by program and location | ✅ | `StudentManagement.jsx:41-42` | The list also shows an out-of-scope **Fee Status** column (`:440, :625-660`). |
| CUST-04 | A | Flags: special needs; outside the program age band | ❌ | No field or badge anywhere (grep: no `specialNeeds`, no age-band check) | Add a `specialNeeds` boolean (restricted visibility) and a computed `isOutOfAgeBand` (child age vs program `minAge`/`maxAge`). Show both as colour chips in the kids list and on the coach sheet. |
| CUST-05 | A | Re-enrolment marker (colour or keyword per renewal count) | 🟡 | `renewStudentPackage` `CrmContext.jsx:1123` (in Fees & Payments); `packageCycle` | "Renew" exists but sits inside an out-of-scope module. There is **no visual marker** in the kids list, coach sheet or BI. |
| CUST-06 | P | First login: forced scroll-to-accept T&Cs + Do's & Don'ts (invoice step removed in v1.1) | ✅ | `components/auth/FirstTimeTermsModal.jsx:31-70`; gating `App.jsx:91-95` | Good. |
| CUST-07 | P | Multi-child account with child switcher | ✅ | `ParentPortalView.jsx:630-655` (`setSelectedChildId`) | Feedback always uses `myChildren[0]` (`ParentPortalView.jsx:329-337`), ignoring the selected child. |

### 2.4 Class / centre / program master (CLS)

| ID | Portal | Requirement | Status | Evidence | Notes |
|---|---|---|---|---|---|
| CLS-01 | A | Centres: add / edit / delete; location, space details, indoor/outdoor, venue manager contact | 🟡 | Settings › Center Management `AcademySettings.jsx:110-270` | No **indoor/outdoor** or "space details" field. The form is pre-filled with fake defaults (`contactPhone '+91 98765 43210'`, `facilities 'Main Turf Ground, Training Court A…'`, programs 'Junior Football Champions…', `:112-127`). "Delete" is a status toggle only. |
| CLS-02 | A | Sessions / batches (day, time, size, program) | ✅ | `programs/TrainingBatchesPage.jsx`, `programs/ClassSchedulesPage.jsx` | Default `ageGroup '5 - 10 Yrs'` (`TrainingBatchesPage.jsx:109`) does not match the real bands. |
| CLS-03 | A | Program master (name, age group, duration) | ❌ (in UI) | `programs/SportsProgramsPage.jsx` exists with `addProgram` but is **not routed**: `ProgramsClassesModule.jsx:16-20` has only Batches / Schedules / Coach Assignments | Admin cannot create programs. The list comes from mock data. Wire this page in and add `duration` and `sessionsPerEnrolment`. |
| CLS-04 | A | **Admin cannot assign coaches** (only super coach) | ❌ | `ClassSchedulesPage.jsx:1809-1826` ("Assigned Coach *" required); `programs/CoachAssignmentsPage.jsx:81` (`assignCoachesToBatch`); "Coach Assignments" tab `ProgramsClassesModule.jsx:19`; demo coach picker `DemoManagementModule.jsx:169-200`; admin replacement drawer `ClassSchedulesPage.jsx:239-340` | BR-23 is violated in four places. Admin should create the class slot with no coach; coach fields should be read-only for admin. |

### 2.5 Sessions, attendance & scheduling (SESS)

| ID | Portal | Requirement | Status | Evidence | Notes |
|---|---|---|---|---|---|
| SESS-01 | A | Admin view of remaining sessions and end date for every child | 🟡 | Fees & Payments › Packages (attended / remaining / expiry) | Only inside the out-of-scope payments module. The kids list (`StudentManagement.jsx:386-446`) has no Remaining or End-date column. |
| SESS-02 | C | Coach attendance sheet with regular, demo, comp and break-greyed rows | 🟡 | `CoachPortalView.jsx:371-470`; statuses Present / Absent / Leave / Compensation | Regular rows only. No demo rows (DEMO-05), comp kids from other batches are not merged in (they appear in a separate "Compensation Classes" view, `:2197-2380`), and there are no frozen break rows. The coach can set "Compensation" on a regular kid, which is meaningless. |
| SESS-03 | C | Coach self-attendance per class | ✅ | `checkInCoach` / `checkOutCoach` `CrmContext.jsx:3214, 3346`; camera check-in `CameraCaptureModal.jsx`; time tracker on the coach dashboard | Pause/play stopwatch and HH:MM:SS display go beyond the requirement (keep or simplify). |
| SESS-04 | A | Admin attendance override **with confirmation dialog** (and log) | 🟡 | `AttendanceManagement.jsx:219-285` saves directly; history `CrmContext.jsx:2012-2115` | **No confirmation dialog** (BR-14). History is written only for certain transitions (e.g. Absent ↔ Present). There is no version or "who viewed" log. |
| SESS-05 | SC | Super coach scheduling: assign coaches to classes; roles Coach 1/2/3, Demo, Training; daily / weekly / monthly recurrence; ad-hoc changes | 🟡 | SC create `SuperCoachPortalView.jsx:355-400` (`createClassSchedule`); reassign `CrmContext.jsx:6332` | SC can create **single** sessions and reassign. **Recurrence exists only in the admin page** (`ClassSchedulesPage.jsx:625`, `createRecurringClassSchedules`). There are no role tags (only "Coach 1" / "Coach 2" labels, `ClassSchedulesPage.jsx:1177-1490`). The split of duties is inverted versus the PDF. |
| SESS-06 | SC | Coaches on leave hidden or unselectable in scheduling | 🟡 | Correct only in `ClassSchedulesPage.jsx:250-276` (replacement drawer) | The main coach dropdown `ClassSchedulesPage.jsx:225-231` lists everyone. SC create and reassign (`CrmContext.jsx:6332-6350`) check time conflicts only, not approved leave. There is no "already scheduled on leave dates" alert (workflow §3.4 step 6). |
| SESS-07 | C | Coach weekly / monthly schedule with venue details | 🟡 | Coach "My Batches" / schedules `CoachPortalView.jsx:1528-1950` | List and timetable exist. Venue defaults to the hard-coded "Training Court A" (`SuperCoachPortalView.jsx:164, 178, 397, 1595`). No monthly view or venue manager contact. |
| SESS-08 | C | Co-coaches per class; demo or trainee coach indicated | 🟡 | "Coach 1 / Coach 2" in admin schedules | No demo or trainee flag on coaches or sessions. |
| SESS-09 | C | Coach consolidated data across centres (sessions, dates, student counts) | 🟡 | Coach dashboard "Coaching Performance" tiles | Counts only, with no date-range view per centre. |
| SESS-10 | SC | Session master list (attendance %, coaches present); coach attendance by date range | 🟡 | `supercoach/SuperCoachAttendanceOverview.jsx` (location- and batch-wise breakdown); `portals/common/CoachAttendanceCalendar.jsx` | Reasonable. The SC KPI object hard-codes `attendanceRate: 92` (`SuperCoachPortalView.jsx:273`). |
| SESS-11 | P | Parent attendance calendar, remaining sessions, next re-enrolment date | 🟡 | `parent/ParentAttendanceModule.jsx`; package modal `ParentPortalView.jsx:2360-2400` ("Valid Until") | The re-enrolment date is buried in a package modal (24-class quota hard-coded, `:2365-2385`). It is not on the attendance page or the dashboard. |

### 2.6 Compensation & break (COMP)

| ID | Portal | Requirement | Status | Evidence | Notes |
|---|---|---|---|---|---|
| COMP-01 | P | Each missed class adds 1 comp credit | 🟡 | Absent → parent notification "you may submit a compensation request" `CrmContext.jsx:2052-2062` | There is no credit ledger or balance. The parent must file a request per missed date. "Compensation Eligible" on the parent page counts **approved leaves** (`ParentAttendanceModule.jsx:1033-1037`). "Remaining Credit" counts approved requests (`:1266-1270`). |
| COMP-02 | P | Parent books a comp in any **same-age-group** session at **any centre**, **≥ 24 h ahead**, **within the enrolment period** | ❌ | `checkCompensationEligibility` `services/compensationService.js:53-140`; `submitCompensationRequest` `CrmContext.jsx:4122` | The parent **cannot pick a session**. Admin later allocates a dedicated "comp slot" (`AdminCompensationSlotManager.jsx`, `allocateCompensationSlot` `CrmContext.jsx:2998`). None of BR-16, BR-17 or BR-18 is checked. A 30-day expiry that is not in the requirements is added instead (`compensationService.js:38`; parent copy "Valid within 30 days" `ParentAttendanceModule.jsx:1270`). |
| COMP-03 | A | Admin confirms the comp → WhatsApp + portal confirmation | 🟡 | `allocateCompensationSlot` creates parent and coach notifications (`CrmContext.jsx:3060-3080`) | No WhatsApp. Notifications are never shown in any UI (see MSG-01). |
| COMP-04 | A | Admin manually assigns a comp | ✅ | `requestSource: 'Admin'` path `CrmContext.jsx:4123-4185`; `StudentCompensationManager.jsx` | OK. The same rule gaps apply as in COMP-02. |
| COMP-05 | P | Comp button locked at 0 credits or past the end date | ❌ | "Request Makeup" is always active (`ParentPortalView.jsx:1345-1352`, modal `:2084`) | No lock. |
| COMP-06 | C | Comp child on the target class sheet, flagged "Compensation" | 🟡 | Separate "Compensation Classes" tab for coaches `CoachPortalView.jsx:2197-2380` | The child is not merged into the regular class sheet with a colour flag. |
| COMP-07 | A | Admin comp dashboard (requests, taken, balances) | ✅ | Attendance Management › Compensation Classes (`StudentCompensationManager.jsx`, `AdminCompensationSlotManager.jsx`) | Balances cannot be shown because no ledger exists (COMP-01). |
| COMP-08 | P | **v1.1:** Break request: parent selects > 2 consecutive sessions; info-only pricing; fee paid offline | ❌ | No break feature anywhere (grep "break" finds only table breakdowns) | Parent "Apply Planned Leave" (`ParentAttendanceModule.jsx:1050`) is a single-date leave **approved by the coach**, which is not in the requirements and is not a break. Replace it with a Break Request. |
| COMP-09 | A | Admin approves the break (with "fee collected" note) or assigns one manually | ❌ | — | — |
| COMP-10 | C | Break effects: rows greyed and locked on the sheet; end date extended automatically | ❌ | — | Needs `enrolment.endDate` recalculation and a frozen-row rule on both the coach and admin sheets. |

### 2.7 Notifications & messaging (MSG)

| ID | Portal | Requirement | Status | Evidence | Notes |
|---|---|---|---|---|---|
| MSG-01 | X | In-portal notification panel + WhatsApp for every event | ❌ | `createNotificationRecord` `CrmContext.jsx:4089` (16 parent-targeted calls) | **No mounted component renders `data.notifications`.** The only consumer, `components/common/Navbar.jsx`, is not imported anywhere. The bell buttons on dashboards only show a toast (`AdminDashboard.jsx:367-376`). No WhatsApp. |
| MSG-02 | A | Class events (cancel, reschedule, public or rain holiday) broadcast to affected parents | 🟡 | `cancelClassSchedule` notifies parents `CrmContext.jsx:4721-4755`; holidays `addAcademicHoliday` `:5445` (no notification) | No "rain holiday" event type. Holidays and reschedules are not broadcast. |
| MSG-03 | A | Ad-hoc composer (specific parents, batch, centre, all) | ✅ | Communication › Broadcasts / Announcements (`CommunicationModule.jsx:532-538`, `sendBroadcastMessage` `CrmContext.jsx:6573`) | It is labelled "SMS & push" (`:1083, :1545`). The required channel is **WhatsApp**. |
| MSG-04 | P | Parent "Updates" tab (coaches, sessions, holidays) | 🟡 | Parent "Announcements" view | Shows announcements only. No session or holiday updates feed. |
| MSG-05 | A | Template library (demo confirm / attended / absent, welcome, comp, break, cancellation, holiday, reschedule) | 🟡 | `mockData.js:2291-2315` (3 templates); Templates tab | Only Welcome, **"Monthly Fee Reminder" (out of scope)** and Rescheduling exist. Most required templates are missing. |

### 2.8 Business intelligence (BI)

| ID | Portal | Requirement | Status | Evidence | Notes |
|---|---|---|---|---|---|
| BI-01 | A | Leads by location / age / centre / program: enquiries by source, demo requests, attended, conversions | 🟡 | Enquiry KPIs `EnquiryManagement.jsx:1040-1160`; source breakdown `ReportsAnalytics.jsx:33-45`; `calculateDemoMetrics` `demoService.js:375-410` | Counts exist but are **spread across 3 pages** with no combined BI filter. No **age** filter anywhere. The admin dashboard has no source split. See §4. |
| BI-02 | A | Live customers; enrolments ending within 2 weeks | ❌ | Dashboard "Enrolled" = `students.length` (`AdminDashboard.jsx:125`) | "Live" should mean active enrolments with end date ≥ today; inactive and expired kids are counted. **"Ending in 2 weeks" does not exist.** It is replaced by a class-count "20-Class Reminder" inside Fees & Payments. |
| BI-03 | A | Advanced analytics (C) | 🟡 | `ReportsAnalytics.jsx` (retention, trial conversion, coach ratio, NPS, revenue chart) | Revenue is out of scope. NPS is computed from unmoderated feedback. "Retention" is actually the active/total ratio. |

### 2.9 Coach management (COACH)

| ID | Portal | Requirement | Status | Evidence | Notes |
|---|---|---|---|---|---|
| COACH-01 | A | Coach onboarding master (resume, signed documents, Aadhaar, PAN, bank, pay, contract) with checks and safeguards | ✅ | `admin/CoachManagement.jsx:59-125, 146-152, 487-525` (wizard, confirm-save modal, `auditLog`) | Aadhaar should be stored masked. Mock defaults such as `salaryAmount '45,000'` are pre-filled (`:124-125`). |
| COACH-02 | SC | SC master list without bank, PAN or Aadhaar | ✅ | `supercoach/CoachManagementModule.jsx:67, 1485, 1588` | Good. |
| COACH-03 | SC | Coach rating entered by SC; visible to the coach | ❌ | No input exists. Ratings fall back to **hard-coded 4.9** (`CoachManagementModule.jsx:211, 245-248`; `CoachPortalView.jsx:111, 1006`) | Add a rating entry form (scale TBD) and stop the fallback. |
| COACH-04 | SC/A | Leave: coach → SC initial → admin final; leave list | ✅ | `services/coachLeaveService.js:19-29`; `reviewCoachLeave` `CrmContext.jsx:2395`; `portals/common/CoachLeaveRequestsManager.jsx`; `AdminLeaveManagementTab.jsx` | `reviewCoachLeave` does not check that the current status is "Pending Admin" before an admin approves. The UI enforces the order, the service does not. |
| COACH-05 | C | Coach dossier (documents, last accessed, acknowledgement checkbox, reminder pop-up) | ❌ | — | — |
| COACH-06 | C | Coach views own personal documents | 🟡 | Coach "My Workspace / Profile" `CoachPortalView.jsx:2408-2470` | Profile and credentials only. No document list. |
| COACH-07 | C | Earnings: level, hourly rate, earnings to date | ❌ | — | — |

### 2.10 Training, curriculum & progression (TRN / CURR / PROG)

| ID | Portal | Requirement | Status | Evidence | Notes |
|---|---|---|---|---|---|
| TRN-01 | SC | Training setup | ❌ | — | — |
| TRN-02 | SC | Training calendar | ❌ | — | — |
| TRN-03 | C | RSVP for optional training | ❌ | — | — |
| TRN-04 | C | Credits → levels (Trainee → L0 → L1…), progress bar, colour theme | ❌ | — | Mock coach `role: 'Senior Coach'` and certifications ("NIS…", "AIFF Level C") replace the required level model. |
| TRN-05 | SC | MCQ tests (C) | ❌ | — | Phase 3. |
| CURR-01 | SC | Weekly lesson plan upload; coaches view plans | ❌ | — | — |
| CURR-02 | SC | Focus sport per centre/program, changeable quarterly | ❌ | — | — |
| CURR-03 | C | Coach rates lesson plans (C) | ❌ | — | — |
| CURR-05 | P | Session focus and outline 1–2 weeks ahead; parent sees next session only | ❌ | Upcoming Session card shows time and program only (`ParentPortalView.jsx:1238-1320`) | — |
| CURR-06 | SC | Monthly review for parents | ❌ | — | — |
| CURR-07 | SC | Session photo/video: coach upload → SC approval → parent view-only, **no download** | ❌ | "Moments That Matter" placeholder `ParentPortalView.jsx:1106-1135` | Not started. When built, add no-download measures (signed URLs, `controlsList="nodownload"`, disable context menu, watermark) and a consent check. |
| CURR-08 | P | Program details pages | 🟡 | `parent/ParentProgramsModule.jsx:186-360` | Content is hard-coded and **wrong** (Football, Basketball, Cricket, Athletics, Multi-Sport, After School Program; ages 5–15). Skill scores fall back to fixed 80 / 78 (`:174-176`). See §5. |
| PROG-01 | C | Milestone focus per session; coach marks observed / not observed + behaviours | 🟡 | `coach/ChildEvaluationModule.jsx:1094, 1619-1680` (habit ratings, 9 dimensions, badge checklist); `submitChildMilestone` `CrmContext.jsx:7341` | No per-session milestone focus set by SC. The quick evaluation on the coach dashboard sends `superCoachRating = coachRating`, `previousRating: 3` and `progress: '+20%'` as **hard-coded values** (`CoachPortalView.jsx:511-536`). |
| PROG-02 | SC | SC confirms milestones before the parent sees them | 🟡 | `EvaluationReviewModule.jsx`; `reviewChildDevelopmentSubmission` `CrmContext.jsx:7439` | The approval flow exists. However, the parent view **falls back to another child's journey** (`journeys['STU-LS-002']`) when the selected child has none (`parent/ProgramsAchievementsModule.jsx:113-124`). The parent therefore sees data that was never confirmed for their own child (BR-29, privacy). Admin also has an "Evaluation Reviews" approval screen; the requirement gives that action to SC only. |
| PROG-03 | P | Badge progress bar (locked badges faded, details on hover) | 🟡 | `BadgeIllustrations.jsx`; badge strip `ProgramsAchievementsModule.jsx:~600-780` | Visuals are good, but the skill-trail badges have **hard-coded statuses** (Taking Turns = Completed, Hopping = 60 %, Balancing / Throwing = Locked) for every child. |
| PROG-04 | P | Habits radar chart | ✅ | `RADAR_DIMENSIONS`, `getRadarCoordinates` (`childDevelopmentService.js`; `ProgramsAchievementsModule.jsx:257-275`) | — |
| PROG-05 | P | Quarterly certificate PDF download | ✅ | `ProgramsAchievementsModule.jsx:205-233` (html2canvas + jsPDF); `SportsCertificate.jsx` | Confirm the design is the client's quarterly certificate, not the "merit / competition" style. |
| PROG-06 | P | **v1.1:** MOBAK request → admin confirm (fee offline) → coach conducts → SC confirms → parent views / downloads PDF | ❌ | grep "MOBAK": 0 hits | — |
| PROG-07 | C | MOBAK curriculum tracking for Teamers (C) | ❌ | — | Phase 3. |

### 2.11 Equipment, feedback, parent UX and platform

| ID | Portal | Requirement | Status | Evidence | Notes |
|---|---|---|---|---|---|
| EQP-01 | A | Equipment master (items, quantity per centre) | ✅ | `portals/common/EquipmentManagementModule.jsx` (role = admin); `addEquipmentItem` `CrmContext.jsx:5923` | Admin also has an "approve report" step (`adminApproveEquipmentReport`). The PDF gives approval to SC, so confirm whether admin needs it. |
| EQP-02 | C | Coach views centre equipment; requests additional, damaged or replacement items with quantity | ✅ | Same module, role = coach (`:72`); `submitEquipmentReport` `CrmContext.jsx:6103` | — |
| EQP-03 | SC | SC approves requests and edits quantities | ✅ | `reviewEquipmentRequest` `CrmContext.jsx:6155`; module `:452-465` | — |
| EQP-04 | C | Equipment photo upload | ✅ | `photoUrl` / `Camera` in the report form (`EquipmentManagementModule.jsx:185-186, 273`) | — |
| FDBK-01 | C | Coach session feedback form | 🟡 | "Complete session" highlights and notes `CoachPortalView.jsx:358-368` | These are parent-facing highlights, not internal coach feedback. Content is TBD. |
| FDBK-02 | P | Parent feedback (venue / program / admin / coach); coach-related feedback **moderated by SC** | ❌ | `addFeedback` `CrmContext.jsx:3496-3508` (`status: 'Published'`); form `ParentPortalView.jsx:326-339` | No category choice (fixed "Parent Review"). Always tied to the first child. No SC moderation (BR-30). **Bug:** the parent list reads `data.feedbacks` (`ParentPortalView.jsx:1871-1879`) but the data is written to `data.feedback`, so submitted feedback never appears. Only the Support portal and the orphan `FeedbackModule.jsx` read it. |
| FDBK-03 | C | Coach complaint box with department routing and acknowledgement | ❌ | `reportCoachIssue` (`CrmContext.jsx:6400`) is SC → coach, the opposite direction | — |
| FDBK-04 | P/A | Parent ticketing (raise, track, resolve) in an **Admin** tab | 🟡 | Tickets only in `support/SupportPortalView.jsx` (`createTicket`, `:27-60, 330`) | Parents cannot raise a ticket: "Contact Support" shows a hotline toast (`ParentPortalView.jsx:1388-1393`). There is no admin Tickets tab, although the PDF places tickets in Admin. |
| PRT-01 | P | Friendly, colourful, mobile-first UI | ✅ | Whole parent portal | Mouse glow and motivational modal add clutter (§3). |
| PRT-02 | P | Parent dashboard (optional profile and photo, program/venue, attended/absent, re-enrolment date, comp balance, brief feedback, quarterly progress & badges) | 🟡 | `ParentPortalView.jsx:735-1460` | Missing: **re-enrolment date**, **comp balance** and a badge summary. The package gauge defaults to 24 classes. Includes out-of-scope Fees & Payments tile (`:1380-1388`). |
| PRT-03 | P | Profiles of the child's coaches | 🟡 | "My Children" view lists assigned coach (`ParentPortalView.jsx:1540-1680`) | Name only. No coach bio, level or photo card. |
| PRT-04 | P | FAQ | ❌ | grep "FAQ": 0 hits | — |
| PLAT-01 | X | RBAC + field-level security for coach PII | 🟡 | `AccessManagementModule.jsx` (roles & permissions UI); role guard `App.jsx:57-79` | Client-side only. The permission list includes "Payments" (`:151`), which is out of scope. |
| PLAT-02 | X | Audit log (versions, access, data changes) | 🟡 | Settings Audit Log (`AcademySettings.jsx:337`, `logSettingsAudit` `CrmContext.jsx:4979`); Access › Activity History; attendance and comp histories | The logs are fragmented, editable in localStorage, and record no access events. |
| PLAT-03 | X | Confirmation dialogs on critical edits | 🟡 | Coach save (`CoachManagement.jsx:152`), brand palette, cancel schedule | Missing on attendance edits, mark as lost, comp allocation and leave final approval. |
| PLAT-04 | X | Scheduled jobs (lead ageing, lost, demo follow-ups, expiry alerts) | ❌ | Ageing is computed at render time only | Needs backend jobs (pg-boss per the architecture doc). |
| PLAT-05 | X | Public website / CMS | ❌ | — | Separate app (Next.js / Astro). |

⏸ Deferred / not scored: CURR-04 (lesson-plan builder), TRN-06 (jersey/badge orders), VAS-01 (sticker/medal orders), VAS-02 (store, books, coupons). None of them is present in the UI, which is correct. Add "coming soon" tiles only if the client wants them (BA §5.1 Q18).

---

## 3. Not in requirements: recommend REMOVE / HIDE

**Recommendation key:**
- **Remove:** delete from the bundle.
- **Hide (flag):** keep the code behind `FEATURE_PAYMENTS` / `FEATURE_EVENTS` flags (default off) for future phases.
- **Keep, confirm:** reasonable, but the client must confirm it.

### 3.1 Out of scope by v1.1 (payments / fees / revenue)

| # | Item | Where | Recommendation | Why |
|---|---|---|---|---|
| 1 | **Fees & Payments** admin module and sidebar group ("Students Class Packages", "Payments Features") | `Sidebar.jsx:174-180, 380`; `App.jsx:135-140`; `admin/FeesPaymentsModule.jsx` | **Hide (flag)** the "Payments Features / Payment Gateway & Tax Invoices" tab (`:415-423, 1126-1160`). **Move** "Students Class Packages" (activate, renew, remaining, expiry) to **People › Kids › Enrolment** and rename "Package" to "Enrolment". | Payments are out of scope, but enrolment activation and renewal are in scope and currently live inside this module. |
| 2 | "Online Payment Gateway & Tax Invoices – Coming Soon" with launch subscription | `FeesPaymentsModule.jsx:1126-1160` (`handleSubscribe :114`) | **Remove** | Deferred future phase. Should not be advertised. |
| 3 | `PaymentsBilling.jsx` (orphan) | `src/portals/admin/PaymentsBilling.jsx` | **Remove** | Dead code; payments are out of scope. |
| 4 | Parent **Fees & Payments** page, "Make Tuition Payment", receipts and invoices; sidebar item; Quick Hub tile | `Sidebar.jsx:425`; `ParentPortalView.jsx:1907-1960, 1380-1388`; pay modal `:300-323` | **Hide (flag)** | No online payment or invoices in v1.1. |
| 5 | Admin dashboard "Record Fee Collection" modal + `addPayment` | `AdminDashboard.jsx:313-335, 1581-1630` (unreachable) | **Remove** | Dead and out of scope. |
| 6 | **Fee Status** column (Paid / Pending / Unpaid dropdown) in the kids list; `feeStatus: 'Paid'` default | `StudentManagement.jsx:46-90, 198, 440, 625-660` | **Remove**. Replace with the optional `payment_note` on the enrolment (v1.1 §2). | Payments are tracked offline. |
| 7 | Parent cards "Lifetime Tuition", "Due ₹…", **"Send Reminder" → "SMS payment reminder dispatched"** | `ParentManagement.jsx:149-151, 300-312, 400-415` | **Remove** | No fee tracking, and SMS is not a required channel. |
| 8 | **Revenue Trend** chart and "revenue run-rate" subtitle | `ReportsAnalytics.jsx:61, 126`; `Charts.jsx:5-130` | **Remove** | Financials dashboard is out of scope. |
| 9 | `feeMonthly` on programs; fee structures / assignments (`createFeeStructure`, `assignStudentFee`) | `mockData.js:23-93`; `CrmContext.jsx:4059-4088` | **Hide (flag)** | Future payments phase. |
| 10 | "Monthly Fee Reminder" message template | `mockData.js:2291-2315` | **Remove** | Out of scope. |
| 11 | "Payments" permission module and "Compliance & fee lock" in Access Management | `AccessManagementModule.jsx:151, 1191` | **Remove** (re-add with the payments phase) | Out of scope. |

### 3.2 Not backed by any requirement

| # | Item | Where | Recommendation | Why |
|---|---|---|---|---|
| 12 | **Sports & Events / Competitions / Tournaments** ("Inter-Branch Championships", podiums, merit certificates, registration) | `admin/SportsEventsModule.jsx` (routed in `App.jsx:143-147`; legacy nav `Sidebar.jsx:381`); also rendered inside **Parent** (`ParentPortalView.jsx:564, 1686`) and **Coach** (`CoachPortalView.jsx:633, 2395`); dashboard "Performance" tile → `sports_events` (`AdminDashboard.jsx:1333`); `registerCompetition` `CrmContext.jsx:3510`; orphans `CompetitionsModule.jsx`, `CertificatesModule.jsx` | **Remove** from nav (hide the module behind `FEATURE_EVENTS`). Delete the two orphans. | Not in the PDF. It also puts an admin module inside the parent and coach portals. |
| 13 | **Customer Support portal** (role `support`: admissions pipeline, directory, tickets, call register, grievances, SLA reports) | `support/SupportPortalView.jsx`; `App.jsx:72, 261`; login role `SpartzenLoginPage.jsx:217` | **Remove the portal.** Move **Tickets** to an Admin tab and let parents raise tickets (FDBK-04). | The PDF defines 4 roles; tickets belong in Admin. The portal duplicates the enquiry pipeline. |
| 14 | **Brand & Identity palette** editor with colour validation, live preview and audit | Settings › Brand & Identity (`Sidebar.jsx:233`); `admin/BrandIdentityPaletteSection.jsx`; `services/brandPaletteService.js`; `updateBrandPalette` `CrmContext.jsx:5312` | **Remove** (brand colours are design tokens, not runtime settings) | Not required. Lets admin break the theme and accessibility contrast. |
| 15 | **Daily motivational modal** (shown once a day after login, quotes file) | `App.jsx:9, 270`; `components/common/DailyMotivationalModal.jsx`; `data/dailyMotivationalQuotes.js` | **Remove** | Not required. It is an interruption, especially for coaches on the field. |
| 16 | **Mouse floating glow** | `App.jsx:8, 210`; `components/common/MouseFloatingGlow.jsx` | **Remove** | Decoration with a constant rAF loop. Useless on mobile, costs performance. |
| 17 | **Live activity ticker** (orphan) | `components/common/LiveActivityTicker.jsx` | **Remove** | Dead code with sport-specific fake copy. |
| 18 | **"Spartan ranks"** (`rank: 'Little Spartan Recruit' / 'Junior Warrior'`, "New Spartan Recruit" badge, "…assigned coaches & ranks") | `AdminDashboard.jsx:288`; `StudentManagement.jsx:197`; `enrollmentService.js:510-517`; `CrmContext.jsx:931`; `ParentPortalView.jsx:531, 1630-1634` | **Remove** (use the badge / milestone model) | Not in the PDF; military tone for ages 1.5–9. |
| 19 | **Backup & Recovery** | Reports & Settings › Backup (`Sidebar.jsx:224`; `createBackup` / `restoreBackup` `CrmContext.jsx:4475-4516`) | **Remove** from the UI (backups are an ops and DB concern) | Not a business requirement. Restoring from localStorage is misleading. |
| 20 | Raw Data Export | Reports & Settings › Export | **Keep, confirm** | Useful for BI. Not explicitly requested. |
| 21 | Communication extras: two-way **Inbox** chat, Scheduled Messages, Message Reports, "SMS & push" wording | `CommunicationModule.jsx:532-538, 1083, 1545` | **Keep, confirm.** Re-label the channel as WhatsApp + in-portal. Hide Inbox until WhatsApp inbound exists. | The PDF asks for broadcast plus automated messages, not chat. |
| 22 | Admin **Evaluation Reviews** (admin approves or returns evaluations) | `Sidebar.jsx:157`; `App.jsx:121-124` | **Make view-only for admin** | Milestone and badge confirmation belongs to SC (PA-6, BR-29). |
| 23 | Admin **Coach Assignments** tab, coach pickers in schedule and demo forms | `ProgramsClassesModule.jsx:19`; `CoachAssignmentsPage.jsx`; `ClassSchedulesPage.jsx:1809-1826`; `DemoManagementModule.jsx:169-200` | **Remove** for admin (move to SC) | Violates BR-23. |
| 24 | Dashboard KPI "Demo Assigns" / "in progress" | `AdminDashboard.jsx:117-123, 621-642` | **Remove** | Not a BI metric, and it depends on admin assigning coaches. |
| 25 | Parent **"Apply Planned Leave"** (approved by coach) and "Approved Leaves / Pending Review" KPIs | `ParentAttendanceModule.jsx:1015-1160`; `applyStudentLeave` `CrmContext.jsx:2714` | **Replace** with the Break Request (COMP-08) | Kid leave is not in the PDF. Coaches do not approve parent requests. |
| 26 | Academy Analytics KPIs: Student Retention, Coach-to-Student Ratio, Parent NPS | `ReportsAnalytics.jsx:17-31, 70-100` | **Hide** (replace with the BI-01/02 set, §4) | Not BI requirements; NPS uses unmoderated feedback. |
| 27 | Academic **Terms** (Term 1 Monsoon / Term 2 / Term 3 "Spring Championship", "Summer Spartan Intensive Camp") | Settings › Academic Calendar; `mockData.js` | **Keep holidays only.** Confirm whether terms are needed. | Enrolment runs per child (start date + sessions), not per academic term. |
| 28 | Coach **time-tracker stopwatch** (pause/play, HH:MM:SS) | Coach dashboard `CoachPortalView.jsx:728-880`; orphan `CoachTimeTrackerCard.jsx` | **Keep, confirm.** Simplify to per-class check-in/out. | The PDF asks for per-class self-attendance, not time tracking. Useful later for earnings. |
| 29 | Super-coach "Report Faculty Issue" and "Operations Command" | `SuperCoachDashboardView.jsx:110-130, 245`; `reportCoachIssue` | **Keep, confirm** | Not in the PDF. It could become the complaint workflow. |
| 30 | Fake "Download Report" buttons (toasts only) and "Export Analytics Report" | `SuperCoachPortalView.jsx:1190-1240`; `ReportsAnalytics.jsx:47-49` | **Remove or implement** | They pretend to do something. |

### 3.3 Orphaned / dead code to delete

These files are not imported anywhere, so they ship in the codebase but are never reachable:
- `src/portals/admin/ProgramsClasses.jsx`
- `src/portals/admin/FeedbackModule.jsx` (it contains the hard-coded "98% would recommend" claim, `:77`)
- `src/portals/admin/PaymentsBilling.jsx`
- `src/portals/admin/CertificatesModule.jsx`
- `src/portals/admin/CompetitionsModule.jsx`
- `src/portals/admin/LeaveManagement.jsx`
- `src/portals/coach/CoachTimeTrackerCard.jsx`
- `src/components/common/TodaysClassesSection.jsx`
- `src/components/common/LiveActivityTicker.jsx`
- `src/components/common/AdmissionPipelineStepper.jsx`
- `src/components/common/Navbar.jsx`. This is the only notifications UI, so reuse its notification panel before deleting it.
- `src/components/common/FullLoginScreen.jsx`
- `src/portals/admin/programs/SportsProgramsPage.jsx`. **Wire this in** for CLS-03 instead of deleting it.

---

## 4. KPI / dashboard audit

**BI requirement set (AB2C-4, BI-01 and BI-02):**
- (i) enquiries by source
- (ii) demo requests and demos attended
- (iii) demo conversions
- (iv) live customers
- (v) enrolments ending within 2 weeks
- (vi) re-enrolments (marker / count)

All of these must be filterable by **location, age, centre and program**.

### 4.1 Admin Dashboard (`src/portals/admin/AdminDashboard.jsx`)

| Widget | Computation | Maps to BI? | Issue |
|---|---|---|---|
| **New Enquiries** + "+N today" (`:106-110, 575-596`) | `enquiries.length` | Partly (i), with no source split | Labelled "New" but shows **all-time total**. No source breakdown on the dashboard. |
| **New Demos** + "N scheduled" (`:112-115, 598-619`) | `demos.length` | (ii) demo requests | All-time total labelled "New". The "scheduled" count includes demos with no status. |
| **Demo Assigns** + "in progress" (`:117-123, 621-642`) | demos with any coach; "in progress" = `… || !d.completed` | ❌ none | Remove (§3 #24). The "in progress" filter matches almost every demo. |
| **Enrolled** + "+N today" (`:125-129, 644-668`) | `students.length` | Intended as (iv) live customers | **Wrong:** counts inactive and expired kids. It should count active enrolments with `endDate ≥ today`. |
| Today's Classes card (`:677-748`) | schedules for today | Operational, not BI | OK to keep. |
| Demo Performance: Completed / Cancelled (`:131-141, 750-865`) | status counts | (ii) demos attended | "Completed" vs "Attended" statuses are mixed. |
| Demo Performance: **"Conversion Rate … % Success"** (`:138-141, 818-830`) | `completed / totalDemos` | Claims (iii) | **Wrong formula.** This is the demo attendance rate. Conversion should be converted ÷ attended, using `enrollFromEnquiry` / `convertDemoToStudent` results. |
| Demo Performance: "Demo to Admission" (`:832-845`) | **no value**, only a link | (iii) | Empty KPI. |
| Academy Operations: Locations / Equipment & Kits (`:143-151, 866-946`) | counts | ❌ none | Keep as secondary. Not BI. |
| Enquiry Intake / Demo & Assessment / Admission & Enrollment cards (3 latest each) (`:948-1270`) | recent lists | — | "Enroll Student" opens a direct-create modal that **bypasses the funnel** (`:1179, 1389-1478`). Default program "Junior Football Champions" and rank "Little Spartan Recruit". |
| Student Engagement tiles (`:1271-1385`) | navigation | — | The "Performance" tile goes to Sports & Events (out of scope). |
| Header: Search, Notifications, Export, Live Calendar (`:355-568`) | toasts | — | Search, notification and export only show toasts (fake). |
| **Filters** | none | ❌ | No location / age / centre / program filter on the dashboard. |

**Required but missing on the admin dashboard:**
1. Enquiries by source (Website / WhatsApp / Instagram / Phone)
2. Active vs Inactive leads (14-day rule)
3. Lost leads (30-day rule)
4. Demos attended vs no-show
5. Correct conversion %
6. Live customers (active enrolments)
7. **Enrolments ending in the next 14 days**, with a list and a "Renew" action
8. **Re-enrolments this period**
9. Pending comp requests and pending break requests (AB2C-5b)
10. Global filters: location / centre, program, age group, date range

### 4.2 Admin: other KPI strips

| Page | KPIs | Issues |
|---|---|---|
| Enquiries (`EnquiryManagement.jsx:1040-1160`) | Total, Active (≤ 5 d), Stale (> 5 d), Demo Requested, Demo Attended, Converted, Lost ("no response 5 days"); chips All / New / … | Thresholds are wrong (14 d / 30 d). "Lost" is never automatic. No age filter. Rename Stale to Inactive. Add "Closed". |
| Academy Analytics (`ReportsAnalytics.jsx`) | Student Retention, Trial Conversion Rate, Coach-to-Student Ratio, Parent NPS, Revenue Trend, Attendance donut, Program distribution, Lead Source Breakdown | Only "Lead Source Breakdown" and "Trial Conversion" map to BI. Revenue is out of scope. Retention = active/total (mislabelled). NPS uses unmoderated feedback. No filters. |
| Fees & Payments › Packages (`FeesPaymentsModule.jsx:434-520`) | Active Packages, **20-Class Reminder**, Low classes, Completed (24/24) | Move to Enrolment. Replace "20-class reminder" with "**ending within 14 days**" based on end date (BR-13). Make the 24 classes / 3 months configurable per program. |

### 4.3 Super Coach Dashboard (`supercoach/SuperCoachDashboardView.jsx`, KPIs from `SuperCoachPortalView.jsx:243-276`)

| Widget | Computation | Maps to requirement? | Issue |
|---|---|---|---|
| Authorized Locations (`:41-63, 136-200`) | `assignedLocations.length` | — | Mock SC `assignedLocations` omits **KOLATHUR** (`mockData.js:2276-2286`). |
| Faculty & Coaches (`:64-86, 202-268`) | scoped coaches | SC-1 (master list) | Reassign and "Report Faculty Issue" actions (issue reporting is not in the PDF). |
| Class Schedule (today) (`:87-108, 270-338`) | today's sessions | SC-3 | OK. |
| Operations Command (`:110-130, 339-430`) | navigation tiles | — | No metric. |
| Operations Performance: Locations / Faculty / Today / **Equipment Health %** (`:501-605`) | `good / total` equipment | EQP | Shows 100 % when there is no equipment. |
| `attendanceRate: 92` (`SuperCoachPortalView.jsx:273`) | **hard-coded** | SC-5 | Hard-coded (currently not rendered). Remove or compute. |
| Reports tab: "Audit Reports 4 Available", "100 %", "Weekly Sync", Download buttons (`SuperCoachPortalView.jsx:1151-1290`) | **hard-coded / toast** | SC-5 | Fake. |

**Required but missing on the SC dashboard:**
- **Pending leave approvals** (initial)
- **Pending milestone, badge and evaluation confirmations**
- **Pending media approvals**
- **Pending equipment requests** (computed as `pendingEquipmentReports` but not shown)
- **Coaches on leave today / this week** with clashes in already-scheduled sessions
- Unassigned sessions
- Session attendance % and coaches-present % by date range (SC-5)
- Training completion / credits (SC-6)

### 4.4 Coach Dashboard (`coach/CoachPortalView.jsx:652-1528`)

| Widget | Computation | Maps to requirement? | Issue |
|---|---|---|---|
| Time Tracker (check-in/out, HH:MM:SS, pause/play) (`:728-880`) | live | CO-2 self-attendance | Over-built (§3 #28). |
| Coaching Performance: Schedules / Athletes / Makeups / **Rating** (`:884-1015`) | counts; rating `coachProfile.rating \|\| '4.9'` | CO-5 (partial); SC-2 (rating) | The **rating falls back to a hard-coded 4.9**. "Athletes" should be "Kids". |
| Today's Training Schedule (`:1045-1158`) | today's schedules | CO-1 | Venue is the hard-coded "Training Court A". |
| Assigned Batches / Athlete Roll Call / Replacement Sessions / Coach Operations tiles (`:1158-1525`) | counts and navigation | CO-2 | — |

**Required but missing on the coach dashboard:**
- Today's **demo kids** (on top, coloured)
- **Comp kids** joining today's classes
- **Kids on break** (greyed)
- Special-needs and out-of-age flags
- **Co-coaches**, including demo or trainee coach
- Lesson plan for today
- Level and credit progress bar (CO-9)
- Earnings to date (CO-5)
- Unacknowledged dossier documents (CO-3)
- Upcoming optional trainings with RSVP (CO-9)

### 4.5 Parent Dashboard (`parent/ParentPortalView.jsx:735-1460`)

| Widget | Computation | Maps to PA-2? | Issue |
|---|---|---|---|
| "This Quarter's Adventure" hero (`:743-835`) | static illustration | PA-1 | Decorative. |
| Learning Journey: Balance / Jumping / Throwing / Running % (`:839-935`) | `activeChild.evaluations.*` | PA-6 (quarterly progress) | Make sure only **SC-confirmed** values are shown. |
| Last Session Highlights (`:938-1040`) | last completed session | PA-2 brief feedback | OK. |
| Small Steps: Attendance %, Classes attended, Overall %, Milestones (`:1044-1104`) | computed | PA-2 attended/absent | Absent count is not shown explicitly. |
| Moments That Matter (`:1106-1135`) | placeholder | SC-8 media | No media feature. |
| Program & Package gauge (`:1137-1236`) | attended / `totalClasses \|\| 24` | PA-2 program/venue | **24 hard-coded default**. Rename to "Enrolment". |
| Upcoming Session (`:1238-1320`) | next schedule | PA-4 | Needs the session outline (CURR-05). |
| Parent Quick Hub: 8 tiles (`:1320-1400`) | navigation | — | Remove the "**Fees & Payments**" tile. "**Contact Support**" is a hotline toast; it should open ticket creation. "Apply Leave" should become "Request Break". |
| Good to Know (`:1400-1460`) | static | MSG-04 | Should be the live Updates feed. |

**Required but missing on the parent dashboard:**
- **Next re-enrolment / end date**
- **Comp balance**, with the Book Comp button locked at 0
- Badge progress summary (unlocked vs locked)
- Notifications panel
- Optional profile completion and child photo (BR-36)

---

## 5. Terminology & data mismatches with the real business

**Real catalogue:**
- **Little Spartans Multi-Sports**, with age groups Graspers (1.5–2.5), Movers (2.5–3.5), Gamers (3.5–5), Teamers (5–7) and Players (7–9)
- **Little Flippers** (Gymnastics)
- **Little Yogis** (Yoga)
- **The Art of Falling** (Judo)
- Centres: **KK Nagar, Kilpauk, Anna Nagar, Mahalingapuram, Kolathur**

| # | Prototype value | Where | Should be |
|---|---|---|---|
| 1 | Program master: "Foundational Movement" (3–5), **"Football"** (5–12), **"Basketball"** (7–14), **"Athletics"** (6–14), with `feeMonthly` | `mockData.js:23-93` | The 4 real programs. Multi-Sports is split into the 5 age groups (or one program with 5 age-group levels). Remove fees. |
| 2 | Program names used in students, coaches, centres and forms: "Junior Football Champions", "Basketball Rising Stars", "Spartan Athletics & Sprinting", "Spartan Gymnastics & Agility", "Spartan Martial Arts & Karate", "Little Cubs Multi-Sport" | `mockData.js:179, 400-1040, 1137, 1369, 1407, 2401-2493`; `AcademySettings.jsx:125`; `AdminDashboard.jsx:285, 306`; `CrmContext.jsx:5073`; `Charts.jsx:231` | Real program names. Gymnastics → **Little Flippers**; Martial Arts / Karate → **The Art of Falling (Judo)**; Multi-Sport → **Little Spartans Multi-Sports**. Remove football, basketball and athletics. |
| 3 | Mock students' `program` counts: Athletics 28, Foundational Movement 7, Junior Football Champions 5, … | `mockData.js` | Re-seed with real programs. Child ages should fall within **1.5–9 years**; current defaults are 5–7 (`AdminDashboard.jsx:58` `'7'`; `EnquiryManagement.jsx:140` `'6'`). |
| 4 | Parent "Programs" pages: Football, Basketball, **Cricket**, Athletics, Multi-Sport, **After School Program** (ages 5–15) | `ParentProgramsModule.jsx:186-360` | The 4 real programs, using the PA-5 structure (overview, philosophy, structure, technical notes). "After School Program" sounds like B2B, which is out of scope. |
| 5 | Age-group labels "Ages 3 – 5", "Age 5 – 14 Years", batch default "5 - 10 Yrs" | `mockData.js`; `ParentProgramsModule.jsx:191-346`; `TrainingBatchesPage.jsx:109` | Graspers / Movers / Gamers / Teamers / Players with years in decimals (1.5–2.5 …). The age band drives the out-of-age flag and comp eligibility. |
| 6 | Batch codes "LE - B1", "FB - B1" | `mockData.js` (classes, students, coaches) | Codes per centre + program + age group, e.g. "KKN-MS-GAM-SAT-09". Confirm with the client. |
| 7 | Centre names in UPPERCASE ("KK NAGAR") | `mockData.js:18, 2379-2516`; `AttendanceCompensationModule.jsx:398` (hard-coded list) | Display "KK Nagar", "Anna Nagar", etc. Keep the IDs separate. Remove the hard-coded centre arrays and use the centre master. |
| 8 | Super coach scope lacks **Kolathur** | `mockData.js:2276-2286` | All 5 centres (or confirm per-region SCs). |
| 9 | Centre facilities "Main Turf Ground, Training Court A, Practice Arena B, Warm-up Studio"; venue "Training Court A" | `AcademySettings.jsx:124`; `SuperCoachPortalView.jsx:164, 178, 397, 1525, 1595, 1811` | Real venue / space details, with an indoor/outdoor flag (CLS-01). |
| 10 | Coach specialisations "Football", "Movement & Athletics"; certifications "NIS Certified Athletics Specialist", "AIFF Level C, BFI Level 1"; roles "Senior Coach" | `mockData.js:255-400`; `CoachManagementModule.jsx:416, 1356, 1762` | Program-based skills (Multi-Sports / Gymnastics / Yoga / Judo). Coach roles per session: **Coach 1/2/3, Demo, Training**. Levels **Trainee → L0 → L1…**. |
| 11 | "Spartan" military vocabulary: Recruit, Junior Warrior, Athletes, Squad, "Spartan Athletes", "Endurance Warrior" badge | §3 #18; `childDevelopmentService.js:302`; `ParentPortalView.jsx:1545` | Kid-friendly terms from the PDF: **Kids / Children**, badges, milestones. |
| 12 | Mixed terms: "Kids" vs "Students" vs "Athletes"; "Trial" vs "Demo"; "Makeup" vs "Compensation"; "Package" vs "Enrolment"; "Stale" vs "Inactive"; "Admission" vs "Conversion" | throughout (e.g. `EnquiryManagement.jsx` "Interested - Trial Requested", `ParentAttendanceModule.jsx` "Makeup Credits") | Use one glossary: **Lead, Demo, Converted, Enrolment, Re-enrolment, Comp class, Break, Kid**. |
| 13 | Product names "ZenConnect" (26×), "Spartzen" (5×), "Little Spartans **Sports Academy**", tagline "Empowering Young Champions Through Sports & Discipline" | `SpartzenLoginPage.jsx`; `App.jsx:216` watermark; `mockData.js:13-14` | Confirm the brand. The PDF says "Little Spartans". |
| 14 | Package model "24 classes / 3 months", "20-class reminder", comp "valid 30 days" | `packageService.js:8-10`; `compensationService.js:38` | Sessions and end date per enrolment (entered at "Mark as Enrolled"). Comps are valid until the enrolment end date. |
| 15 | Fake contact defaults "+91 98765 43210", "Operations Lead", hotline "+91 98400 12345" | `AcademySettings.jsx:119-120`; `ParentPortalView.jsx:1392`; `mockData.js:15` | Real centre manager contacts, or empty fields. |
| 16 | Holidays and terms: "Term 3 (Spring Championship)", "Summer Spartan Intensive Camp" | `mockData.js` academic calendar | Real holidays only. Confirm whether terms and camps exist. |
| 17 | Demo / sample passwords (`Spartan2026`, `admin123`, `password`, `${role}123`) shown or accepted | `SpartzenLoginPage.jsx:184-195` | Remove. Use OTP or an activation link. |

---

## 6. Prioritised frontend action list

> Per `CLAUDE.md`, every business rule below (comp ≥24 h, same age group, within enrolment; break >2 consecutive sessions plus end-date extension; lead 14 d / 30 d; only SC assigns coaches; coaches on leave unschedulable) must live in **backend domain services with unit tests**. The frontend checks listed here are for display and early feedback only. New logic must not be added to `CrmContext.jsx`.

### P0: fix before any client demo (wrong rules, scope, privacy)

1. **Remove or hide the out-of-scope payments UI:**
   - the Fees & Payments gateway tab
   - parent Fees & Payments page and tile
   - the Fee Status column
   - Lifetime Tuition / Due / SMS reminder
   - the Revenue chart
   - the fee template
   - the Payments permission

   **Move** package activate/renew into **People › Kids › Enrolment** as "Mark as Enrolled" (program, batch, start date, number of sessions, optional payment note) and "Renew enrolment" (§3.1).
2. **Lock coach assignment for admin** (BR-23):
   - remove the Coach Assignments tab, the coach pickers in admin schedule/demo forms and the replacement drawer for admin
   - give SC recurrence (daily/weekly/monthly) and Coach 1/2/3 / Demo / Training role tags (CLS-04, SESS-05)
3. **Lead ageing rules:** Active < 14 days and Inactive ≥ 14 days (rename Stale). Lost when there is no response for 30 days, at any pre-conversion stage, with the Lost check placed before the demo checks. Add the **Closed** state. Fix all UI copy and filter labels (LEAD-02/03/04).
4. **Fix the parent data leak:** remove the fallback to another child's journey in `ProgramsAchievementsModule.jsx:113-124`. Remove the hard-coded badge statuses (PROG-02/03).
5. **Admin attendance edit:** add a confirmation dialog with a reason, and log every change (old → new, who, when) (SESS-04, BR-14).
6. **Leave exclusion in scheduling:** filter or disable coaches with approved leave in every coach picker (admin, SC create, SC reassign). Warn about existing sessions on leave dates (SESS-06).
7. **Remove features that are not requested:** Competitions / Sports & Events (in admin, parent and coach), the Support portal (move tickets to Admin), the Brand palette editor, the Daily motivational modal, the mouse glow, Spartan ranks, Backup & Recovery and the fake report buttons. Delete the 12 orphan files (wire in `SportsProgramsPage`) (§3).
8. **Replace mock data with the real catalogue:** 4 programs, 5 Multi-Sports age groups, 5 centres in title case, SC covering all centres, kid ages 1.5–9 (§5).
9. **Fix the wrong KPIs:**
   - "New Enquiries" / "New Demos" show all-time totals
   - "Enrolled" should be live enrolments
   - "Conversion Rate" should be converted ÷ attended
   - remove "Demo Assigns"
   - remove hard-coded 4.9 ratings, `attendanceRate: 92`, "100 %" and "4 Available"
   - fix the 24-class defaults (§4)
10. **Notifications:** mount a notification panel (reuse the `Navbar.jsx` panel) in all portals. The records are created today but never shown (MSG-01).

### P1: core in-scope flows still missing (Phase 1 MVP)

11. **Demo on coach sheet:** demo kids at the top, tagged "Demo" in a distinct colour. The coach marks present/absent, which updates the lead to Demo Attended / No-show (DEMO-05/06).
12. **Comp engine:**
    - a credit ledger (+1 per absence, −1 per booking)
    - a parent session picker limited to same-age-group sessions at any centre, ≥ 24 h ahead and ≤ enrolment end date, with capacity
    - Book button locked at 0 credits or past the end date
    - admin confirm
    - comp kids merged into the target sheet with a "Comp" flag
    - remove the 30-day expiry

    (COMP-01/02/05/06; BR-15 to BR-20)
13. **Break request:**
    - parent selects ≥ 3 consecutive sessions (validated) and sees an info-only pricing table
    - admin approves with a "fee collected" note, or creates the break manually
    - rows are greyed and locked for coach and admin
    - the end date is extended by the frozen sessions

    This replaces parent "Apply Planned Leave" (COMP-08/09/10).
14. **Kid flags:** special-needs (restricted visibility) and out-of-age-band (computed) chips in the kids list, coach sheet and kid profile. Add the re-enrolment colour/keyword per renewal count (CUST-04/05).
15. **BI dashboard** with global filters (centre/location, program, age group, date range):
    - enquiries by source
    - Active / Inactive / Lost leads
    - demo requests, attended and conversion %
    - live customers
    - **enrolments ending in 14 days** (list + Renew)
    - re-enrolments
    - pending comp and break requests

    (BI-01/02)
16. **Program master UI:** route `SportsProgramsPage` with name, age group (min/max in years), duration and sessions. Add indoor/outdoor, space details and venue manager contact to centres. Remove the fake form defaults (CLS-01/03).
17. **Parent feedback:**
    - category (venue / program / admin / coach)
    - selected child
    - status "Pending SC review" → SC moderation queue → coach sees it only after "OK"
    - fix the `feedbacks` / `feedback` key bug

    (FDBK-02, BR-30)
18. **Parent tickets in Admin:** parent "Raise ticket" form plus an Admin › Tickets tab (raise, track, resolve) (FDBK-04).
19. **Parent dashboard additions:** next re-enrolment date, comp balance, badge summary. Rename "Package" to "Enrolment" (PRT-02, SESS-11).
20. **Message templates:** demo confirmation, attended, absent, welcome, comp confirmed, break confirmed, cancellation, holiday, reschedule. Show a preview of where each would be sent through WhatsApp. Re-label "SMS" as WhatsApp + in-portal. Broadcast holidays and reschedules (MSG-02/05).
21. **Coach rating entry by SC** (scale TBD), shown to the coach (COACH-03).
22. **Lead UX:**
    - "Call on priority" badge and sort for new Website leads
    - "Send booking link" action
    - conversion task list for attended demos

    (LEAD-06, DEMO-02/09)
23. **Auth placeholders:** remove the demo passwords and the plain-text temp password display. Design the OTP / activation-link screens (CUST-02).

### P2: Phase 2 and polish

24. **Session media:** coach upload → SC approval queue → parent gallery that is view-only, with no download, disabled context menu, watermark and a consent check (CURR-07, BR-28).
25. **MOBAK:** request → admin confirm (fee offline) → assign → coach results → SC confirm → parent PDF (PROG-06).
26. **Training:** setup, calendar, RSVP, credits → levels, coach level progress bar (TRN-01 to TRN-04).
27. **Lesson plans:**
    - weekly upload
    - quarterly focus sport
    - session outline 1–2 weeks ahead (parent sees the next session)
    - monthly review

    (CURR-01/02/05/06)
28. **Coach self-service:**
    - dossier with acknowledgement and reminder pop-up
    - personal documents
    - earnings view
    - complaint box with department routing
    - session feedback form

    (COACH-05/06/07, FDBK-01/03)
29. **Coach sheet extras:** co-coaches with demo or trainee indication. Consolidated cross-centre data with a date range (SESS-08/09).
30. **FAQ page** and coach profile cards for parents (PRT-03/04).
31. **Terminology:** one glossary pass (Kid, Demo, Comp, Break, Enrolment) and confirm the brand name (ZenConnect / Spartzen vs Little Spartans).
32. **Engineering clean-up** that supports the above:
    - split `CrmContext.jsx` per module
    - add URL routing so deep links work for tickets and records
    - lazy-load portals
    - add a feature-flag module for `FEATURE_PAYMENTS` / `FEATURE_EVENTS` / `FEATURE_B2B`


---

## Update: Module 0 (Identity) on branch `feat/identity`

New app (`web/` + `server/`), not the legacy prototype. Covers: staff invite and accept (single-use link), password reset,
parent WhatsApp-OTP sign-in (replaces the guessable "child name + birth year" password, BA §5.3), TOTP 2FA mandatory for
admin and super coach, forced scroll-to-accept Terms / Do's & Don'ts (CUST-06 without the invoice step, BR-10),
audit log, suspend/reactivate, last-admin protection. Requirements: PLAT-01, PLAT-02, PLAT-03 (partial), CUST-06, CUST-02 (secure variant).
Not yet: parent consent per purpose (DPDP), delivery of OTP/invite by WhatsApp/email (Module 7).


---

## Update: Module 1 (Batches, sessions, holidays) on branch `feat/batches-sessions`

| ID | Status | Evidence |
|---|---|---|
| CLS-02 Sessions / batches (day, timing, batch size, program) | ✅ Implemented | `server/src/modules/scheduling/*`, Classes > Batches, Calendar |
| CLS-01 Centres: delete blocked while batches use them | ✅ Implemented | S-09, `catalogue-delete-rules.test.ts` |
| CLS-04 Admin cannot assign coaches | ✅ Kept | no coach assignment in admin routes; `coach_assignment:write` is super coach only |
| MSG-02 Class events (cancel, reschedule, holiday) | 🟡 Partial | recorded in `domain_events` and shown in the calendar; WhatsApp/in-app sending is Module 7 |
| SESS-01 Remaining sessions and end date per child | ❌ Module 3 | needs enrolments |

Open client questions: Q1 (do holidays or academy cancellations give comp credits; `compCreditGranted` is stored per cancelled session),
Q2 (overlapping batches at one centre are allowed), Q3 (real timetable per centre), Q4 (automatic WhatsApp for holidays).
