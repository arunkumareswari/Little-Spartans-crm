# Page inventory of the old ZenConnect UI (read-only analysis)

Source: `src/` at commit 3ad992a. Frozen-UI rule (CLAUDE.md): pages stay as they look; only their data source changes.
Scope reference: `docs/requirements/04_scope_change_v1.1.md` (payments, fees, invoices, B2B/schools, competitions = OUT; the old UI still shows them, leave them unwired).

## 1. How the app is routed
- No router library. `src/App.jsx` picks the portal from `currentPortal` and, for admin, the module from `currentView` (`renderAdminView()` switch). Sub-tabs come from `activeSubTab`.
- Portals: `admin` (12 modules, sidebar groups in `components/common/Sidebar.jsx`), `super_coach`, `coach`, `parent`, `support`. Each non-admin portal is ONE big view file that switches on `currentView`/`activeTab`.
- Role guard in `App.jsx` (lines ~57-80) maps `currentUser.role` to a portal on the client only. Must move to the server (CLAUDE.md: RBAC server-side).
- State: `src/context/CrmContext.jsx` (7,864 lines) holds one `data` object, persisted to localStorage. All pages call `useCrm()`.
- Persisted UI keys: `little_spartans_crm_v6_clean` (whole `data`), `little_spartans_auth_user`, `little_spartans_is_logged_in`, `little_spartans_current_portal`, `little_spartans_current_view`, `little_spartans_active_subtab`.
- Services in `src/services/` are mostly pure helpers over `data` (not API clients). Some header comments already sketch `/api/v1/...` paths (attendance, compensation).
- No `fetch`/axios anywhere: the app has zero real API calls today.

## 2. Data sources (names only)
**Files:** `src/data/mockData.js` (`initialAcademyData`), `src/data/termsAndPoliciesContent.js` (`TERMS_AND_CONDITIONS_DOC`, `PARENT_DOS_AND_DONTS_DOC`), `src/data/dailyMotivationalQuotes.js` (`WEEKDAY_MOTIVATIONAL_QUOTES`, `getDailyMotivationalQuote`).

**`data` slices (from `initialAcademyData`):**
academy, classes, coaches, students, enquiries, demos, payments, competitions, leaveRequests, coachLeaveRequests, feedback, certificates, supportTickets, followups, announcements, conversations, broadcasts, scheduledMessages, feeStructures, studentFeeAssignments, compensationRequests, compensationSlots, studentLeaveRequests, compensationHistory, coachCompensationClasses, coachReplacements, backups, termsAcceptances, classSchedules, attendanceRecords, coachAttendanceRecords, notifications, superCoaches, equipment, equipmentReports, messageTemplates, userAccounts, locations, academicCalendar, settingsAuditLogs, termsDocument, dosDontsDocument, evaluations.
Also used but NOT in `mockData.js`: `data.programs` (created at runtime in CrmContext, read by `Charts.jsx`, `StudentManagement.jsx`).

**Services (`src/services/`, helper logic over `data`):** attendanceService, attendanceStorageService, brandPaletteService (own localStorage `little_spartans_brand_palette`), childDevelopmentService, coachAttendanceService, coachLeaveService, compensationService, demoService, enquiryFunnelService (own localStorage `little_spartans_lead_automation_logs`, `little_spartans_enquiry_activities_*`), enrollmentService, equipmentService, locationService, packageService, passwordService, scheduleService.

**Centres:** derived from `data.academy.centers` + `data.locations` via `locationService.getCommonLocations` (good: already data, not a hard-coded list).

## 3. Pages
Legend: in scope? Y = in scope, N = OUT (scope v1.1), ? = not in requirements, needs owner decision.
Slice lists come from a code scan of `data.X` / `useCrm()` destructuring in the file named.

### 3a. Auth and gates
| Portal | Page (file) | Area | Reads / writes | In scope? |
|---|---|---|---|---|
| all | Login (`components/auth/SpartzenLoginPage.jsx`) | Auth | coaches, superCoaches, userAccounts; passwordService; sets `little_spartans_auth_user` | Y (replace with API login, see sec. 6) |
| all | Forgot password (inside SpartzenLoginPage) | Auth | userAccounts | Y |
| all | Login modal / full login (`common/LoginModal.jsx`, `common/FullLoginScreen.jsx`) | Auth | coaches, superCoaches, userAccounts | Y (check if still used; `App.jsx` only mounts `LoginModal`) |
| parent | First-time Terms modal (`components/auth/FirstTimeTermsModal.jsx`) | Legal / consent | termsAcceptances, termsDocument, dosDontsDocument | Y |
| all | Daily motivational modal (`common/DailyMotivationalModal.jsx`) | Misc | `dailyMotivationalQuotes.js`, localStorage | ? (cosmetic, keep static) |

