# Old UI page inventory and data sources

Read-only map of every page of the old UI (`src/portals/*`) and where its data comes from, so pages can be wired to
the real API one at a time. The UI design is frozen: wiring changes the data source only, never the look.
Snapshot of `main` at 979b386 (10 Dec 2026); replaces the earlier version written at 3ad992a. Line numbers can drift.

**Legend.** *Wired*: **yes** = reads/writes through `src/services/*` → `/api/v1` (via `src/features/*` hooks) and
not through mock state; **partly** = some panels use the API, others still read `useCrm()` state or local
service helpers; **no** = mock state only. *Backend*: the `server/src/modules/<name>` that serves the area, or
**none**. *Scope*: per `docs/requirements/04_scope_change_v1.1.md` (fees, payments, invoices, schools,
competitions are OUT) and the standing decisions (Parent portal deferred; admin People = Kids and Coaches only).

## 1. Routing

- `src/App.jsx` picks a portal by `currentPortal` (from `CrmContext`): `admin`, `super_coach`, `coach`, `parent`,
  `support`. Not signed in → `SpartzenLoginPage` (`authApi.js`, real `/auth`).
- Admin: `switch (currentView)` (App.jsx ~130-205) maps view keys to one module each; modules switch tabs with
  `activeSubTab` from `CrmContext`.
- Coach / Super Coach / Parent / Support: one `*PortalView.jsx` each, switching on `currentView` / `activeTab`.

## 2. Pages

### Admin portal

| Page (file) | Area | Reads / writes | Wired | Backend | Scope |
|---|---|---|---|---|---|
| `AdminDashboard.jsx` | Dashboard | `useDashboardApi`; local `demoService`, `attendanceService` over `data.enquiries, demos, attendanceRecords, classSchedules, coachLeaveRequests, compensationRequests, programEnrollments, notifications` | partly | reports (`/analytics`), leads | in |
| `EnquiryManagement.jsx` | Leads | `useEnquiryApi` (leads, activities, convert); local `enquiryFunnelService`, `enrollmentService`, `demoService` | partly | leads | in |
| `DemoManagementModule.jsx` | Demos | `useEnquiryApi` (demos, convert); `data.coaches` | partly | leads (`/demos`), coaches | in |
| `PeopleManagementModule.jsx` | Kids / Coaches shell | `kids`, `coaches` services (counts) | yes | kids, coaches | in |
| `StudentManagement.jsx` | Kids | `useKidsApi`; `data.attendanceRecords`; `enrollmentService` | partly | kids | in |
| `StudentProfileView.jsx` | Kids | `useKidProfileApi`; local `attendanceService` | partly | kids, attendance | in |
| `CoachManagement.jsx` | Coaches | `useCoachesApi`, `masterData` | yes | coaches, centers | in |
| `ProgramsClassesModule.jsx` | Programs shell | `data.programEnrollmentRequests` (count) | partly | programs | in |
| `programs/SportsProgramsPage.jsx` | Programs | `useProgramsPageApi`; `programCatalogService` | partly | programs | in |
| `programs/TrainingBatchesPage.jsx` | Batches | `useBatchesPageApi` | yes | scheduling (`/batches`) | in |
| `programs/ClassSchedulesPage.jsx` | Batches / Schedules | `useSchedulePageApi`; local `scheduleService`, `coachLeaveService` | partly | scheduling (`/sessions`, `/class-plan`, `/holidays`) | in |
| `programs/EnrollmentRequestsPage.jsx` | Kids (parent enrol requests) | `data.programEnrollmentRequests, programEnrollments`; approve/reject in state | no | none | deferred (parent flow) |
| `supercoach/EvaluationReviewModule.jsx` | Evaluations | `evaluations`, `achievements` services; `data.locations` | partly | evaluations, achievements, observations | in |
| `AttendanceCompensationModule.jsx` | Attendance / Comp & Breaks shell | `data.students, compensationRequests, coachCompensationClasses`; `compensationService`; update* actions in state | partly | attendance, compensation | in |
| `AttendanceManagement.jsx` | Attendance (kids) | `useAttendanceApi`; local `attendanceService`, `programCatalogService` | partly | attendance | in |
| `common/CoachAttendanceCalendar.jsx` | Attendance (coaches) | `useCoachRegisterApi`; local `coachAttendanceService`, `coachLeaveService`; `data.academy` | partly | coach-attendance, leave | in |
| `common/CoachLeaveRequestsManager.jsx` | Coach leave | `useCoachLeaveApi` (API in every routed mode); state fallback | yes | leave | in |
| `AdminLeaveManagementTab.jsx` | Kid leave + coach leave | coach leave via API; kid leave `data.studentLeaveRequests`, `reviewStudentLeave` | partly | leave (coach); kid leave: none | in |
| `AdminCompensationSlotManager.jsx` | Comp & Breaks (slots) | `useCompensationSlotApi` | yes | scheduling (`/compensation-slots`) | in |
| `StudentCompensationManager.jsx` | Comp & Breaks (kids) | `data.compensationRequests, compensationHistory`; `compensationService` | no | compensation (`/compensation-credits`, `/compensations`) | in |
| coach compensation tab (inside `AttendanceCompensationModule.jsx`) | Comp & Breaks (coaches) | `data.coachCompensationClasses`, `createCoachCompensation` | no | none (NOT VERIFIED) | in? |
| `AdminFacultyIssuesTab.jsx` | Coaches (issues) | `useCoachIssuesApi` | yes | coach-issues | in |
| `FeesPaymentsModule.jsx` | Fees / packages | `data.students`; `packageService`; package actions in state | no | none | **OUT** |
| `SportsEventsModule.jsx` | Competitions / certificates | static | no | none | **OUT** |
| `CommunicationModule.jsx` | Messages | `data.conversations, broadcasts, announcements, messageTemplates, scheduledMessages` | no | none | in (Communication on hold) |
| `AccessManagementModule.jsx` | Users / access | `useAccessApi`; `passwordService` (policy helper) | yes | identity (`/users`, `/auth`), settings | in |
| `ReportsSettingsModule.jsx` + `ReportsAnalytics.jsx` | Reports / export | `reports`, `masterData` services | yes | reports, audit | in |
| `AcademySettings.jsx` | Settings (academy, centres, calendar, audit) | `useCenterCalendarApi`, `useAcademyProfileApi`, `useSettingsAuditApi`; `data.academy, programs` | partly | settings, centers, scheduling (holidays), audit | in |
| `BrandIdentityPaletteSection.jsx` | Settings (brand) | `useBrandApi`; `brandPaletteService` (localStorage) | partly | settings (`/brand-palette`) | in |
| `TermsManagementModule.jsx` | Settings (T&C) | `useTermsApi` | yes | legal | in |
| `common/EquipmentManagementModule.jsx` | Equipment | `useEquipmentModuleApi`; `equipmentService` helpers | yes | equipment | in |

