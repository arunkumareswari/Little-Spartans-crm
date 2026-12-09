# Admin portal: backend and wiring plan

The frontend is the base (co-developer repo, `upstream/main`). The backend adapts to it: wiring changes where a screen gets its data, not how it looks. Rules: `CLAUDE.md` and `docs/engineering/`.

**Fees & Payments (Class Packages, Payment Features) is on hold**: payments are out of scope (`requirements/04_scope_change_v1.1.md`).

The admin sidebar has 39 pages: 2 on hold, Parents dropped, 36 in scope.

## Phases

| Phase | Pages | Count | Backend today | Waiting on |
|---|---|---|---|---|
| Done | Programs (with Academy Locations), Training Batches | 2 | done | |
| 1 | Class Schedule, Center Management, Academic Calendar | 3 | sessions, holidays, centres exist | |
| 2 | Enquiries, Demo | 2 | leads, demos exist | |
| 3 | Kids, Coaches (Parents not needed: owner decision) | 2 | exist; earlier wiring to be merged into the new pages | |
| 4 | Kids Attendance, Coach Attendance, Leave Requests, Compensation Classes | 4 | exist | |
| 5 | Location Inventory, Condition Reports | 2 | equipment exists | |
| 6 | Dashboard | 1 | none (reads phases 1 to 5) | |
| 7 | Access Management (5), Terms & Conditions, Settings Audit Log | 7 | tables only | |
| 8 | Communication (7) | 7 | none | WhatsApp provider account and approved templates |
| 9 | Academy Analytics, Raw Data Export, Backup & Recovery, Academy Settings, Brand & Identity | 5 | none | owner: which are really needed (backup is a server job in the design) |
| 10 | Enrollment Requests | 1 | none | owner: requests come from the Parent portal, not yet built |

## Every phase, per page (Definition of Done)

1. List the page's fields and actions; map each to a requirement ID. Anything not in the requirements is flagged to the owner.
2. Migration, repository, service with a test per rule, route with Zod in and out and `requirePermission`.
3. Integration test: allowed role, each denied role, anonymous, main errors, audit row.
4. Wire the unchanged page; loading, empty and error states in the existing style.
5. Admin changes to attendance, enrolment, comp or breaks: confirmation dialog and audit entry.
6. `tsc`, tests and `vite build` pass. Owner checks the page in the browser, including phone width.

## Open points from the finished pages

- 2026-12-05: the 28 admin pages were opened in a headless browser at 1440 px and 390 px (no errors or failed API calls). Save, delete and approve actions were not clicked through.
- 2026-12-05 (later): the main save, delete and approve actions were clicked through on a separate test database. Fixed: reactivating a never-activated account left it Active without a password; coach specializations were a dummy list; the batch age group did not follow the program.
- Open: the enquiry form's Preferred Batch is not saved (no column for it).
- The batch waiting list is not in the requirements (owner approved it on the Training Batches step).
- Changes from these two pages record a fixed reason text; the screens have no field to type one.
- Coaches are assigned by the Super Coach only (CLS-04), so the batch form cannot change the lead coach.
- Cover images are stored in the database until file storage exists.

## Phase 1: Class Schedule (wired; owner chose coach assignment by Super Coach only, extra classes built, attachment held)

Rules (`server/src/modules/scheduling/class-plan.service.ts`): CS-01 extra classes only from today on; CS-02 only for an active batch; CS-03 never on a holiday or over another class of the batch; CS-04 only a started class can be completed.

Not available yet: file attachment; replacement history list and revoke (assign the original coach again); coach leave is not marked in the replacement drawer (the server refuses it on save). A Super Coach can set coaches but cannot change classes.

## Phase 1: Center Management and Academic Calendar (wired)

Terms list is empty: the screen has no way to create terms and there is no backend for them. The form's "programs" of a centre are set on each program instead. An added holiday applies to all centres, and the Admin confirms how many classes it cancels. Rows of Academy Settings other than these two tabs are not wired.