### 3b. Admin portal (`src/portals/admin/`)
| Portal | Page (file) | Area | Reads / writes | In scope? |
|---|---|---|---|---|
| admin | Dashboard (`AdminDashboard.jsx`) | Reports | academy, coaches, students, enquiries, demos, classSchedules, equipment, locations; demoService | Y (needs aggregate API last) |
| admin | Enquiries (`EnquiryManagement.jsx`) | Leads | classes, students, enquiries, demos; enrollmentService, demoService, enquiryFunnelService (+localStorage) | Y |
| admin | Demo (`DemoManagementModule.jsx`) | Demos | classes, coaches, students, enquiries, demos, locations; demoService | Y |
| admin | Kids (`StudentManagement.jsx`) | Kids | coaches, students, attendanceRecords, programs; enrollmentService | Y |
| admin | Parents (`ParentManagement.jsx`) | Kids / Parents | students, userAccounts (shows parent passwords) | Y |
| admin | Coaches (`CoachManagement.jsx`) | Coaches | coaches (includes sensitive ID/bank fields) | Y |
| admin | People wrapper (`PeopleManagementModule.jsx`) | Kids/Parents/Coaches | coaches, students | Y (tab shell only) |
| admin | Create Batch (`programs/TrainingBatchesPage.jsx`) | Batches | classes, coaches, students | Y |
| admin | Class Schedule (`programs/ClassSchedulesPage.jsx`) | Batches / Schedule | academy, classes, coaches, students, coachLeaveRequests, coachReplacements, classSchedules, locations; scheduleService, coachLeaveService | Y |
| admin | Sports programs (`programs/SportsProgramsPage.jsx`) | Programs | classes, students | Y |
| admin | Coach assignments (`programs/CoachAssignmentsPage.jsx`) | Coaches / Batches | classes, coaches, classSchedules | Y (rule: only super coach assigns) |
| admin | Programs and classes (legacy: `ProgramsClasses.jsx`, `ProgramsClassesModule.jsx`) | Programs | academy, classes, coaches | Y (shell; check if dead code) |
| admin | Evaluation Reviews (`../supercoach/EvaluationReviewModule.jsx`) | Evaluations | classes, students, locations, evaluations | Y |
| admin | Attendance overview (`AttendanceCompensationModule.jsx`) | Attendance | classes, coaches, students, leave and compensation slices; compensationService | Y |
| admin | Location attendance (same module) | Attendance | same | Y |
| admin | Kids attendance (`AttendanceManagement.jsx`) | Attendance | classes, students, attendanceRecords; attendanceService | Y |
| admin | Coach attendance (`CoachAttendanceRegister.jsx` -> `common/CoachAttendanceCalendar.jsx`) | Attendance / Coaches | academy, coaches, coachLeaveRequests, coachAttendanceRecords; coachAttendanceService | Y |
| admin | Leave requests (`AdminLeaveManagementTab.jsx`, `LeaveManagement.jsx`, `common/CoachLeaveRequestsManager.jsx`) | Coaches / Leave | coachLeaveRequests, studentLeaveRequests; coachLeaveService | Y |
| admin | Compensation classes (`StudentCompensationManager.jsx`, `AdminCompensationSlotManager.jsx`) | Comp & Breaks | classes, coaches, students, compensationRequests, compensationSlots, compensationHistory, classSchedules, attendanceRecords; compensationService | Y |
| admin | Students Class Packages (`FeesPaymentsModule.jsx`) | Fees/Payments | students, attendanceRecords; packageService | N (fees) |
| admin | Payments Features / gateway (`FeesPaymentsModule.jsx`, `PaymentsBilling.jsx`) | Fees/Payments | students, payments, feeStructures, studentFeeAssignments | N |
| admin | Equipment inventory (`../common/EquipmentManagementModule.jsx`) | Equipment | academy, coaches, equipment, equipmentReports, locations; equipmentService | Y |
| admin | Equipment condition reports (same module) | Equipment | equipment, equipmentReports | Y |
| admin | Access overview (`AccessManagementModule.jsx`) | Settings / Users | coaches, superCoaches, userAccounts, settingsAuditLogs; passwordService | Y |
| admin | Accounts directory (same) | Settings / Users | userAccounts | Y |
| admin | Location access (same) | Settings / Users | userAccounts, locations | Y |
| admin | Roles and permissions (same) | Settings / RBAC | userAccounts | Y (must become data-driven RBAC) |
| admin | Activity history (same) | Settings / Audit | settingsAuditLogs | Y |
| admin | Inbox (`CommunicationModule.jsx`) | Messages | conversations, students | Y |
| admin | Announcements | Messages | announcements | Y |
| admin | Broadcasts | Messages | broadcasts, students, locations | Y |
| admin | Templates | Messages | messageTemplates | Y |
| admin | Sent messages | Messages | broadcasts / conversations | Y |
| admin | Scheduled messages | Messages | scheduledMessages | Y |
| admin | Message reports | Messages / Reports | broadcasts | Y |
| admin | Feedback (`FeedbackModule.jsx`; routed from `feedback`) | Messages | coaches, students, feedback | Y |
| admin | Competitions (`SportsEventsModule.jsx`, `CompetitionsModule.jsx`) | Competitions | students, competitions | N |
| admin | Certificates (`CertificatesModule.jsx`; quarterly PDF stays in scope) | Reports / Kids | students, certificates | Y |
| admin | Academy analytics (`ReportsSettingsModule.jsx`, `ReportsAnalytics.jsx`) | Reports | coaches, students, enquiries, demos, feedback, locations; enquiryFunnelService; also payments, studentFeeAssignments | Y (strip fee/payment widgets) |
| admin | Raw data export (same) | Reports | students, enquiries, demos, attendanceRecords, backups | Y |
| admin | Backup and recovery (same) | Reports / Settings | backups | Y (replace with server backups, ops task) |
| admin | Academy settings (`AcademySettings.jsx`) | Settings | academy, locations, academicCalendar, settingsAuditLogs | Y |
| admin | Brand and identity (`BrandIdentityPaletteSection.jsx`) | Settings | brandPaletteService (own localStorage) | ? (not in requirements) |
| admin | Center management (`AcademySettings.jsx`, tab centers) | Settings / Centres | academy, locations | Y |
| admin | Academic calendar (same, tab calendar) | Settings / Holidays | academicCalendar | Y |
| admin | Terms and conditions (`TermsManagementModule.jsx`) | Settings / Legal | termsDocument, dosDontsDocument, termsAcceptances | Y |
| admin | Settings audit log (same) | Settings / Audit | settingsAuditLogs | Y |

