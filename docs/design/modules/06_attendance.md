# Module 6a: Student attendance

Scope built: regular student attendance per session. Not built: demo and compensation rows, ON_BREAK, compensation credits for absences (BR-15), coach attendance (check-in), parent calendar, leave.

## Model
`attendance` (one row per kid per session, unique `(session_id, child_id)`): `status` PRESENT or ABSENT, `marked_by/at`, `override_reason`, `version`. The roster is not stored: it is the kids with an ACTIVE enrolment in the session's batch whose `start_date <= session date <= end_date`. A row appears when a kid is first marked; "not marked" is the absence of a row.

## Rules
- AT-01 Roster = enrolled kids covering the session date.
- AT-02 A coach marks only sessions they are assigned to, from the day before to the day after the session (IST).
- AT-03 Cancelled, holiday and rescheduled sessions cannot be marked (422 `SESSION_NOT_MARKABLE`).
- AT-04 Only roster kids; no kid twice in one request; re-marking the same value saves nothing.
- AT-05 The Admin can mark any session any time; changing an existing mark needs a `reason` (audit `attendance.override`, BR-14).
- A session with marks is cancelled, never deleted, when the batch schedule changes (S-32).

## API
| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/sessions/:id/roster` | Admin, Super Coach, assigned coach | Rows with status, summary, `canMark` + `lockedReason` |
| PUT | `/attendance/batch` | Admin, coach (`attendance:mark`) | `{sessionId, entries:[{childId,status}], reason?}` |
| GET | `/attendance` | Admin, Super Coach, coach (own sessions) | Filters `sessionId, childId, centerId, from, to, status` |
Parents get 403 for now. Events: `ATTENDANCE_MARKED`.

## Screens
One shared page (`portals/common/SessionAttendancePage.jsx`): day picker, sessions of the day, roster with Present/Absent. Admin (Attendance and Compensation > Student Attendance and Location Wise), Super Coach (view only), Coach (own sessions).
The old `AttendanceManagement.jsx` mock is no longer mounted.

## Coach attendance (check-in)
Table `coach_attendance` (unique `(session_id, coach_id)`): `check_in_at`, `check_out_at`, optional lat/lng, `status` PRESENT or LATE. Module `server/src/modules/coach-attendance/`.
- CA-01 Only an assigned coach, only a session that can still happen.
- CA-02 Check-in opens 60 minutes before the start and closes at the end.
- CA-03 One check-in per coach per session (409 `ALREADY_CHECKED_IN`).
- CA-04 LATE when more than 10 minutes after the start.
- CA-05 Check-out needs a check-in and happens once.
- The register (`GET /coach-attendance?from&to&coachId`, at most 62 days) lists every assigned session with PRESENT / LATE / MISSED (ended with no check-in) / UPCOMING. A coach sees only their own.
API: `POST /coach-attendance/check-in`, `POST /coach-attendance/check-out`, `GET /coach-attendance`.
Not built: photo proof (no media module), geofence check (location is stored, not validated), pay/earnings from check-ins, Admin override of a check-in.
Screen: one shared `portals/common/CoachAttendanceCalendar.jsx` (week view) used by Admin, Super Coach and Coach; the old 1592-line mock calendar is replaced.

## Overview (SESS-10)
`GET /attendance/summary?from&to&centerId` (Admin, Super Coach; at most 92 days). Counts sessions up to today that can carry attendance, per centre, class and day: `expected` = kids enrolled on that date plus make-up kids, `present`, `absent`, `unmarked` = expected minus marked, `ratePct` = present out of the kids marked (null when none).
Screen: `SuperCoachAttendanceOverview.jsx` (Admin overview tab and Super Coach) with range and location filters, six totals, a day-by-day bar chart and two tables. The old 824-line mock is replaced. Not built: per-program and per-coach breakdowns, export.

## Approval (added 2026-12-04, owner decision)
- AT-06 A coach's mark is PENDING; the Admin's is APPROVED. A coach cannot change an approved mark.
- AT-07 `POST /attendance/review {attendanceIds, decision: APPROVE|REJECT, note, confirm}` (`attendance:override`): rejecting needs a reason; an approved mark cannot be rejected. Make-up credits (BR-15) are created on approval.
