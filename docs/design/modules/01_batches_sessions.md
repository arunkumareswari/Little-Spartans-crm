# Module 1: Batches, Sessions & Holidays: implementation plan

**Status:** ready to implement · **Planned:** 29 Nov 2026 · **Branch:** `feat/batches-sessions` (from `feat/identity`)
**Requirements:** CLS-02, CLS-04 (kept), MSG-02 (events recorded; sending is Module 7), UC-18, PRT-04 groundwork (holidays visible on calendars).
**Read with:** `docs/design/02_LLD.md` §1.3 and §2.5, `CLAUDE.md`. Where this plan and the LLD differ, **this plan wins** (it is newer and resolves LLD gaps).

> Use `FakeClock` set to `2026-12-01T04:30:00Z` (= Tue 1 Dec 2026, 10:00 IST) for the scenarios in §10; the weekdays and counts there were computed, not guessed.
>
> For the implementer: follow the task order in §9. Each rule in §5 has an ID (`S-xx`). Write a test named after the ID **before** the code. Do not invent behaviour outside this document. If something here is unclear, stop and ask.

---

## 1. Goal

Admins define **batches** (program × centre × weekdays × time). The system turns each batch into dated **sessions**, keeps a **holiday calendar**, and lets admins **cancel** or **reschedule** single sessions with an audited reason. Later modules hang everything off sessions: demos (M2), rosters and enrolment end dates (M3), coach assignments (M4), attendance (M5), comp and breaks (M6).

## 2. Scope

**In**
- Batch CRUD + close, with recurring schedule.
- Session generation: on batch create/edit, on holiday change, and a daily "extend horizon" job function.
- Holidays: global / centre / batch scope; declare (with dry-run preview) and remove.
- Cancel and reschedule one session.
- Outbox `domain_events` rows for every parent-facing change (Module 7 turns them into WhatsApp).
- Block centre/program delete while active batches exist (resolves the TODO in `CenterService.remove`).
- Admin UI: Classes → **Batches**, **Calendar**, **Holidays** tabs.

**Out (later modules; leave hooks, not code)**
- Coach assignment (M4), rosters/enrolments/remaining sessions SESS-01 (M3), demo slots (M2), attendance (M5), comp credits (M6, but we store the `compCreditGranted` flag now), WhatsApp sending (M7), lesson plans/focus (Phase 2), coach and parent session views (M3/M4).
- `PAUSED` batch status: keep the enum value, no behaviour, not offered in the UI.
- Scheduling the daily job (pg-boss arrives in M7). Ship the job as a callable service + `npm run job:sessions` script.

## 3. Time rules (apply everywhere)

- Business timezone is **Asia/Kolkata, fixed UTC+05:30, no DST**. Do not add a timezone library.
- `session_date` and holiday dates are **calendar dates in IST** (`@db.Date`). `start_at` / `end_at` are **UTC instants** (`timestamptz`).
- Batch `start_time` / `end_time` are `"HH:mm"` strings in IST.
- Add `server/src/lib/time-ist.ts` (pure functions, unit-tested):
  - `todayIst(now: Date): string` → `"YYYY-MM-DD"`
  - `istDateTimeToUtc(date: string, hhmm: string): Date`
  - `isoWeekday(date: string): 1..7` (Mon = 1)
  - `addDays(date: string, n: number): string`
  - `eachDate(from: string, to: string): string[]` (inclusive)
- Dates cross the API as `"YYYY-MM-DD"` strings and times as `"HH:mm"`. Never send JS `Date` for a calendar date.

## 4. Data model (Prisma, one migration `batches_sessions`)