### Coach portal (`CoachPortalView.jsx`)

| Page (file) | Area | Reads / writes | Wired | Backend | Scope |
|---|---|---|---|---|---|
| `CoachPortalView.jsx` (dashboard, check-in, compensation views) | Dashboard / Attendance | `useCoachPortalApi`, `useCoachClockApi`, `useCoachRegisterApi`, evaluations/classPlan/assignments/coachAttendance/attendance services; state `checkInCoach, saveBatchAttendance, updateCoachCompensation, submitEvaluation`; `data.compensationRequests, coachCompensationClasses` | partly | coach-attendance, attendance, scheduling, evaluations | in |
| `CoachClassesOverview.jsx` | Batches | props from `useCoachPortalApi` | yes | scheduling | in |
| `CoachStudentAttendanceModule.jsx` | Attendance | `useCoachPortalApi`, `useCoachAttendanceApi`; local `attendanceService` | partly | attendance | in |
| `ChildEvaluationModule.jsx` | Evaluations | `useChildObservationsApi`, `useChildEvaluationsApi`, `useChildAchievementsApi`; `data` | partly | evaluations, observations, achievements | in |
| `CoachDemoAttendanceList.jsx` | Demos | `demos` service | yes | leads (`/demos`) | in |
| `CoachMyProfile.jsx` | Coaches | props | yes | coaches | in |
| announcements view | Messages | `data.announcements` | no | none | in (on hold) |
| shared: `CoachLeaveRequestsManager`, `EquipmentManagementModule`, `AttendanceManagement`, `CoachAttendanceRegister` | — | see admin rows | — | — | in |
| `SportsEventsModule` (competitions view) | Competitions | static | no | none | **OUT** |

### Super Coach portal (`SuperCoachPortalView.jsx`)