## Phase 2: Enquiries and Demo (wired)

The earlier wiring was merged into the new pages. Stale and lost limits follow the server rule L-05 (14 and 30 days); the new screens said 5 days (owner to confirm). The "Demo Requests" card and tab count 0: a demo has no "requested" state in the backend. Fixed while wiring: two entries of the floating (+) menu referred to names that did not exist.

## Phase 3: Kids and Coaches (wired)

The earlier wiring was merged into the new pages, and the new student profile page reads enrolments, attendance and make-up bookings from the API. No backend: profile comments (shown until the page is left), performance evaluations, items, address, school name. Pending and Paid stay empty (payments on hold).

## Phase 4: Attendance and Compensation (wired; owner decisions of 2026-12-04)

Attendance approval and make-up slots were built because the new screens need them; student leave is on hold until the Parent portal sends requests (its tab is empty). Admin screens only: the Super Coach and coach views keep their earlier data. Slots have no coach (the form has none) and no attendance marking. A slot request is a kid with an unspent credit. The register and coach calendar show the last 46 days and the next two weeks. The Admin's own marks are approved at once.

## Phase 5: Location Inventory and Condition Reports (wired)

The Admin, coach and Super Coach all use `common/EquipmentManagementModule` on the API. Requests are approved by the Super Coach only (EQP-03), so the Admin can only mark them fulfilled. The history tab lists stock changes of items still in the inventory. The image is a web link, not an upload.

## Phase 6: Dashboard (wired)

Counts and lists come from the phase 1 to 5 data. Recent Activities uses `GET /settings/recent-activity` (`audit:read`; not in the requirements, owner to confirm). "Enroll Student" opens the Kids page, because the short form lacks date of birth, batch and consent. No notifications or payments yet, so the bell shows no count. Attendance and coach register cover the last 46 days.

## Phase 7: Access Management, Terms & Conditions, Settings Audit Log (wired; owner decisions of 2026-12-05)

- Accounts: invite link, no passwords set or seen by the Admin. New page `/accept-invite` and `/reset-password` (the new UI had none). Delete suspends. Only the role can be edited (not name, email, mobile). Parent accounts come from enrolment.
- Location access is read-only (coach locations come from Super Coach assignments, next 30 days).
- Roles & Permissions shows the server permissions, view only; Delete and Export columns have no server permission and stay empty; the Super Admin card became Super Coach.
- Terms: draft on the server, publishing creates TERMS and PARENT_DOS_DONTS versions. **Acceptance is not enforced** (`requiresAcceptance=false`): no screen can collect it yet, so BR-10 / CUST-06 is open until the Parent portal shows it.
- Audit log lists who did what and why; old and new values are not sent.

## Phase 9: Analytics, Data Export, Backup, Academy Settings, Brand (wired; owner decisions of 2026-12-05)

- Phase 8 (Communication) is on hold.
- Analytics: BI-01/BI-02 counts only partly (no split by location or age, no enrolments-ending list: the screen has no place for them). "Student Retention" is enrolled children over all children. NPS stays empty (no feedback yet); revenue stays zero (payments on hold).
- Export (not in the requirements): students, parents, coaches, enquiries, demos, attendance; fees and payments on hold. Admin only, audited, formula-safe. "This year" means the calendar year.
- Backup: not built. The screen says so; backup stays a server job.
- Academy profile and brand colours (not in the requirements) are saved on the server. Other portals do not read the profile yet.

Earlier wired versions of the screens are on the `backend-wiring` branch, for reference.

## Coach portal: plan (owner decision of 2026-12-06: build the four pages with a backend, hold the rest)

The coach portal is one large view (`src/portals/coach/CoachPortalView.jsx`) that reads the mock `CrmContext`. A coach sees only their own data (`coach_assignment:read`, `attendance:mark`, `coach_attendance:self`, `leave:request`, `equipment_request:create`).