```prisma
enum BatchStatus { ACTIVE PAUSED CLOSED }
enum SessionStatus { SCHEDULED COMPLETED CANCELLED RESCHEDULED HOLIDAY }
enum SessionOrigin { REGULAR RESCHEDULE }     // REGULAR = generated from the batch rule
enum HolidayScope { GLOBAL CENTER BATCH }
enum HolidayReason { PUBLIC RAIN OTHER }

model Batch {
  id          String      @id @default(uuid(7)) @db.Uuid
  programId   String      @map("program_id") @db.Uuid
  centerId    String      @map("center_id") @db.Uuid
  name        String
  daysOfWeek  Int[]       @map("days_of_week")      // ISO 1..7, sorted, unique, non-empty
  startTime   String      @map("start_time")        // "HH:mm" IST
  endTime     String      @map("end_time")
  capacity    Int
  validFrom   DateTime    @map("valid_from") @db.Date
  validTo     DateTime?   @map("valid_to") @db.Date  // null = open-ended
  status      BatchStatus @default(ACTIVE)
  generatedThrough DateTime? @map("generated_through") @db.Date // last date the generator has covered
  createdAt/updatedAt/createdBy  (as in centers)
  closedAt    DateTime?   @map("closed_at") @db.Timestamptz(3)
  program Program @relation(...)  center Center @relation(...)  sessions Session[]
  @@index([centerId, status]) @@index([programId, status])
  @@map("batches")
}

model Session {
  id             String        @id @default(uuid(7)) @db.Uuid
  batchId        String        @map("batch_id") @db.Uuid
  origin         SessionOrigin @default(REGULAR)
  occurrenceDate DateTime?     @map("occurrence_date") @db.Date // the rule date; null for RESCHEDULE sessions
  sessionDate    DateTime      @map("session_date") @db.Date   // where it actually happens (IST)
  startAt        DateTime      @map("start_at") @db.Timestamptz(3)
  endAt          DateTime      @map("end_at") @db.Timestamptz(3)
  status         SessionStatus @default(SCHEDULED)
  holidayId      String?       @map("holiday_id") @db.Uuid
  rescheduledToSessionId String? @unique @map("rescheduled_to_session_id") @db.Uuid
  cancelReason   String?       @map("cancel_reason")
  compCreditGranted Boolean    @default(false) @map("comp_credit_granted") // read by Module 6
  cancelledAt    DateTime?     @map("cancelled_at") @db.Timestamptz(3)
  cancelledBy    String?       @map("cancelled_by") @db.Uuid
  createdAt/updatedAt
  @@unique([batchId, occurrenceDate])   // idempotent generation (NULLs don't collide)
  @@index([sessionDate]) @@index([batchId, sessionDate])
  @@map("sessions")
}

model Holiday {
  id        String        @id @default(uuid(7)) @db.Uuid
  scope     HolidayScope
  centerId  String?       @map("center_id") @db.Uuid   // set when scope = CENTER
  batchId   String?       @map("batch_id") @db.Uuid    // set when scope = BATCH
  dateFrom  DateTime      @map("date_from") @db.Date
  dateTo    DateTime      @map("date_to") @db.Date
  reason    HolidayReason
  note      String?
  createdAt, createdBy
  deletedAt DateTime?     @map("deleted_at") @db.Timestamptz(3)  // soft delete; history matters
  @@index([dateFrom, dateTo])
  @@map("holidays")
}

/// Transactional outbox. Written in the same transaction as the change; Module 7 sends messages from it.
model DomainEvent {
  id          String    @id @default(uuid(7)) @db.Uuid
  type        String    // SESSION_CANCELLED | SESSION_RESCHEDULED | HOLIDAY_DECLARED | HOLIDAY_REMOVED | BATCH_SCHEDULE_CHANGED
  payload     Json
  createdAt   DateTime  @default(now()) @map("created_at") @db.Timestamptz(3)
  processedAt DateTime? @map("processed_at") @db.Timestamptz(3)
  @@index([processedAt, createdAt])
  @@map("domain_events")
}
```

Notes
- **Deviation from LLD:** explicit `centerId` / `batchId` on holidays instead of a polymorphic `scope_id` (real foreign keys); `origin`, `occurrenceDate`, `holidayId`, `compCreditGranted`, `generatedThrough` added; lesson-plan columns deferred to Phase 2.
- Add a DB check constraint in the migration SQL: `(scope = 'GLOBAL' AND center_id IS NULL AND batch_id IS NULL) OR (scope = 'CENTER' AND center_id IS NOT NULL AND batch_id IS NULL) OR (scope = 'BATCH' AND batch_id IS NOT NULL AND center_id IS NULL)`, and `date_to >= date_from`, and on batches `end_time > start_time` (string compare works for `HH:mm`).

## 5. Business rules (each one gets a unit test named by its ID)