### 3c. Super coach portal (`SuperCoachPortalView.jsx` + `src/portals/supercoach/`)
| Portal | Page (file) | Area | Reads / writes | In scope? |
|---|---|---|---|---|
| super_coach | Dashboard (`SuperCoachDashboardView.jsx`) | Reports | coaches, students, locations | Y |
| super_coach | Multi-location hub (tab `locations`) | Centres | locations, coaches, students | Y |
| super_coach | Coach management (`CoachManagementModule.jsx`) | Coaches | classes, coaches, coachLeaveRequests, locations, evaluations | Y (hide Aadhaar/PAN/bank) |
| super_coach | Leave management (tab `leaves`) | Coaches / Leave | coachLeaveRequests | Y |
| super_coach | Equipment (tab `equipment`) | Equipment | equipment, equipmentReports | Y |
| super_coach | Class and schedules (tab `schedules`) | Batches / Schedule | classSchedules; scheduleService | Y (coach assignment owner) |
| super_coach | Attendance and progress (`SuperCoachAttendanceOverview.jsx`) | Attendance | classes, coaches, students, compensationHistory, attendanceRecords | Y |
| super_coach | Reports and analytics (tab `reports`) | Reports | coaches, students | Y |
| super_coach | Evaluation review (`EvaluationReviewModule.jsx`) | Evaluations | classes, students, locations, evaluations | Y |

### 3d. Coach portal (`CoachPortalView.jsx` + `coach/`)
| Portal | Page (file) | Area | Reads / writes | In scope? |
|---|---|---|---|---|
| coach | Dashboard (view `dashboard`; `CoachTimeTrackerCard.jsx`) | Attendance | classSchedules, coachAttendanceRecords; coachAttendanceService | Y |
| coach | My batches / schedule (view `batches`) | Batches | classes, classSchedules, locations | Y |
| coach | Students (view `students`) | Kids | students | Y |
| coach | Attendance and leave (view `attendance`, `leaves`) | Attendance / Leave | attendanceRecords, coachLeaveRequests; attendanceService | Y |
| coach | Evaluations (`ChildEvaluationModule.jsx`) | Evaluations | classes, coaches, students, evaluations; childDevelopmentService | Y |
| coach | Compensation (view `compensation`) | Comp & Breaks | compensationRequests, coachCompensationClasses | Y |
| coach | Competitions (view `competitions`) | Competitions | competitions | N |
| coach | Equipment check (view `equipment`) | Equipment | equipment | Y |
| coach | Profile, performance, announcements (view `workspace`) | Coaches / Messages | coaches, announcements | Y |