| Page (file) | Area | Reads / writes | Wired | Backend | Scope |
|---|---|---|---|---|---|
| `SuperCoachPortalView.jsx` (shell, schedule create/cancel, locations tab) | Batches / Schedules | `useSuperCoachPortalApi`, `useCoachRegisterApi`, `useStudentProgressionApi`, `coachIssues`; state `createClassSchedule, cancelClassSchedule, reassignScheduleCoach`; `data.locations, classSchedules` | partly | scheduling, assignments, coach-issues | in |
| `SuperCoachDashboardView.jsx` | Dashboard | props from `useSuperCoachPortalApi` + `data.classSchedules, coachAttendanceRecords, evaluations`, `checkInCoach` | partly | scheduling, coach-attendance | in |
| `CoachManagementModule.jsx` | Coaches | `data.coaches, classSchedules, evaluations…`; `addCoach`, `updateCoach` | no | coaches, assignments | in |
| `SuperCoachAttendanceOverview.jsx` | Attendance | `useAttendanceApi` | yes | attendance | in |
| `SuperCoachInspectOperations.jsx` | Attendance / Comp | `useAttendanceApi`, `compensation` service; `data.*`; `attendanceService` | partly | attendance, compensation | in |
| `SuperCoachReportsModule.jsx` | Reports | `useAttendanceApi`; `data.coachAttendanceRecords, equipment, evaluations` | partly | attendance, reports, coach-attendance | in |
| shared: `ClassSchedulesPage`, `AttendanceManagement`, `CoachAttendanceCalendar`, `CoachLeaveRequestsManager`, `EvaluationReviewModule`, `EquipmentManagementModule` | — | see admin rows | — | — | in |

### Parent portal (`ParentPortalView.jsx`) — deferred

| Page (file) | Area | Reads / writes | Wired | Backend | Scope |
|---|---|---|---|---|---|
| `ParentPortalView.jsx` (dashboard, schedule, child profile, feedback, announcements) | Parent | `family` service (children); state `addFeedback, applyLeave, submitCompensationRequest`; `scheduleService`, `compensationService`, `packageService` | partly | family (`/family/children` only) | deferred |
| `ParentAttendanceModule.jsx` | Attendance / kid leave / comp | `data.attendanceRecords, compensationRequests, compensationSlots, studentLeaveRequests`; `applyStudentLeave` | no | attendance, compensation (no parent routes, NOT VERIFIED); kid leave: none | deferred |
| `ParentProgramsModule.jsx` | Programs / enrol request | `data.programs, programEnrollmentRequests`; `submitProgramEnrollmentRequest` | no | programs (read); requests: none | deferred |
| `ProgramsAchievementsModule.jsx` | Progress | `useParentProgressApi`, `useChildEvaluationsApi`; `addDemo`, `addEnquiry` in state | partly | evaluations, achievements, leads | deferred |
| `ParentOnboardingModals.jsx` | First-login T&C | `recordTermsAcceptance`, `hasAcceptedLatestTerms`, `data.termsDocument` | no | legal | deferred |
| fees / competitions views (`FeesPaymentsModule`, `SportsEventsModule`, `addPayment`, `registerCompetition`) | Fees / Competitions | state | no | none | **OUT** |

### Support portal

| Page (file) | Area | Reads / writes | Wired | Backend | Scope |
|---|---|---|---|---|---|
| `SupportPortalView.jsx` (tickets, feedback, follow-ups, directory, enquiries) | Support | `data.supportTickets, feedback, followups, enquiries, parents`; `createTicket, updateTicketStatus, updateEnquiryStage` | no | none; the server has no SUPPORT role (`server/src/core/permissions.ts:10`) | NOT VERIFIED (not in requirements scope) |

### Files not routed anywhere (0 imports)

`AdminCompensationPage`, `AdminEquipmentPage`, `CertificatesModule`, `CompetitionsModule`, `FeedbackModule`,
`LeaveManagement`, `ParentManagement`, `PaymentsBilling`, `ProgramsClasses`, `programs/CoachAssignmentsPage`,
`coach/CoachEquipmentPage`, `coach/CoachTimeTrackerCard`, `common/SessionAttendancePage`,
`supercoach/SuperCoachAssignmentsTab`, `SuperCoachCoachesTab`, `SuperCoachDashboard`, `SuperCoachEquipmentTab`,
`SuperCoachLocationsTab`. Several of them are already API-wired (e.g. `SuperCoachCoachesTab`, `SuperCoachDashboard`,
`AdminEquipmentPage`, `SessionAttendancePage`): useful as a reference when wiring the routed page, but never wire
these instead of the routed one.

## 3. Data sources

