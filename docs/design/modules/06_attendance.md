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
Photo proof is built (see CA-06, CA-07 below). Not built: geofence check (location is stored, not validated), pay/earnings from check-ins, Admin override of a check-in.
Screen: one shared `portals/common/CoachAttendanceCalendar.jsx` (week view) used by Admin, Super Coach and Coach; the old 1592-line mock calendar is replaced.

## Overview (SESS-10)
`GET /attendance/summary?from&to&centerId` (Admin, Super Coach; at most 92 days). Counts sessions up to today that can carry attendance, per centre, class and day: `expected` = kids enrolled on that date plus make-up kids, `present`, `absent`, `unmarked` = expected minus marked, `ratePct` = present out of the kids marked (null when none).
Screen: `SuperCoachAttendanceOverview.jsx` (Admin overview tab and Super Coach) with range and location filters, six totals, a day-by-day bar chart and two tables. The old 824-line mock is replaced. Not built: per-program and per-coach breakdowns, export.

## No approval (owner decision 2026-12-26, replaces the approval of 2026-12-04)
- AT-06 A coach's Present or Absent is final at once. Nobody approves it, and an absence earns its make-up credit (BR-15) right away. `POST /attendance/review` is removed; `attendance.approval_status` stays in the table and is always APPROVED.
- AT-07 A coach may correct a coach's mark while marking is open (AT-02). A mark the Admin made or changed is changed by the Admin only (`MARKED_BY_ADMIN`).

## Added 2026-12-14: photo at coach check-in and check-out (CA-06, CA-07)
- `POST /coach-attendance/check-in` and `/check-out` accept an optional `photo` (a JPEG or PNG data URL, up to 2 MB, checked by its bytes, not its label) or, when the camera cannot be used, an `exceptionReason`. The request limit for these two routes is 3.5 MB.
- The file goes to the **file store** (`integrations/file-store.ts`). Today that is a folder on the server (`UPLOAD_DIR`, default `./uploads`, kept out of git, **must be backed up**: it is not in the database). It sits behind an interface so a cloud bucket can replace it by configuration. `coach_attendance` keeps only the key (`check_in_photo_key`, `check_out_photo_key`) or the note.
- `GET /coach-attendance/:sessionId/:coachId/photo/:kind` (`check-in` | `check-out`) returns the image with `Cache-Control: private, no-store`. CA-07: the coach it belongs to, the Super Coach and the Admin; another coach gets 403.
- The register rows say `hasCheckInPhoto`, `hasCheckOutPhoto` and the notes. The photo itself never goes into the audit log.
- The "Admin-authorized exception" on the camera screen cannot be verified by the server. The reason, the approver's name (typed, no longer a fixed list of people) and the notes are kept as text on the row for review.
- Photos are personal data of staff: retention and deletion are still to be decided with the client.