| Phase | Menu page | Backend today | Notes |
|---|---|---|---|
| C1 | My Batches (and the dashboard counts) | `GET /coach-assignments` (own sessions), `GET /sessions/:id/roster` | A coach has no `schedule:read`, so batches and kids come from assignments and rosters |
| C2 | Attendance & Leave: student register, own check-in and check-out | `PUT /attendance/batch`, `POST /coach-attendance/check-in`, `/check-out` | Coach marks are submitted for approval (Phase 4 of the Admin work) |
| C3 | Attendance & Leave: leave requests | `/coach-leaves` | |
| C4 | Equipment Check | `/equipment-requests` | Only the Super Coach approves (EQP-03) |
| C5 | My Profile | `GET /coaches/:id` (self, masked) | |
| C6 | Evaluations (skills tab, History, Returned) | `/evaluation-skills`, `/evaluations`, `/evaluations/my-performance` | Quarterly, as the screen has it; the LLD describes a per-session grid (flagged) |
| C7 | Evaluations > Badges, Milestones, Submissions; Super Coach > Child Development review | `/badges`, `/milestones`, `/children/:id/achievements`, `/achievements` | Submissions the Super Coach verifies (the LLD has per-session flags; flagged). No catalogue screen exists |
| Held | Announcements | none | WhatsApp details are not in the requirements |

### Coach portal: result

Wired to the API and click-tested as a coach on an isolated database:

- **My Batches** (C1) and **Dashboard** (today's classes, athletes, time tracker).
- **Attendance & Leave** (C2, C3): student roll call (saved as Pending Admin Approval, then locked), check-in and check-out per class (server rules CA-02/03/04, errors shown as toasts), leave apply, correct and resubmit, withdraw (`/coach-leaves`).
- **Equipment Check** (C4): own centre's stock, damage/shortage requests, own requests. A new item name must already be in the Admin's equipment list.
- **My Profile** (C5): profile, leave overview, Apply Coach Leave.

Updated 2026-12-17. Built since the first pass: Mark Completed, roster age and parent, coach rating, equipment check confirm, check-in and check-out photo (CA-06, CA-07), quarterly evaluations (EV-01 to EV-09; Module 8 slice 1).

Open points:

- Evaluations: the Observations (radar) tab is live (Module 8, slice 3); the parent portal Programs & Achievements is live (slice 4); the parent's other tabs are still sample data. Badges and milestones are live but nothing creates them from a screen (API and a dev import job only).
- Dashboard (2026-12-07): all four figures are live and follow the period dropdown (This Month, Last Month, This Quarter). Attendance: own check-ins against classes due. Session Completion: classes due (dated before today, or already completed) that were marked completed; cancelled, holiday and moved classes do not count. Evaluation Submission and Athlete Progress (average confirmed stars as a percentage) use the quarter of the period. Owner to confirm these definitions. Each shows "—" when there is nothing to count.
- Faculty Circulars are empty (Announcements held for the WhatsApp provider).
- The camera "Admin-authorized exception" cannot be verified by the server: the reason, approver name and notes are kept as text.
- Held: Announcements.

### Coach portal: co-developer redesign merged (2026-12-07)

Merged upstream `main` (8 commits): new My Classes overview, My Profile page, Demo Attendance tab, dashboard KPI cards. Wired to the API:

- **Demo Attendance**: the coach's own demos (`GET /demos`, D-10); A/P marks them through `POST /demos/:id/mark`. Shows booked and already marked demos. It used to keep marks in the browser only (`localStorage`).
- **My Classes**:
  - Batches, week grid and upcoming sessions come from the coach's assignments. The week grid uses the local date (it used the UTC date) and lists a class only on its date (it also repeated it on every matching weekday). Upcoming shows classes from today on (it showed the first three loaded, which were past ones).
  - Athletes per batch count the roster.
  - "Court / Location Allocation" groups classes by centre: the academy has no courts on record. The made-up "Court 1" and "Main Arena" were removed.
  - "Session Notes" opens the Mark Completed form (highlights and notes) for the latest finished class. The old schedule list that had Mark Completed was removed in the redesign.
- **My Profile**:
  - Name, contact, specialization, certification, qualifications, experience, rating, centre and status come from the coach record. "Classes / Week" counts this week, and Today's Schedule lists today only.
  - Removed made-up values: "Head Coach", "B.P.Ed", "NIS Certified", "5+ Years", "4.9", "KK NAGAR", the sample bio, and "Star Coach" and the other sample achievements.
  - Not on record, flagged:
    - Bio: the About Me card shows the skills, read-only.
    - Emergency contact: shown as "—".
    - Documents: the upload was browser-only and was removed.
  - Two-factor shows the account's real setting, read-only. The toggle only changed the screen.
- **Dashboard**: Attendance (Today) counts children marked present today out of the children on today's class rosters (it read sample records).
- Not wired:
  - "Add Session" in Quick Actions only opens the schedule view: coaches cannot create classes.
  - "Create Makeup" opens the compensation view as before.

### Super Coach portal: coach leave review (2026-12-07)

- The Leave Management tab and the Attendance > Coach Leave Requests view now use `GET /coach-leaves` and `POST /coach-leaves/:id/review` (LV-03: Recommend sends it to the Admin; Return and Reject need a comment).
- The request list names the real reviewer and decider (`scByName`, `adminByName`, new on the API); it showed "Super Coach" and "Admin".
- The Recommend form no longer starts with a made-up note ("Coaching roster and replacement covered"). An empty note is sent as no comment, not as a stock sentence.
- Leave requests carry no centre, so the screen's location filter is not applied; the server decides who sees which.
- The tab's pending count reads the API.
- Still sample data: the Coaches tab's "on leave" badge (`CoachManagementModule`).

### Super Coach portal: equipment (2026-12-08)

- The Equipment tab reads and writes the API like the Admin's: Location Inventory, stock edits and removal (`equipment:master`), history, and the request list.
- Review: the form's Approved and Rejected call `POST /equipment-requests/:id/review` (EQP-03) with the notes. "Reviewed (Pending Procurement)" and "Fulfilled" have no server state; choosing them shows a warning. The Fulfill button shows a warning too: the Admin fulfils.
- Add Equipment works only for item types already in the Admin's equipment list, and an edit cannot rename an item or change its category (`master:write` is the Admin's).
- The tab shows every centre. It used to filter by `currentUser.assignedLocations`, which falls back to four hard-coded names; the server has no per-Super-Coach location scope.