### 3e. Parent portal (`ParentPortalView.jsx` + `parent/`)
| Portal | Page (file) | Area | Reads / writes | In scope? |
|---|---|---|---|---|
| parent | Dashboard | Kids | classes, students, classSchedules, announcements | Y |
| parent | My children (view `children`) | Kids | students | Y |
| parent | Classes / schedule (view `classes`) | Batches | classSchedules; scheduleService | Y |
| parent | Programs (`ParentProgramsModule.jsx`) | Programs | students, classSchedules | Y |
| parent | Achievements (`ProgramsAchievementsModule.jsx`) | Kids progress | students; childDevelopmentService | Y |
| parent | Attendance, leave, compensation (`ParentAttendanceModule.jsx`) | Attendance / Comp & Breaks | students, compensationRequests, compensationSlots, studentLeaveRequests, attendanceRecords; compensationService | Y |
| parent | Announcements (view `communication`) | Messages | announcements | Y |
| parent | Feedback and suggestions (view `feedback`) | Messages | feedback | Y |
| parent | Fees and payments (view `fees_payments`) | Fees/Payments | payments, packageService | N |
| parent | Competitions (view `competitions`) | Competitions | competitions | N |

### 3f. Support portal (`SupportPortalView.jsx`)
| Portal | Page (file) | Area | Reads / writes | In scope? |
|---|---|---|---|---|
| support | Dashboard | Reports | enquiries, supportTickets | ? |
| support | Enquiries | Leads | enquiries | ? |
| support | Directory | Kids / Parents | enquiries | ? |
| support | Tickets | Support | supportTickets | ? |
| support | Communication | Messages | announcements | ? |
| support | Follow-ups | Leads | followups | ? |
| support | Feedback | Messages | feedback | ? |
| support | Reports | Reports | enquiries, feedback | ? |

The Support role is not one of the four portals named in CLAUDE.md (Admin, Super Coach, Coach, Parent). Ask the owner before building it.

## 4. Mock data to remove once a page is wired
| Source | Still used by (pages) | Remove when |
|---|---|---|
| `mockData.js` -> `academy`, `locations`, `academicCalendar` | AdminDashboard, AcademySettings, ClassSchedulesPage, coach/super coach views, every `locationService` caller | centres, programs, holidays API done |
| `classes` (programs/batches) | TrainingBatchesPage, ClassSchedulesPage, SportsProgramsPage, CoachAssignmentsPage, AttendanceManagement, Enquiry/Demo, Parent, Coach | batches API |
| `classSchedules` | ClassSchedulesPage, TodaysClassesSection, Coach, Parent, SuperCoach | sessions API |
| `students` | ~25 pages (all portals, Charts, Pipeline stepper) | kids/enrolments API (biggest dependency) |
| `userAccounts`, `coaches`, `superCoaches` | Login pages, AccessManagement, ParentManagement, coach pages | auth + users API |
| `enquiries`, `followups` | EnquiryManagement, DemoManagement, Dashboard, Reports, Support | leads API |
| `demos` | DemoManagementModule, EnquiryManagement, Dashboard, AdmissionPipelineStepper | demos API |
| `attendanceRecords`, `coachAttendanceRecords` | AttendanceManagement, SuperCoachAttendanceOverview, Coach, Parent, Reports | attendance API |
| `studentLeaveRequests`, `compensationRequests`, `compensationSlots`, `compensationHistory`, `coachCompensationClasses` | AttendanceCompensationModule, StudentCompensationManager, AdminCompensationSlotManager, Parent, Coach | comp and breaks API |
| `coachLeaveRequests`, `coachReplacements` | AdminLeaveManagementTab, CoachLeaveRequestsManager, ClassSchedulesPage, Coach, SuperCoach | coach leave API |
| `evaluations` | ChildEvaluationModule, EvaluationReviewModule, supercoach CoachManagement | evaluations API |
| `equipment`, `equipmentReports` | EquipmentManagementModule, AdminDashboard, SuperCoach | equipment API |
| `announcements`, `conversations`, `broadcasts`, `scheduledMessages`, `messageTemplates`, `notifications` | CommunicationModule, Navbar, Parent, Coach, Support | messages/WhatsApp module |
| `feedback`, `certificates`, `supportTickets` | FeedbackModule, CertificatesModule, Support, Parent | later modules |
| `termsDocument`, `dosDontsDocument`, `termsAcceptances`, `termsAndPoliciesContent.js` | FirstTimeTermsModal, TermsManagementModule | legal documents API (exists in `server/` of the other repo) |
| `settingsAuditLogs`, `backups` | AccessManagement, AcademySettings, ReportsSettings | audit API |
| `payments`, `feeStructures`, `studentFeeAssignments`, `competitions`, `leaveRequests` | Fees pages, Charts, Reports, Parent, Coach | NOT wired: out of scope. Delete from UI only if the owner asks |
| `localStorage` keys (`little_spartans_crm_v6_clean`, auth/portal/view keys) | CrmContext | last, after all slices are on the API (auth keys go with login) |
| `brandPaletteService`, `enquiryFunnelService` localStorage | BrandIdentityPaletteSection, EnquiryManagement | brand: decide; funnel logs: with leads API |