### Batches
| ID | Rule |
|---|---|
| S-01 | `daysOfWeek` non-empty, values 1–7, stored sorted and de-duplicated. |
| S-02 | `startTime`/`endTime` match `^([01]\d|2[0-3]):[0-5]\d$`; duration 30–180 minutes; `end > start`. |
| S-03 | `capacity` 1–40. |
| S-04 | `validTo` (if set) ≥ `validFrom`. `validFrom` may be in the past (migrating existing batches). |
| S-05 | Program and centre must exist, not deleted, and be `ACTIVE`. |
| S-06 | Default `name` when omitted: `"{program name} · {Mon/Wed} {HH:mm}"` e.g. `Multi-Sports Movers · Tue/Thu 16:00`. Unique among non-closed batches of the same centre (case-insensitive) → 409. |
| S-07 | Every create/update/close is audited; update and close require `{confirm: true, reason}` (✎ in LLD). |
| S-08 | Closing sets `CLOSED`, `closedAt`, and removes future sessions per S-30. Closed batches cannot be edited (422 `BATCH_CLOSED`) and generate nothing. |
| S-09 | Centre and program soft-delete are blocked (422 `HAS_ACTIVE_BATCHES`) while a non-closed batch uses them. |
| S-10 | Overlap with another batch at the same centre/time is **allowed** (centres can have several spaces). Client question Q2. |

### Generation
| ID | Rule |
|---|---|
| S-20 | Horizon end = `min(validTo ?? ∞, todayIst + 56 days)`. Start = `max(validFrom, todayIst, generatedThrough + 1)`. |
| S-21 | One `REGULAR` session per date in [start, end] whose ISO weekday ∈ `daysOfWeek`. `startAt/endAt` from the batch times on that date in IST. |
| S-22 | When generating **on create** (not the daily job), skip occurrences whose `startAt ≤ now` (no sessions in the past). |
| S-23 | If an active holiday covers the date for this batch (S-40), create the session with `status = HOLIDAY` and `holidayId` (keep the row: calendars show the holiday). Precedence when several match: BATCH > CENTER > GLOBAL, then earliest `createdAt`. |
| S-24 | Idempotent: rerunning never duplicates (`@@unique([batchId, occurrenceDate])` + `createMany({ skipDuplicates: true })`). Set `generatedThrough = end`. |
| S-25 | Only `ACTIVE` batches generate. |
| S-26 | Daily job `SessionGenerator.extendAll(now)`: for every ACTIVE batch, run S-20…S-24. Returns `{ batches, created }`. Exposed as `npm run job:sessions`. |