### Super Coach portal: attendance (2026-12-08)

All five Attendance views read the API; none of them writes.

- **Coach Calendar / Coach Register** (`common/CoachAttendanceCalendar`): the Admin's data (`GET /coach-attendance`, coaches, centres, leave), every centre and coach.
- **Student Attendance** (`admin/AttendanceManagement`, `portalRole="super_coach"`): `useAttendanceApi(…, { viewOnly: true })`. The Super Coach has no `customer:list`, so the kid list (with parent contacts) is not read; the students come from the marks. Approve, return and edit show a warning: the Admin does them.
- `GET /attendance` now gives each kid's `ageMonths` and `gender` (never the date of birth), so the register shows a real age instead of its "5 yrs" fallback.
- **Overview** (`SuperCoachAttendanceOverview`): centres from the server instead of five hard-coded names; the date starts at today, not 2026-11-22; enrolled counts are the batches' active enrolments; a batch counts as "missing" only when it had a class that day; the audit list is the ten latest marks instead of two sample entries. Leave and Compensation columns stay 0: marks are Present or Absent only.
- **Student Progression**: average attendance rate (Present / (Present + Absent), last six weeks), register compliance today (classes that have started and were not cancelled, with at least one mark), each kid's attendance rate and latest confirmed evaluation rating (`overall`), instead of 94.2%, 100%, "100%" and "4.8 / 5.0". "Zero missed attendance submissions today" now shows the real count.
- The six-week window is the attendance screens' `/sessions` limit (62 days).

### Super Coach portal: dashboard (2026-12-08)