- **`src/data/mockData.js`** → `initialAcademyData` (slices: academy, centers, locations, courts, facilities,
  programs, classes, classSchedules, students, parents, coaches, superCoaches, userAccounts, linkedStudents,
  enquiries, demos, attendanceRecords, coachAttendanceRecords, studentLeaveRequests, compensationRequests,
  compensationSlots, evaluations, skills, equipment, equipmentReports, holidays, notifications, messageTemplates,
  permissions, terms, settingsAuditLogs, assignedLocations). Also `dailyMotivationalQuotes.js`,
  `termsAndPoliciesContent.js` (static text).
- **`src/context/CrmContext.jsx`** (≈9,000 lines): `data` state seeded from `initialAcademyData`, kept **in memory
  only**; slices added at runtime include conversations, broadcasts, announcements, scheduledMessages,
  supportTickets, feedback(s), followups, payments, competitions, certificates, programEnrollments,
  programEnrollmentRequests, coachLeaveRequests, coachCompensationClasses, coachReplacements, scheduleDayNotes,
  compensationHistory. Plus ~150 action functions (add*/update*/apply*/review*) that change `data`.
- **localStorage keys still written:** `little_spartans_current_portal`, `little_spartans_current_view`,
  `little_spartans_active_subtab`, `little_spartans_sidebar_pinned`, `little_spartans_brand_palette`,
  `maxr_sports_quote_rotation_v1`, `maxr_motivational_viewed_<date>_<userId>`. Purged on every start
  (`purgeStoredPersonalData`, CrmContext.jsx ~115-150): the old `little_spartans_crm_*` data keys, auth user,
  journey/enquiry activity keys.
- **`src/services/*` calling `/api/v1`** (via `http.js`): academyCalendar, access, achievements, assignments,
  attendance, authApi, batches, catalogue, classPlan, coachAttendance, coaches, coachIssues, coachLeaves,
  coachRatings, compensation, compensationSlots, demos, equipment, evaluations, family, kids, leads, masterData,
  publicEnquiry, reports, sessions.
- **Local-only services** (logic over mock state): attendanceService, attendanceStorageService,
  brandPaletteService, childDevelopmentService, coachAttendanceService, coachLeaveService, compensationService,
  demoService, enquiryFunnelService, enrollmentService, equipmentService, locationService, memoryStore,
  packageService, passwordService, programCatalogService, scheduleService, unifiedIdService.

## 4. Mock data left to remove once a page is wired

| Mock slice / local service | Pages still depending on it |
|---|---|
| `enquiries`, `demos` + `demoService`, `enquiryFunnelService` | AdminDashboard, EnquiryManagement, DemoManagementModule, SupportPortalView |
| `students`, `parents`, `linkedStudents`, `userAccounts` + `enrollmentService` | StudentManagement, AttendanceManagement, CoachStudentAttendanceModule, CommunicationModule, StudentCompensationManager, ParentPortalView, SupportPortalView |
| `programs`, `classes`, `classSchedules` + `programCatalogService`, `scheduleService` | ProgramsClassesModule, SportsProgramsPage, ClassSchedulesPage, AttendanceManagement, SuperCoachPortalView, SuperCoachDashboardView, CoachManagementModule (SC), ParentProgramsModule, ParentPortalView |
| `locations`, `centers`, `academy` + `locationService` | AcademySettings, DemoManagementModule, EvaluationReviewModule, CoachAttendanceCalendar, SuperCoachPortalView, SuperCoachReportsModule, EquipmentManagementModule |
| `coaches`, `superCoaches` | DemoManagementModule, CoachManagementModule (SC), CoachLeaveRequestsManager, CoachAttendanceCalendar, SuperCoachAttendanceOverview, SuperCoachInspectOperations |
| `attendanceRecords` + `attendanceService`, `attendanceStorageService` | AdminDashboard, StudentManagement, StudentProfileView, AttendanceManagement, CoachStudentAttendanceModule, SuperCoachInspectOperations, SuperCoachReportsModule, ParentAttendanceModule |
| `coachAttendanceRecords` + `coachAttendanceService` | CoachAttendanceCalendar, CoachPortalView, SuperCoachDashboardView, SuperCoachReportsModule |
| `coachLeaveRequests` + `coachLeaveService`, `studentLeaveRequests` | CoachLeaveRequestsManager (fallback), ClassSchedulesPage, AdminLeaveManagementTab, ParentAttendanceModule |
| `compensationRequests`, `compensationSlots`, `compensationHistory`, `coachCompensationClasses` + `compensationService` | AttendanceCompensationModule, StudentCompensationManager, CoachPortalView, SuperCoachInspectOperations, ParentAttendanceModule |
| `evaluations`, `skills` + `childDevelopmentService` | ChildEvaluationModule, CoachManagementModule (SC), SuperCoachDashboardView, SuperCoachReportsModule, ProgramsAchievementsModule |
| `equipment`, `equipmentReports` + `equipmentService` | EquipmentManagementModule (helpers), SuperCoachReportsModule, SuperCoachInspectOperations |
| `programEnrollments`, `programEnrollmentRequests` | ProgramsClassesModule, EnrollmentRequestsPage, ParentProgramsModule, AdminDashboard |
| `conversations`, `broadcasts`, `announcements`, `messageTemplates`, `scheduledMessages`, `notifications` | CommunicationModule, AdminDashboard, ParentPortalView, CoachPortalView (announcements) |
| `supportTickets`, `feedback`, `followups` | SupportPortalView, ParentPortalView (feedback) |
| `terms`, `termsDocument` | ParentOnboardingModals |
| `payments`, `competitions`, `certificates` + `packageService` (OUT of scope) | FeesPaymentsModule, ParentPortalView, CoachPortalView |
| `unifiedIdService` (`little_spartans_unified_journey_registry_v1`, purged) | journey ids in CrmContext |