## 5. Suggested order (dependency order)
1. **Login and auth** (`SpartzenLoginPage`, Terms modal, session in place of `little_spartans_auth_user`): every page needs a real user and role first.
2. **Centres, programs, batches, holidays** (`AcademySettings`, `TrainingBatchesPage`, `SportsProgramsPage`, `ClassSchedulesPage`): all other pages filter by centre/batch/session.
3. **Users and roles** (`AccessManagementModule`, `CoachManagement`, `ParentManagement`): needed before kids and assignments.
4. **Kids, parents, enrolments** (`StudentManagement`, parent `children`): `students` is the most shared slice.
5. **Leads** (`EnquiryManagement`, then Support enquiries/follow-ups if kept): lead rules (14/30 days) are backend rules.
6. **Demos** (`DemoManagementModule`): depends on leads and sessions.
7. **Attendance** (`AttendanceManagement`, coach dashboard, parent attendance): depends on sessions and enrolments.
8. **Comp and breaks** (`StudentCompensationManager`, parent attendance module): depends on attendance and enrolment dates (rules in sec. 3 of CLAUDE.md).
9. **Coaches, coach leave, coach attendance, coach assignment** (super coach pages): depends on sessions; rule: only super coach assigns.
10. **Evaluations** (`ChildEvaluationModule`, `EvaluationReviewModule`), **equipment**, **certificates**.
11. **Messages** (`CommunicationModule`, announcements, feedback): needs WhatsApp adapter and domain events.
12. **Dashboards and reports** (`AdminDashboard`, `ReportsSettingsModule`, super coach reports): last, they only aggregate.
13. Remove `CrmContext` localStorage persistence once nothing reads `data`.
Do not wire: Fees & Payments (admin, parent), Competitions (admin, coach, parent), `payments`/`feeStructures` widgets inside Reports and Charts.

## 6. Demo credentials in code (values not printed)
| File:line | What |
|---|---|
| `src/components/auth/SpartzenLoginPage.jsx:192-203` | `acceptedDemoPasswords` array, hard-coded demo passwords present (incl. `${role}123` pattern at line 202) |
| `src/components/auth/SpartzenLoginPage.jsx:208-209` | two more hard-coded demo passwords present in the check |
| `src/components/auth/SpartzenLoginPage.jsx:106-175` | fallback "role alias" matching: any input containing admin, director, coach, etc. logs in, with hard-coded demo accounts (admin, supercoach, coach, parent emails at lines 122, 139, 156, 171) |
| `src/context/CrmContext.jsx:367, 389, 415` | hard-coded `passwordHash` values with the plain password in a trailing comment |
| `src/data/mockData.js:2327, 2342, 2357, 2373` | `passwordHash` for four seeded `userAccounts` (sha256, unsalted) |
| `src/context/CrmContext.jsx:317, 939, 1813, 3526` | parent passwords generated from phone number (`generateParentPassword`), guessable |
| `src/portals/admin/ParentManagement.jsx:333` | parent password shown on screen to admin |
| `src/services/enrollmentService.js:341-440` | temporary passwords created and returned client-side |
| `src/services/passwordService.js:8-20` | password policy is client-side only (min 8, good rule, but server must enforce) |

## 7. Notes for the next step
- `CrmContext.jsx` is 7.8k lines: do not extend it. Each migrated page gets `src/services/<feature>.js` (API) plus TanStack Query; the page reads from the query, not from `data`.
- The new backend (other repo, `Little-Spartans-crm/server`) already has: identity/MFA/OTP, centres, programs, batches, sessions, holidays, kids/enrolments, legal documents, audit. These map to steps 1, 2, 4 and the Terms modal above.
- Slice lists in sec. 3 come from a regex scan, so a page may use a slice indirectly through a service. Re-check each page when it is picked up.