- `useSuperCoachPortalApi` feeds the portal's `data`: active centres (with active enrolments and coaches), active coaches (centre from their assignments in the next four weeks, latest Super Coach rating), this month's classes with their coaches, evaluations, equipment and coach check-ins. Programs and the other sample lists still come from `CrmContext`.
- "Authorized Locations" and every location list are the server's active centres; the four hard-coded names are gone.
- Student counts are active enrolments per centre (the Super Coach has no `customer:list`). The unused `attendanceRate: 92` KPI is removed.
- Evaluation Review card: Pending = SUBMITTED, Completed = CONFIRMED, Avg Score = mean `overall` of confirmed ones.
- The class pop-up shows real check-in and check-out times. Its Check-in / Check-out buttons only show a warning: the Super Coach has no `coach_attendance:self`, a coach checks in from the Coach portal.
- The "+" (create class) and "Reassign" buttons open the Class & Schedule tab, which is on the API; the old modals wrote to sample data.
- Coach rows show "–★" when the coach has no rating yet and "No class yet" when they have no assignment.
- "Report Faculty Issue" saves to `POST /coach-issues` (new, see `modules/04_coaches.md`). The Admin lists and resolves them under Attendance Management > Faculty Issues (new tab and sidebar item, not in the co-developer's design).

### Super Coach portal: coaches (2026-12-08)

`CoachManagementModule` gets the portal's server data (`data` prop); without it (no other caller today) it keeps the sample.
- Every coach, with status from the server (Active, On Leave, Inactive = LEFT) and "On Leave" also when an approved leave covers today. New joins: joined in the last 60 days.
- Batches and programs: the coach's assignments in the next four weeks. Filters list only these (no sample batch, program or specialization names).
- Total Sessions / Attendance Rate: this month's classes of the coach that have started, and the share they checked in to. "Recent Coaching Sessions" lists the last five of them instead of two sample rows.
- Rating and the observation note: the coach's latest Super Coach rating; "—" and "No observation note yet." when there is none. Avg Rating counts rated coaches only.
- Pending Reviews: the coach's SUBMITTED evaluations.
- Date of birth and address are not given to the Super Coach (BR-26): "Not shared with Super Coach". Other empty fields show "—" instead of made-up values.
- Add Coach, Edit and Activate/Deactivate show a warning: `coach:write` is the Admin's.
- The history tab is empty: `GET /coaches/:id/audit` needs `audit:read`, which the Super Coach does not have. Documents have no backend and show "Pending Upload".
- Still static: the "Coach Alerts & Updates" pop-up text.

### Super Coach portal: locations (2026-12-08)

- Every active centre from the server, with its address and courts (`centers.courts`).
- Enrolled Athletes: active enrolments of the centre's batches (was the sample student list).
- Coaches: coaches assigned at that centre in the next four weeks (a coach working at two centres counts at both; was only their first centre).
- Equipment Types: item types stocked there. Active Schedules: this month's classes there that are not cancelled.
- "Inspect Operations" no longer falls back to the made-up "KK NAGAR" when no centre is chosen.

### Super Coach portal: inspect operations (2026-12-08)

`SuperCoachInspectOperations` gets the portal's server data plus the attendance API (view only).
- Overview / Classes: this month's classes at the centre; a dated class matches its own date only (it used to match every class on the same weekday). Venue shows "—" instead of "Main Court" (sessions carry no venue).
- Students: KPI = active enrolments of the centre's batches; the list is the kids seen in the last six weeks of marks (no kid list for the Super Coach), without parent names.
- Attendance: marks of the chosen day; "Not marked" = kids enrolled in batches that had a class that day, minus the marked ones. Coach check-ins of that day.
- Courts: the centre's court names; capacity and maintenance are not recorded ("—"), status "Listed" (was "16 athletes", "Available", "Operational").
- Equipment: the centre's stock (total, available, damaged, condition).
- Compensation: counts from `GET /compensations/summary` (new, `comp:summary`, no kid named). The credit, booking and slot lists stay Admin-only.

### Super Coach portal: reports (2026-12-08)

`SuperCoachReportsModule` gets the portal's server data plus the attendance API (view only).
- The period picker now filters: This Week (Monday to Sunday), This Month (calendar month), Custom Date (that day). It used to change nothing. Classes are loaded for this month (plus this week), marks for the last six weeks, so a custom date outside those shows no data.
- Compliance Rate and the chart's Compliance %: classes in the period that have started and have at least one mark (register compliance). They were approved-present % and a flat 100%. "—" when no class has started.
- Location Performance: enrolled students are active enrolments; Coach Performance Audit: every centre of the coach, "Classes Conducted" = classes in the period they checked in to; Equipment: the stock with its real counts; Student Progress Ledger: kids seen in the marks.
- Still static labels: "4 Available", "Weekly Sync", "This Week Summary".

## Removed: browser-side mock accounts (2026-12-08, owner decision)
Sign-in, accounts and passwords live only on the server (Argon2id, sessions, links). Removed from the web app:
`src/services/authIdentityService.js` (accounts kept in localStorage with fake password hashes), the fake `hashPassword` /
`verifyPassword` in `passwordService.js`, the unused account functions in `CrmContext` (`createAccount`, `updateAccount`,
`resetAccountPassword`, `toggleAccountStatus`, `deleteAccount`; Access Management uses the API), the demo accounts'
password hashes with plain-text passwords in comments (`mockData.js`, `CrmContext.jsx`), the default coach password in the
offline `addCoach`, and the unused `FullLoginScreen.jsx` (pre-filled password). The old localStorage key
`little_spartans_shared_user_identities_v1` is deleted on start. No screen text changed. Kept: the password-strength meter
and the temporary-password generator in Access Management (display only; the API sends links, never passwords).
Still mock, parent side (deferred): `generateParentPassword` / `tempPasswordDisplay` in the parent enrolment mock.

## Achievement queue: badge illustration (2026-12-08)
`GET /achievements` items now carry `item.iconType` (badge or milestone), so Evaluation Review draws each submission
with its own illustration (`DynamicBadgeIcon iconType`) instead of the default star. No screen text changed.

## Browser storage: nothing personal on disk (2026-12-09)
- The signed-in user (name, email, phone, role) is no longer written to localStorage. On every load the app asks
  `GET /auth/me`; until it answers nothing is drawn (no login-page flash). 401 shows the login page; other errors
  (429, 5xx, network) are retried up to three times first. A refresh stays on the same screen and does not reopen the
  welcome quote.
- The sample/working data blob (`little_spartans_crm_v6_clean`, which also collected account emails), lead activity
  and automation logs, and the kid-journey ID registry (kids' names, parents' phones) now live in memory for the open
  tab only (`src/services/memoryStore.js`). Edits to sample data therefore no longer survive a refresh; real records
  come from the API.
- The welcome-quote "seen today" flag is keyed by user id instead of email.
- On start and on sign-out every old key that held personal data is removed (`purgeStoredPersonalData`). Sign-out
  revokes the server session and reloads the page, so no in-memory data or API query cache of that user remains.
- Still in localStorage (no personal data): current portal/screen/sub-tab, sidebar pinned, brand palette, daily-quote
  cache and rotation, parent onboarding flags.
- Tests: `src/context/storage.test.jsx` (Vitest) and `e2e/admin.spec.js` (Playwright, also in CI).

## Deep links under React StrictMode (2026-12-09)
`CrmContext` reset the screen to the dashboard whenever the portal changed, using a "first mount" flag. React
StrictMode (development builds) runs effects twice on mount, so every deep link (`/?view=people`) and every refresh
in development landed on the dashboard. The effect now compares with the previous portal, so only a real portal switch
opens the dashboard. Found by the CI e2e job, which had built a development bundle because the job set `NODE_ENV=test`;
the job now builds the production bundle. Tests: `src/context/navigation.test.jsx`, `e2e/admin.spec.js`.