### Batch schedule change (days, times, validFrom, validTo)
| ID | Rule |
|---|---|
| S-30 | "Future" = `sessionDate > todayIst` (today's session is never touched by schedule changes). Only `REGULAR` sessions with status `SCHEDULED` or `HOLIDAY` are affected. `CANCELLED`, `RESCHEDULED` and `RESCHEDULE`-origin sessions are never touched. |
| S-31 | Affected session whose date still matches the new rule and validity → keep the row (same id), update `startAt/endAt` if times changed. |
| S-32 | Affected session that no longer matches → **delete** it if `SessionDependencies.hasDependents(id)` is false, otherwise set `CANCELLED` with `cancelReason = "Batch schedule changed"`. In Module 1 the dependency checker always returns false (interface + `NoDependencies` implementation; M2/M3/M4 replace it). |
| S-33 | Then reset `generatedThrough = todayIst` and regenerate (S-20…S-24). |
| S-34 | Write one `BATCH_SCHEDULE_CHANGED` event `{batchId, removedDates[], addedDates[], timeChanged}` when anything changed. All of S-30…S-34 run in one transaction with the audit row. |

### Holidays
| ID | Rule |
|---|---|
| S-40 | A holiday covers a session when `dateFrom ≤ sessionDate ≤ dateTo`, it is not deleted, and scope matches: GLOBAL; CENTER with `centerId = batch.centerId`; BATCH with `batchId = session.batchId`. |
| S-41 | `dateFrom ≥ todayIst` (no retro holidays: cancel the session instead); length ≤ 92 days; reason required; `note` ≤ 200 chars. |
| S-42 | Declaring: every covered session with status `SCHEDULED` → `HOLIDAY`, `holidayId` set. Sessions in other statuses are untouched. |
| S-43 | `dryRun: true` returns `{ affectedSessions, byCenter: [{centerId, count}] }` and writes nothing. |
| S-44 | Removing (soft delete, `{confirm, reason}`): for each session with this `holidayId` and `sessionDate ≥ todayIst`: if another active holiday covers it, point `holidayId` to that one (S-23 precedence); else back to `SCHEDULED`, `holidayId = null`. Past sessions are untouched. |
| S-45 | Declare/remove write `HOLIDAY_DECLARED` / `HOLIDAY_REMOVED` events `{holidayId, sessionIds[]}` and an audit row, in one transaction. |
| S-46 | Holidays do **not** create comp credits in Module 1. (Q1 decides whether they ever do.) |
| S-47 | (owner decision 2026-12-27) `POST /holidays` takes `moves: [{ sessionId, date, startTime }]`: those classes are rescheduled (rules S-51..S-54, coaches follow) in the same transaction, the others become HOLIDAY and go to the end of the plan. A class cannot move onto the holiday itself. |

### Cancel & reschedule
| ID | Rule |
|---|---|
| S-50 | Cancel: only `SCHEDULED` sessions with `sessionDate ≥ todayIst`. Sets `CANCELLED`, `cancelReason`, `cancelledAt/By`, `compCreditGranted` from the request (default false). 422 `SESSION_NOT_CANCELLABLE` otherwise. |
| S-51 | Reschedule: only `SCHEDULED` sessions with `startAt > now`. Target `date` ≥ todayIst, target `startAt > now`, duration from the request times or else the batch duration (S-02 limits). |
| S-52 | Target must not be covered by a holiday (422 `TARGET_IS_HOLIDAY`) and must not overlap another `SCHEDULED` session **of the same batch** (422 `TARGET_CLASH`). |
| S-53 | Creates a new session `origin = RESCHEDULE`, `occurrenceDate = null`, `SCHEDULED`; the old one becomes `RESCHEDULED` with `rescheduledToSessionId`. A rescheduled-to session can itself be rescheduled or cancelled. |
| S-54 | Both write events (`SESSION_CANCELLED {sessionId, compCreditGranted}`, `SESSION_RESCHEDULED {fromSessionId, toSessionId}`) and audit rows with the reason, in one transaction. Module 3+ will move rosters on reschedule (leave a `// M3:` comment at the call site, nothing else). |

## 6. API (all under `/api/v1`, Zod in and out, problem+json errors)

New permission **`schedule:read`** → ADMIN, SUPER_COACH (add to `PERMISSIONS`, `DEFAULT_ROLE_PERMISSIONS`, re-seed). Coach/parent session reads arrive with M3/M4 scoping.

| Method | Path | Permission | Body / query → response |
|---|---|---|---|
| GET | `/batches` | `schedule:read` | `?centerId&programId&status&page&limit` → `Page<Batch>` (Batch includes `center {id,name}`, `program {id,name,minAgeMonths,maxAgeMonths}`, `upcomingSessions` count) |
| GET | `/batches/:id` | `schedule:read` | → `Batch` |
| POST | `/batches` | `master:write` | `{programId, centerId, name?, daysOfWeek, startTime, endTime, capacity, validFrom, validTo?}` → 201 `{batch, generatedSessions}` |
| PATCH | `/batches/:id` | `master:write` | any of the create fields + `{confirm, reason}` → `{batch, removedSessions, addedSessions}` |
| POST | `/batches/:id/close` | `master:write` | `{confirm, reason}` → `Batch` |
| GET | `/sessions` | `schedule:read` | `?from&to` (required, `to - from ≤ 62 days`) `&centerId&batchId&programId&status` → `{items: Session[]}` sorted by `startAt` (Session includes `batch {id,name}`, `center {id,name}`, `program {id,name}`, `holiday {id,reason,note}?`) |
| GET | `/sessions/:id` | `schedule:read` | → `Session` + `rescheduledTo?`, `rescheduledFrom?` |
| POST | `/sessions/:id/cancel` | `session:event` | `{confirm, reason, grantCompCredit?}` → `Session` |
| POST | `/sessions/:id/reschedule` | `session:event` | `{confirm, reason, date, startTime, endTime?}` → `{from: Session, to: Session}` |
| GET | `/holidays` | any signed-in | `?from&to` → `{items: Holiday[]}` (with `center {id,name}?`, `batch {id,name}?`) |
| POST | `/holidays` | `master:write` | `{scope, centerId?, batchId?, dateFrom, dateTo, reason, note?, dryRun?}` → dry run 200 `{affectedSessions, byCenter}`; else 201 `{holiday, affectedSessions}` |
| DELETE | `/holidays/:id` | `master:write` | `{confirm, reason}` → 204 |

Integration tests must cover, per endpoint: allowed role(s), a denied role (COACH → 403), anonymous → 401, one validation failure → 400, and one business rule → 422.

## 7. Backend structure (follow existing patterns exactly)

```
server/src/lib/time-ist.ts (+ .test.ts)
server/src/modules/scheduling/
  batch.repository.ts        BatchRepository interface + Prisma impl
  session.repository.ts      SessionRepository interface + Prisma impl
  holiday.repository.ts      HolidayRepository interface + Prisma impl
  domain-event.repository.ts DomainEventRepository (append only)  ← put in modules/events/ if you prefer
  session-dependencies.ts    interface SessionDependencies { hasDependents(ids): Promise<Set<string>> } + NoDependencies
  calendar.ts                PURE functions: occurrences(rule, from, to), coveringHoliday(session, holidays), defaultBatchName(...)
  session-generator.ts       SessionGenerator (S-20…S-26)
  batch.service.ts           create / update (S-30…S-34) / close / list / get
  holiday.service.ts         declare (dryRun) / remove / list
  session.service.ts         list / get / cancel / reschedule
  scheduling.routes.ts       batches + sessions + holidays routes (or 3 route files)
  *.test.ts                  unit tests per rule ID with in-memory fakes
server/src/jobs/generate-sessions.ts   script entry for `npm run job:sessions`
server/test/scheduling.int.test.ts
```
- Put the business logic in `calendar.ts` as **pure functions**: most S-rules are then tested without any fake repository.
- Add `batches`, `sessions`, `holidays`, `domainEvents` to `Repositories` / `createRepositories` so every write runs inside `uow.run()` with its audit row and event.
- `CenterService.remove` and `ProgramService.remove`: inject a `BatchRepository` (narrow interface `countActiveForCenter/Program`) and enforce S-09. Update their tests.
- Extend `resetDatabase()` in test helpers with the new tables.

## 8. Frontend (`web/`)

Admin → **Classes** gets tabs: Centres · Programs · **Batches** · **Calendar** · **Holidays** (each its own URL, e.g. `/admin/classes/calendar`).

- **Batches tab** (`features/batches/`): list grouped by centre (filter by centre/program, show "Closed" toggle). Card: name, program + age band, days chips, time, capacity, upcoming sessions count. **Add Batch** dialog: program select (shows age band), centre select, day toggle chips (Mon–Sun, 44px, `aria-pressed`), start/end `type="time"`, capacity, valid from/to `type="date"`, optional name (placeholder shows the default from S-06). Edit uses the same form and then the existing `ConfirmChangeDialog` (reason). After save, show "N sessions added / M removed". **Close Batch** = danger confirm.
- **Calendar tab** (`features/sessions/`): week view (7 columns only from 2xl, 2 columns from sm, 1 column on phones; **changed after the browser check**: at 1280px with the sidebar the 7 columns were too narrow to read; chips show time, program and centre, the batch name is in the details), sessions as chips with status text and icon; week navigation with Prev/Next/Today in the URL (`?week=2026-12-01`); filter by centre. Status styles: Scheduled (white), Holiday (amber + reason), Cancelled (grey, strikethrough), Rescheduled (grey, "moved to …"). Click a session → side sheet with details and **Cancel Session** (reason + "Give a compensation credit to enrolled kids" checkbox) and **Reschedule** (date + time, reason). Text never relies on colour alone.
- **Holidays tab** (`features/holidays/`): upcoming holidays list (scope label: "All centres" / centre name / batch name), **Declare Holiday** dialog: scope radio, centre/batch select when needed, from/to dates, reason (Public holiday / Rain / Other), note. Step 2 shows the dry-run count ("12 sessions at 3 centres will be marked as holiday") before the final confirm. Remove = confirm with reason.
- Dates and times shown with `Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata' })`.
- Use `ui-ux-pro-max` for the calendar layout; run the `web-design-guidelines` review before the commit (CLAUDE.md).
- Tests: calendar week grouping (pure function), day-chip toggle, dry-run step in the holiday dialog, cancel dialog sends `grantCompCredit`.

## 9. Task order for the implementer (one commit each, all checks green)

1. `time-ist.ts` + tests.
2. Prisma models + migration (with the check constraints) + `schedule:read` permission + seed update + `resetDatabase`.
3. `calendar.ts` pure functions + tests for S-01, S-02, S-06, S-20, S-21, S-22, S-23, S-40.
4. Repositories + `SessionGenerator` + tests S-24, S-25, S-26 + `npm run job:sessions`.
5. `BatchService` (create/update/close) + tests S-03…S-09, S-30…S-34; S-09 in centre/program services.
6. `HolidayService` + tests S-41…S-46.
7. `SessionService` cancel/reschedule + tests S-50…S-54.
8. Routes + `scheduling.int.test.ts` (RBAC matrix per §6).
9. Web: Batches tab. 10. Web: Calendar tab. 11. Web: Holidays tab.
12. Browser check (create batch → see sessions → declare holiday → remove → cancel → reschedule), screenshots, update `docs/analysis/01_requirements_traceability.md` (CLS-02, MSG-02 partial), README endpoint tables, push.

## 10. Acceptance scenarios (also the browser check)

| # | Given | When | Then |
|---|---|---|---|
| A1 | Today **Tue 1 Dec 2026, 10:00 IST**; Movers at KK Nagar | Create Tue/Thu 16:00–17:00, valid from today, open-ended | **17** sessions, Tue 1 Dec 16:00 → Tue 26 Jan 2027 (horizon = today + 56 days); all SCHEDULED; `generatedThrough = 2027-01-26` |
| A2 | Same "now" | Create a Mon/Tue 09:00–10:00 batch | Today's 09:00 is already past → not created (S-22); first session Mon 7 Dec |
| A3 | A1 | Declare GLOBAL holiday Wed 23 Dec – Thu 24 Dec, reason Public | Dry run: 1 session (Thu 24 Dec) at KK Nagar; after confirm that session is HOLIDAY |
| A4 | A3 | Change the batch to Mon/Wed 17:00–18:00 (confirm + reason) | Today's 1 Dec session untouched (S-30). 16 future Tue/Thu sessions (3 Dec → 26 Jan, incl. the 24 Dec holiday row) deleted; 16 Mon/Wed sessions (2 Dec → 25 Jan) created at 17:00; Wed 23 Dec created as HOLIDAY (S-23); one BATCH_SCHEDULE_CHANGED event |
| A5 | A1 | Cancel Tue 8 Dec with "give comp credit" | CANCELLED, `compCreditGranted = true`, SESSION_CANCELLED event + audit with the reason |
| A6 | A1 | Reschedule Thu 10 Dec to Sat 12 Dec 10:00 | 10 Dec → RESCHEDULED, linked to a new RESCHEDULE-origin session Sat 12 Dec 10:00–11:00 |
| A7 | A6 | Declare a holiday on Sat 12 Dec; then reschedule Tue 15 Dec onto Sat 12 Dec | The moved session becomes HOLIDAY (S-42); the second reschedule fails 422 `TARGET_IS_HOLIDAY` |
| A8 | A3 | Remove the 23–24 Dec holiday | Thu 24 Dec back to SCHEDULED, `holidayId = null` |
| A9 | Active batch at KK Nagar | Delete KK Nagar centre | 422 `HAS_ACTIVE_BATCHES` |
| A10 | Coach signed in | `GET /sessions`, `POST /batches` | 403 both |

## 11. Questions for the client (do not block Module 1)

- **Q1 (Module 6):** Does a holiday or an academy-cancelled session give kids a compensation credit? (PDF AB2C-14d vs PA-10.) Module 1 stores `compCreditGranted` per cancelled session so either answer works.
- **Q2:** Can two batches run at the same centre at the same time (separate spaces)? Module 1 allows it.
- **Q3:** Real batch timetable per centre (days, times, capacity) to load before go-live.
- **Q4:** Should parents be told about holidays automatically (WhatsApp) or only see them in the app? (Module 7.)

## Addendum: Training Batches page wire (2026-12-01)

- `Batch` rows now carry `enrolled` (active enrolments that have not ended: seats held now or later). `GET /batches/:id/roster` (permissions `schedule:read` + `customer:list`) lists those kids with code, name, dob, dates and phase (UPCOMING / RUNNING).
- UI: a batch has no lead coach, level or waiting list in this module (coaches are assigned per session, BR-23; waitlist is not built). The page shows days, times and validity instead. "Remove" became "Close" (reason required). Editing days or times regenerates the upcoming sessions and needs a reason. The Students modal is read only: kids are enrolled from the Students page or when a demo converts.

## Addendum: Coach assignments (2026-12-01, CLS-04, SESS-05, BR-23, BR-24, BR-27)

**Decision:** BR-23 stays locked. Only a Super Coach holds `coach_assignment:write`; Admin and Coach read. A DB trigger rejects an assignment whose `assigned_by` is not a SUPER_COACH. Admin's Coach Assignments tab is a read-only coverage view.

**Model:** `coach_assignments` (session, coach, role `COACH_1|COACH_2|COACH_3|DEMO|TRAINEE`, status `ACTIVE|REMOVED`, who/when, removal reason). Partial unique indexes: one live row per (session, coach), one live coach per COACH_n slot of a session. Removed rows stay as history.

| ID | Rule |
|---|---|
| A-01 | Only upcoming sessions that are still `SCHEDULED` can be assigned, changed or unassigned (`SESSION_NOT_ASSIGNABLE`). A batch range skips other sessions and reports `skipped`. |
| A-02 | Only an ACTIVE coach whose login holds COACH or SUPER_COACH (`COACH_NOT_ACTIVE`). |
| A-03 | No double booking: a coach cannot hold two live assignments on overlapping SCHEDULED sessions (`COACH_CLASH`, names the other batch and time). All-or-nothing for a range. |
| A-04 | One coach per COACH_1/2/3 slot per session (`ROLE_TAKEN`); DEMO and TRAINEE can be several. Re-assigning the same coach is idempotent (`alreadyAssigned`). |
| A-05 | Swap / role change / unassign need `{confirm, reason}` and are audited; a range assignment writes one audit row and one `COACH_ASSIGNED` event. |
| A-06 | BR-24 (leave): `CoachLeaveChecker` is the plug point (`COACH_ON_LEAVE`); until the leave module exists nobody is on leave. |
| A-07 | Rescheduling a session moves its live assignments to the new session; a coach busy at the new time is dropped and listed in the audit (`coachesDropped`). |
| A-08 | A session with a live assignment is cancelled, never deleted, when its batch schedule changes (S-32). |
| A-09 | C-07: a coach with upcoming assigned sessions cannot be deactivated (`COACH_HAS_UPCOMING_SESSIONS`). |

**API** (`/api/v1/coach-assignments`): `GET /?from&to&centerId&batchId&coachId` (`coach_assignment:read`; a coach only sees their own, a parent gets 403), `GET /summary?from&to` (coverage per batch, load per coach), `GET /availability?sessionId` (write permission), `POST /` `{coachId, role, sessionIds | batchId+from+to(+weekdays)}`, `PATCH /:id`, `DELETE /:id`. Deviation from the LLD: availability is under `/coach-assignments`, and recurrence is the batch's own days (optionally `weekdays`).

**Not built yet:** the Super Coach portal screen that calls the write endpoints; the leave module (BR-24).

## Addendum: Admin Program & Classes screens (2026-12-01)

- **Class Schedules** reads `/sessions` (month + week window, max 62 days) and merges live `/coach-assignments`. Admin can cancel (reason, optional make-up credit) and reschedule (date, times, reason) one upcoming SCHEDULED session. Sessions are never created or edited by hand; they come from the batch (S-xx). The old mock features (create/recurring session, emergency replacement and its history, complete, venue, attachments) were removed: coach cover is the Super Coach's (BR-23) and no API exists for the rest.
- **Sports Programs** uses `/programs` and `/centers`. Program form: name, family, age range (years, stored as months), sessions per term, term weeks, description, status. Not in the schema, so not on the screen: icon, duration (per batch), monthly fee (payments module), eligibility text, per-program centre list (derived from its open batches). Centre form: name, address, venue type, space details, venue manager; close/reopen needs a reason. The "city" and "courts" fields were dropped.