## 5. Suggested order

★ = the backend already exists; only the wiring is left.

| # | Pages | Reason |
|---|---|---|
| 1 | Login, session restore, T&C gate (`SpartzenLoginPage`, `App.jsx`, `authApi`) — already real | Every other page needs the real user and role; check that no page still reads `data.userAccounts` for identity |
| 2 ★ | AcademySettings (centres, calendar), SportsProgramsPage, TrainingBatchesPage, ClassSchedulesPage | Centres, programs and batches are the reference data every later page joins on |
| 3 ★ | StudentManagement, StudentProfileView, PeopleManagementModule | Kids and guardians are needed by attendance, comp and evaluations |
| 4 ★ | EnquiryManagement, DemoManagementModule, CoachDemoAttendanceList | Leads/demos feed kid creation (convert) and the dashboard |
| 5 ★ | AttendanceManagement, CoachStudentAttendanceModule, SuperCoachAttendanceOverview, StudentProfileView attendance | Needs batches, sessions and kids; credits for comp come from absences |
| 6 ★ | StudentCompensationManager, AttendanceCompensationModule (kid comp), SuperCoachInspectOperations | Needs attendance (credits) and comp slots; currently mock only |
| 7 ★ | CoachManagementModule (SC), CoachAttendanceCalendar, CoachPortalView check-in, SuperCoachDashboardView, SC schedule actions | Coaches, assignments, coach attendance and leave all have APIs |
| 8 ★ | ChildEvaluationModule, EvaluationReviewModule, SuperCoachReportsModule | Depend on kids, batches and coaches |
| 9 ★ | AdminDashboard | Aggregates everything above; wire last among admin pages (`/analytics`) |
| 10 | AdminLeaveManagementTab (kid leave), coach compensation tab, EnrollmentRequestsPage | Need a backend first (kid leave, coach comp classes, parent enrol requests) |
| 11 | CommunicationModule, announcements views | No backend; Communication module is on hold |
| 12 | Parent portal pages, ParentOnboardingModals ★ (legal) | Parent portal is deferred |
| — | SupportPortalView | No backend and no SUPPORT role; decide scope first |
| — | FeesPaymentsModule, SportsEventsModule, fee/competition views | OUT of scope: hide or leave as is, never wire |

## 6. Demo credentials in code (locations only)

| File:line | What |
|---|---|
| `src/components/common/LoginModal.jsx:13-18` | `roleCredentials`: one demo email per role (modal is mounted by `App.jsx:292` but nothing opens it) |
| `src/components/common/LoginModal.jsx:11` | Pre-filled password field state |
| `src/services/enrollmentService.js:43-46` | `generateParentPassword`: predictable parent password from the phone number (R2-07) |
| `src/context/CrmContext.jsx:350-357, 447, 936-996, 1939-1940, 4265` | Parent temp passwords generated / stored / shown in state (`tempPassword`, `tempPasswordDisplay`) |
| `src/portals/admin/ParentManagement.jsx:333` | Shows a parent's password (file not routed) |
| `src/services/enquiryFunnelService.js:507` | Sample CSV row with a placeholder phone and email (not a credential) |
