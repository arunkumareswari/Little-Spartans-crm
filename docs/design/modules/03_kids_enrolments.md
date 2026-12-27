# Module 3: Kids & Enrolments: implementation plan

**Status:** implemented (tasks 1–11; task 12 verification done on the branch) · **Planned:** 29 Nov 2026 · **Branch:** `feat/kids-enrolments` (from `feat/centres-today-nav`)
**Requirements:** CUST-01 (manual onboarding, scope change v1.1 §2), CUST-03, CUST-04, CUST-05, SESS-01, BR-09, BR-11, BR-12, BR-13; DPDP consent (02_business_analysis §5.3).
**Read with:** `docs/requirements/04_scope_change_v1.1.md` §2–3, `docs/design/02_LLD.md` §1.1–1.2 (PARENTS, CHILDREN, GUARDIANSHIPS, CONSENTS, ENROLMENTS), `docs/design/modules/01_batches_sessions.md` (calendar + holidays), `CLAUDE.md`. Where this plan and the LLD differ, **this plan wins**.

> Use `FakeClock` set to `2026-11-29T04:30:00Z` (= Sun 29 Nov 2026, 10:00 IST) for the scenarios in §10. Weekdays, dates and ages there were computed, not guessed.
>
> For the implementer: follow the task order in §9. Every rule in §5 has an ID (`K-xx`). Write a test named after the ID **before** the code. Do not invent behaviour outside this document. If something here is unclear, stop and ask.

---

## 1. Goal

One admin page, **Kids**, holds every child with their parents and enrolments. The admin enrols a new kid in one flow (kid + parent(s) + consent + batch), sees sessions left and the end date (re-enrolment date) for every kid, renews and withdraws enrolments, and filters by branch, program and flag. There is **no separate Parents page**: guardians live inside the kid record. Enrolling creates the parent's login (OTP, already built) and an outbox event for the welcome WhatsApp (sent in Module 7).

## 2. Scope

**In**
- Data: `parents`, `children`, `guardianships`, `consents`, `enrolments`, `id_sequences`.
- Enrol New Kid (one atomic request), with a dry-run **preview** (first session, end date, age at start, age-band check, seats left).
- Kid list with server-side filters, search and pagination; KPI strip; kid detail page.
- Edit kid, edit/add guardian, record consents, read/write encrypted special-needs and medical notes (audited).
- Renew enrolment (re-enrolment, `termNo + 1`), add a second program for the same kid, withdraw enrolment.
- End-date calculation from the real batch calendar, and recalculation when Module 1 changes sessions (holiday declared/removed, cancel, reschedule, batch schedule change).
- Parent user creation (role PARENT, status INVITED, phone only) and outbox events `ENROLMENT_ACTIVATED`, `ENROLMENT_RENEWED`, `ENROLMENT_WITHDRAWN`.

**Out (later modules; leave hooks, not code)**
- Leads → "Mark as Enrolled" (Module 2 calls the same `EnrolmentService.enrolNewKid()`; no `lead_id` column yet, M2 adds it).
- Attendance counts (M5). Until then "sessions used" = counted sessions already finished (§5 K-30).
- Breaks (`ON_BREAK`, end-date extension) and comp credits (M6). Keep `baseEndDate` vs `endDate` so M6 only adds extensions.
- Sending WhatsApp (M7). Parent portal screens (later parent module). Coach roster view (M5).
- Moving a running enrolment to another batch (transfer): **client question Q5**. v1 workaround: withdraw + enrol in the new batch.
- CSV/Excel import of existing kids: **client question Q3**. The API allows a start date up to 30 days back (K-21) so admins can type in kids who already started.
- Payments, fees, invoices (scope change v1.1). Only the optional `paymentNote` free-text field.
- Branch-scoped admins: none. Every ADMIN sees every branch (**Q4**).

## 3. Privacy rules (DPDP Act 2023; apply everywhere)

- Collect only: kid first name, last name (optional), date of birth (needed for age bands), gender (optional), special needs yes/no, notes (optional). Parent: name, mobile, relationship, email (optional). **No** address, school, Aadhaar or photo in this module.
- **Consent is not asked at enrolment** (K-10, client decision 2026-12-27): the forms have no consent boxes and enrolling does not need one. A `consents` row (method `PAPER`) is written only for a consent that was really given, never assumed. Without `WHATSAPP_UTILITY` the parent gets no automatic WhatsApp message.
- `specialNeedsNotes` and `medicalNotes` are encrypted with the existing `FieldCipher` (AES-256-GCM, `lib/field-crypto.ts`). They are **never** in list or detail responses. Only `GET /kids/:id/sensitive` returns them, needs `child_sensitive:read`, and writes an audit entry `child.sensitive.read` on every call.
- The `specialNeeds` **flag** (yes/no) is visible to staff with `customer:list` (it is needed for safe coaching).
- Phone numbers in audit metadata are masked (`maskPhone`). Kid names are not put in `domain_events` payloads: ids only.
- No hard delete of kids, parents or enrolments. Anonymisation is a later data-retention task (**Q6**).

## 4. Data model (Prisma, one migration `kids_enrolments`)

```prisma
enum Relationship { MOTHER FATHER GUARDIAN OTHER }
enum Gender { FEMALE MALE OTHER }
enum ChildStatus { ACTIVE ANONYMISED }            // ANONYMISED: no behaviour yet
enum ConsentPurpose { DATA_PROCESSING PHOTO_VIDEO_CAPTURE WHATSAPP_UTILITY }
enum ConsentMethod { PAPER PORTAL_CHECKBOX }      // PORTAL_CHECKBOX used by the parent module later
enum EnrolmentStatus { ACTIVE WITHDRAWN }         // ON_BREAK added in M6
enum EnrolmentSource { MANUAL }                   // PAYMENT reserved (scope change §3)

model Parent {          // @@map("parents")
  id, userId (unique FK users), fullName, phoneE164 (unique), email?, relationship,
  whatsappOptIn Boolean @default(false), createdAt, updatedAt, createdBy?
}
model Child {           // @@map("children")
  id, code String @unique,            // "LS-2026-0001", K-01
  firstName, lastName?, dob @db.Date, gender?,
  specialNeeds Boolean @default(false),
  specialNeedsNotesEnc Bytes?, medicalNotesEnc Bytes?,
  status ChildStatus @default(ACTIVE), createdAt, updatedAt, createdBy?
  @@index([firstName]) @@index([lastName])
}
model Guardianship {    // @@map("guardianships")
  parentId, childId  @@id([parentId, childId])
  isPrimary Boolean, canConsent Boolean @default(true), createdAt
}
// migration SQL: CREATE UNIQUE INDEX one_primary_guardian ON guardianships(child_id) WHERE is_primary;
model Consent {         // @@map("consents"), append-only in code (no update except withdrawnAt)
  id, childId, parentId, purpose, policyVersion, granted Boolean, method,
  evidenceNote String?,                 // e.g. "Form signed at KK Nagar desk"
  recordedBy (FK users), grantedAt, withdrawnAt?
  @@index([childId, purpose])
}
model Enrolment {       // @@map("enrolments")
  id, childId, batchId, programId,      // programId must equal batch.programId (K-20)
  renewalOfId String? @unique,          // a term is renewed at most once
  termNo Int,                           // 1 = first, 2+ = re-enrolled (BR-12)
  source EnrolmentSource @default(MANUAL), paymentNote String?,
  startDate @db.Date, firstSessionDate @db.Date,
  baseEndDate @db.Date, endDate @db.Date,  // equal in M3; M6 extends endDate
  sessionsTotal Int,
  status EnrolmentStatus @default(ACTIVE),
  ageBandOverrideReason String?,        // K-23
  withdrawnOn @db.Date?, withdrawReason String?,
  activatedBy (FK users), activatedAt, version Int @default(1), createdAt, updatedAt
  @@index([batchId, status]) @@index([childId]) @@index([endDate])
}
model IdSequence {      // @@map("id_sequences")
  name String @id,      // "kid:2026"
  value Int
}
```
Check constraints in the migration SQL: `sessions_total BETWEEN 1 AND 200`, `end_date >= base_end_date`, `base_end_date >= first_session_date`, `first_session_date >= start_date`, `(status = 'WITHDRAWN') = (withdrawn_on IS NOT NULL)`.

New permissions (add to `PERMISSIONS`, grant to **ADMIN only**, seed): `customer:list`, `child_sensitive:read`, `child_sensitive:write`. Existing: `customer:write` (kid/parent edits), `enrolment:write` (enrol, renew, withdraw). Note: PARENT already holds `customer:read`/`customer:write` for its own records later, so **every Module 3 endpoint must also require `customer:list`** (admin-only) to stop a parent reaching admin routes.

## 5. Business rules (each one gets a unit test named by its ID)

### Kid code and identity
- **K-01** Kid code = `LS-<YYYY>-<NNNN>`, YYYY = IST year when the kid is created, NNNN = per-year counter from `id_sequences` (`INSERT … ON CONFLICT DO UPDATE SET value = value + 1 RETURNING value`, inside the same transaction). Padded to 4 digits; 10000+ simply grows (`LS-2026-10000`). Codes are never reused.
- **K-02** `dob` must be in the past and the kid must be under 15 years old at creation (`422 field dob`).

### Parents
- **K-03** Phones are normalised with `normaliseIndianMobile`; invalid → `400 field guardians/N/phone`.
- **K-04** Dedupe by phone: if a `Parent` with that phone exists, **link** that parent (no second parent row, no name overwrite). The preview/lookup tells the admin first (§6 `GET /parents/lookup`).
- **K-05** If the phone belongs to a **staff** user (any role other than PARENT) → `409 PHONE_BELONGS_TO_STAFF` (**Q7**). Never add the PARENT role to a staff account silently.
- **K-06** A new parent gets a `User` (role PARENT, status INVITED, phone only, no password) in the same transaction. OTP login (already built) activates it.
- **K-07** A kid has 1 or 2 guardians, exactly one primary. Two guardians with the same phone → `400`.
- **K-08** Changing a parent's phone changes their login: needs `{confirm: true, reason}`, audit `parent.phone_change` (masked old/new), the new phone must not belong to another user (`409 PHONE_IN_USE`), and all that parent's auth sessions are revoked.
- **K-09** Removing a guardian is allowed only if another guardian stays, and the primary flag moves to the remaining one (confirm + reason + audit).

### Consent
- **K-10** Enrol Kid does not need `consent`. What is sent is recorded for the **primary** guardian; nothing is recorded when it is left out.
- **K-11** Optional consents (`PHOTO_VIDEO_CAPTURE`, `WHATSAPP_UTILITY`) create rows only when ticked. `whatsappOptIn` on the parent follows the WhatsApp consent.
- **K-12** Withdrawing a consent sets `withdrawnAt` (never deletes). Withdrawing `DATA_PROCESSING` is refused while any enrolment is ACTIVE and not ended (`422 CONSENT_IN_USE`): the admin withdraws the enrolment first (**Q6** covers what happens to the data).

### Enrolment create (first, renewal, second program)
- **K-20** Batch must be `ACTIVE`, its centre `ACTIVE`, its program `ACTIVE`. `programId` is taken from the batch (never from the client).
- **K-21** `startDate` must be between **today − 30 days** and **today + 90 days** (IST). Past starts exist for typing in kids who already started (**Q3**).
- **K-22** `firstSessionDate` = the first **counted** session (K-31) on or after `startDate`; none before the batch's `validTo` → `422 BATCH_ENDS_TOO_SOON`.
- **K-23** Age band: age in whole months at `firstSessionDate` vs program `minAgeMonths` ≤ age < `maxAgeMonths`. Outside → allowed only with `ageBandOverrideReason` (≥ 3 chars), else `422 OUTSIDE_AGE_BAND` with `{ageMonths, minAgeMonths, maxAgeMonths}`. The reason is audited.
- **K-24** Capacity: enrolments in the batch that are ACTIVE and whose `[firstSessionDate, endDate]` overlaps the new one's must be `< capacity`, else `422 BATCH_FULL` (admin raises the capacity in Classes → Batches).
- **K-25** No overlapping enrolments for the same kid in the **same program** (ACTIVE, date ranges overlap) → `409 ALREADY_ENROLLED`. Different programs are fine.
- **K-26** Time clash: the kid's other ACTIVE, overlapping enrolments must not share a weekday with overlapping times → `422 TIME_CLASH` (names the other batch).
- **K-27** `sessionsTotal` = the plan's paid weeks x the program's classes per week (extra weeks are for compensation, CP-13); without a plan the batch's term length, else program `defaultSessionsTotal`; allowed 1..200.
- **K-28** Renewal (`renewalOf` given): same kid, previous enrolment not WITHDRAWN and not already renewed (`409 ALREADY_RENEWED`); `termNo = previous.termNo + 1`; batch may differ but must be the **same program family**, otherwise it is a new program (`termNo = 1`, no `renewalOf`). Default `startDate` = the day after the previous `endDate`. Ranges must not overlap (K-25 covers it).
- **K-29** Every create writes audit (`enrolment.create` / `enrolment.renew`) and an outbox event (`ENROLMENT_ACTIVATED` with `{enrolmentId, childId, parentIds, isNewParent}` / `ENROLMENT_RENEWED`) in the same unit of work.

### End date and sessions left (SESS-01)
- **K-30** `endDate` = date of the `sessionsTotal`-th counted session from `firstSessionDate`. `sessionsUsed(today)` = counted sessions whose `endAt` ≤ now (attendance replaces this in M5). `sessionsLeft = sessionsTotal − sessionsUsed`, never below 0.
- **K-31** A session **counts** if status is `SCHEDULED` or `COMPLETED` (including `RESCHEDULE`-origin sessions at their new date), **or** `CANCELLED` with `compCreditGranted = true` (the kid gets a comp instead of an extra date). `HOLIDAY`, `RESCHEDULED` (the moved original) and `CANCELLED` without comp credit do **not** count, so the end date moves out (**Q1** from Module 1 decides if this is right).
- **K-32** Beyond the generated horizon (56 days), the calculator projects dates with Module 1's pure `occurrences()` + `coveringHoliday()` for the batch rule, stopping at the batch `validTo`. Generated sessions win over projected ones for dates that have both. Put this in a pure function `projectCountedDates(rule, sessions, holidays, from, n)` with unit tests.
- **K-33** Recalculate `baseEndDate`/`endDate` (and `firstSessionDate` if the start is in the future) for every ACTIVE enrolment of a batch, in the **same unit of work**, when Module 1 declares/removes a holiday that hits the batch, cancels or reschedules a session, or changes the batch schedule. If a recalculation hits `BATCH_ENDS_TOO_SOON` (batch closed or `validTo` moved earlier), the Module 1 change is **refused** with `422 ENROLMENTS_WOULD_BREAK` listing the count (dry-run endpoints return the same count as a warning). Hook: a port `EnrolmentCalendarListener.batchCalendarChanged(tx, batchId)` that Module 1 services call; container wires the real one. Audit one entry per change (`enrolment.end_date_recalculated`, metadata `{batchId, count}`), not per kid.
- **K-34** Closing a batch with ACTIVE, not-ended enrolments → `422 HAS_ACTIVE_ENROLMENTS` (extends Module 1 S-09).

### Status and flags (derived on read, never stored)
- **K-40** `phase`: `WITHDRAWN` if status WITHDRAWN; `UPCOMING` if today < firstSessionDate; `ENDED` if today > endDate; else `RUNNING`.
- **K-41** `endingSoon` (BR-13) = phase RUNNING and `endDate ≤ today + 14`.
- **K-42** Flags on a kid row: `specialNeeds`; `outsideAgeBand` (current enrolment has `ageBandOverrideReason` **or** today's age is outside the band, BR-11); `reEnrolled` (current enrolment `termNo > 1`, shows "Term N", BR-12).
- **K-43** "Current enrolment" of a kid per program = RUNNING, else UPCOMING, else the latest ENDED/WITHDRAWN.

### Withdraw
- **K-50** Needs `{confirm: true, reason, effectiveDate}`; `effectiveDate` between today − 7 and the enrolment's `endDate`. Sets status WITHDRAWN, `withdrawnOn`, audit `enrolment.withdraw`, outbox `ENROLMENT_WITHDRAWN`. Already withdrawn → `409`. Withdrawn enrolments free their seat from `effectiveDate` (K-24 uses `min(endDate, withdrawnOn)`).
- **K-51** No undo in v1: re-enrol instead.

### Edits
- **K-60** Kid edit (names, dob, gender, specialNeeds) → audit `child.update` with changed field names only (values not logged). Changing `dob` re-evaluates K-23 for RUNNING/UPCOMING enrolments; if one becomes outside the band without a reason, the request needs `ageBandOverrideReason` (`422 OUTSIDE_AGE_BAND`).
- **K-61** Sensitive notes write (`PUT /kids/:id/sensitive`) → audit `child.sensitive.update` (no values). Empty string clears.
- **K-62** `version` on enrolment is checked on renew and withdraw (`409 STALE` on mismatch), as the LLD requires.

## 6. API (all under `/api/v1`, Zod in and out, problem+json errors)

| Method & path | Permission | Notes |
|---|---|---|
| `GET /kids` | `customer:list` | Query: `search` (name, kid code, parent phone digits), `centerId`, `programId`, `phase`, `flag` (`specialNeeds`/`outsideAgeBand`/`reEnrolled`/`endingSoon`), `page`, `limit≤100`. Row: `{id, code, firstName, lastName, ageMonths, specialNeeds, flags[], primaryGuardian{name, phoneE164}, current: {enrolmentId, program{name}, center{id,name}, batch{id,name}, phase, termNo, sessionsTotal, sessionsLeft, endDate} | null}`. Sorted: endingSoon first, then name. |
| `GET /kids/summary` | `customer:list` | `{running, endingSoon, upcoming}` counts (distinct kids), same filters as the list except `phase`/`flag`. |
| `GET /kids/:id` | `customer:list` | Kid + guardians (with masked phone **not** applied: admins need it) + consents + all enrolments (newest first) with derived fields. No notes. |
| `GET /kids/:id/sensitive` | `customer:list` + `child_sensitive:read` | `{specialNeedsNotes, medicalNotes}`; audit every call (K-03 §3). |
| `PUT /kids/:id/sensitive` | `customer:list` + `child_sensitive:write` | K-61. |
| `GET /parents/lookup?phone=` | `customer:list` | `{found: false}` or `{found: true, parentId, fullName, relationship, kids: [{id, code, firstName}]}`, or `409 PHONE_BELONGS_TO_STAFF`. |
| `POST /enrolments/preview` | `customer:list` + `enrolment:write` | `{batchId, startDate, sessionsTotal, dob, childId?}` → `{firstSessionDate, endDate, ageMonths, ageBand{min,max}, outsideAgeBand, seatsLeft, problems[]}`. Never writes. `problems` lists K-24/25/26 conflicts as codes so the UI can warn before submit. |
| `POST /kids` | `customer:list` + `customer:write` + `enrolment:write` | Enrol New Kid: `{child{firstName, lastName?, dob, gender?, specialNeeds, specialNeedsNotes?, medicalNotes?}, guardians[1..2]{phone, fullName, relationship, email?, isPrimary}, consent{dataProcessing: true, photoVideo, whatsapp, evidenceNote?}, enrolment{batchId, startDate, sessionsTotal?, ageBandOverrideReason?, paymentNote?}}` → `201` kid detail. One transaction. |
| `PATCH /kids/:id` | `customer:list` + `customer:write` | K-60. |
| `POST /kids/:id/guardians` | `customer:list` + `customer:write` | Add second guardian (K-04/05/07). |
| `PATCH /kids/:id/guardians/:parentId` | `customer:list` + `customer:write` | Name, relationship, email, `isPrimary`; phone change → K-08 body `{phone, confirm, reason}`. |
| `DELETE /kids/:id/guardians/:parentId` | `customer:list` + `customer:write` | K-09, body `{confirm, reason}`. Removes the link only. |
| `POST /kids/:id/consents` | `customer:list` + `customer:write` | Record a consent (PAPER). |
| `POST /kids/:id/consents/:consentId/withdraw` | `customer:list` + `customer:write` | K-12, `{confirm, reason}`. |
| `POST /kids/:id/enrolments` | `customer:list` + `enrolment:write` | Renew or second program: `{batchId, startDate?, sessionsTotal?, renewalOfId?, renewalVersion?, ageBandOverrideReason?, paymentNote?}`. |
| `POST /enrolments/:id/withdraw` | `customer:list` + `enrolment:write` | K-50, `{confirm, reason, effectiveDate, version}`. |

Every endpoint: integration test for ADMIN allowed and SUPER_COACH / COACH / PARENT → 403, anonymous → 401.

## 7. Backend structure (follow existing patterns exactly)

```
server/src/modules/kids/
  kid-code.ts                 K-01 format (pure) + test
  age.ts                      ageInMonths(dob, onDate), inBand() (pure) + test (K-02, K-23)
  enrolment-calendar.ts       projectCountedDates(), isCounted() (pure) + test (K-30..K-32)
  enrolment-phase.ts          phase(), endingSoon(), flags() (pure) + test (K-40..K-43)
  kid.repository.ts           interface KidRepository, ParentRepository, EnrolmentRepository, ConsentRepository, IdSequenceRepository
  prisma-kid.repository.ts    Prisma implementations (list query does filters + pagination in SQL)
  in-memory-kid.repository.ts for unit tests (like scheduling's in-memory repos)
  enrolment.service.ts        enrolNewKid, preview, addEnrolment (renew/second program), withdraw, recalcForBatch (K-33 listener)
  kid.service.ts              update, guardians, consents, sensitive read/write
  kid.routes.ts               HTTP only; Zod schemas in kid.schemas.ts
server/test/kids.int.test.ts  allowed/denied roles for every endpoint + §10 scenarios
```
- `container.ts` wires repositories, `FieldCipher`, and passes `enrolmentService` as the `EnrolmentCalendarListener` into `HolidayService`, `SessionService`, `BatchService` (constructor arg; their unit tests use a no-op fake).
- Every write goes through `UnitOfWork` so the change, the audit row and the outbox event commit together.
- `domain_events` types: `ENROLMENT_ACTIVATED`, `ENROLMENT_RENEWED`, `ENROLMENT_WITHDRAWN` (payload ids only).

## 8. Frontend (`web/src/features/kids/`)

Use `ui-ux-pro-max` and `react-best-practices`; components < ~300 lines; register `'/admin/kids'` in `router.tsx` `PAGES` (the page owns `kids/:id` sub-route).

- **`KidsPage`**: KPI strip of **3 real counts only** from `/kids/summary`: *Running*, *Ending in 14 days*, *Starting soon* (upcoming). Each card is a button that applies the matching filter. ("On break" is added by Module 6; no placeholder card now.)
- **Filters bar**: search; Branch select (all centres from `/centers`, inactive ones labelled "(closed)"; dynamic, nothing hard-coded); Program select; Phase chips; Flag chips. Filters live in the URL query string so links can be shared and Back works.
- **Kid list**: cards on mobile, table on ≥ `lg`. Columns: Kid (name, code, age "4 y 8 m"), Program · Batch, Branch, Sessions left (`18 of 24`), End date (amber when ending soon), Flags (chips with icon **and** text: "Special needs", "Outside age band", "Term 2"), Parent (name + `tel:` link). Row → kid page. Honest empty states.
- **`EnrolKidDialog`** (stepper, nothing saved before the last step): 1 Kid → 2 Parent(s) (phone first; on blur call `/parents/lookup`; if found, show "Existing parent: Priya (mother of Aarav LS-2026-0003). This kid will be linked." and lock the name fields) → 3 Class (branch → program → batch filtered by the kid's age band, mark outside-band batches; start date; sessions; live `/enrolments/preview` showing first session, end date, seats left, warnings; override reason field appears only if outside the band) → 4 Consent & review (required data-processing checkbox with the paper-form wording, optional photo/video and WhatsApp, payment note) → **Enrol Kid**. Server field errors map back to the right step.
- **`KidDetailPage`** (`/admin/kids/:id`): header (name, code, age, flags); sections: *Enrolments* (current first, term chips, sessions left, end date, Renew / Withdraw buttons, history list), *Parents* (cards with call/WhatsApp links, Edit, Add second parent, Remove), *Consents* (list with date/method, Record, Withdraw), *Care notes* (hidden by default; "Show notes" button calls `/sensitive` and says "Viewing is logged"; Edit).
- **`RenewDialog`**, **`WithdrawDialog`** (uses `ConfirmChangeDialog` pattern + effective date), **`GuardianDialog`**, **`EditKidDialog`**. All sensitive changes: confirm + reason.
- `navigation.ts`: Kids item already exists; summary text stays.

## 9. Task order for the implementer (one commit each, all checks green)

1. Prisma models + migration + check constraints + partial unique index; permissions + seed; `id_sequences`.
2. Pure functions with tests: `kid-code`, `age`, `enrolment-calendar`, `enrolment-phase` (K-01, K-02, K-23, K-30..K-32, K-40..K-43).
3. Repositories (interfaces, Prisma, in-memory).
4. `EnrolmentService.preview` + `enrolNewKid` (K-03..K-07, K-10, K-11, K-20..K-29) with unit tests.
5. `addEnrolment` (renew / second program, K-28, K-62) + `withdraw` (K-50, K-51).
6. `KidService`: edits, guardians (K-08, K-09), consents (K-12), sensitive notes (K-60, K-61).
7. K-33/K-34: listener port into Module 1 services; tests in both modules (existing Module 1 tests must stay green).
8. Routes + Zod schemas + `kids.int.test.ts` (every endpoint allowed/denied + §10).
9. Web: `api.ts` hooks, `KidsPage` (KPI strip, filters, list).
10. Web: `EnrolKidDialog`.
11. Web: `KidDetailPage` + dialogs.
12. Browser check against the real API (scenarios S1–S4 below), screenshots at mobile and desktop width, update `docs/README.md`, push.

## 10. Acceptance scenarios (clock: Sun 29 Nov 2026, 10:00 IST)

Setup: batch **"Gamers Tue/Thu 17:00"** at KK Nagar, program Multi-Sports Gamers (42–60 months), capacity 2, `validFrom` 2026-12-01, open-ended. Global holidays on **Thu 24 Dec 2026** and **Thu 31 Dec 2026**.

- **S1 Enrol new kid.** Aarav, dob **2022-03-10**, parent Priya (new phone), start **2026-12-01**, 24 sessions. Preview: first session **Tue 1 Dec 2026**, age **56 months** (in band), seats left 2, end date **Thu 25 Feb 2027** (without the two holidays it would be Thu 18 Feb 2027; the 24 dates go beyond the 56-day horizon that ends 2027-01-25, so K-32 projection is exercised). Create → code `LS-2026-0001`, parent user INVITED, consent row, audit + `ENROLMENT_ACTIVATED` event.
- **S2 Age band.** Meera, dob **2021-06-15** → age **65 months** at 1 Dec 2026 → `422 OUTSIDE_AGE_BAND`; with an override reason → created, flag "Outside age band"; second kid fills the batch, third → `422 BATCH_FULL`.
- **S3 Holiday moves the end date** (after S1). Declare a global holiday on **Tue 5 Jan 2027** → Aarav's end date becomes **Tue 2 Mar 2027** (the next Tue/Thu after Thu 25 Feb), one audit entry `enrolment.end_date_recalculated`. Removing the holiday puts it back to Thu 25 Feb 2027.
- **S4 Dedupe + renew + withdraw** (after S1, without S3). Enrol Aarav's sister Diya, dob **2022-08-01** (**52 months** at 1 Dec 2026, in band), with Priya's phone → lookup shows Priya + Aarav, no new parent row. Renew Aarav: default start **Fri 26 Feb 2027** → first session **Tue 2 Mar 2027**, `termNo` 2, flag "Term 2". Withdraw Diya with a reason → phase WITHDRAWN, seat freed.
- Each scenario starts from the setup plus the scenarios it names.
- **RBAC:** SUPER_COACH, COACH, PARENT get 403 on every endpoint; anonymous 401. `GET /kids/:id/sensitive` writes an audit row each time.

> All dates and ages above were computed with Python on 29 Nov 2026.

## 10b. Implementation notes (deviations and decisions, 29 Nov 2026)

- Service-level rules live as pure functions with one test per rule ID (`enrolment-rules.ts`, `enrolment-calendar.ts`, `enrolment-phase.ts`, `age.ts`, `kid-code.ts`: 28 tests). Orchestration (K-04…K-12, K-20…K-34, K-50, K-60…K-62) is covered by `server/test/kids.int.test.ts` against the real database, as in Module 1.
- Module 1 calls Module 3 through the port `EnrolmentCalendarListener` (`scheduling/enrolment-listener.ts`), optional in each constructor, so Module 1 unit tests are unchanged. Holiday **dry-run** does not report "would break enrolments" yet (only the real declare refuses).
- The list endpoint loads matching kids with their enrolments and derives phase, flags and sessions left in memory, then pages. Fine for a few thousand kids; move to SQL if the academy outgrows it.
- Withdraw sets the effective date; no `sessions_left` is shown for withdrawn terms.
- New permissions need the seed to run once after deploy (see `docs/deployment.md`).
- Found in the browser check: the parent lookup resolved after the admin had typed a name and overwrote it (stale state). Fixed with functional updates, with a regression test.

## 10c. Parent sign-in change (29 Nov 2026, owner decision)

Parents can now sign in with **email + password** as well as the WhatsApp code (BR-08 original). Parents never use an authenticator app (TOTP stays for ADMIN and SUPER_COACH only, configurable with `MFA_REQUIRED_ROLES`; production forces it for ADMIN).
- Password minimum: **8 characters for every role** (`PASSWORD_MIN_LENGTH`, never below 8). Easy passwords (12345678, password, aaaaaaaa, …) are refused for everyone; the existing 15-minute lockout and login rate limit apply.
- The admin never sets a parent's password. Kid record → Parents → **Send login link** creates a one-time 72-hour link (also emailed when email is configured) and offers copy and WhatsApp share. Needs the parent's email (entered at enrolment, or edited later). The link is never written to the audit log (`guardian.invite` records only the parent id).
- Emails are unique across accounts (`EMAIL_IN_USE`).

## 11. Questions for the client (do not block Module 3)

- **Q1** (from Module 1) LS-cancelled session: comp credit **or** extended end date? Plan: comp credit → counts; no credit → end date extends (K-31).
- **Q2** Age bands for Little Flippers, Little Yogis and The Art of Falling (seed has a 1.5–10 year placeholder; the website camp says 5–14).
- **Q3** Do you have existing kids in Excel/Google Sheets? We can build an import (with consent forms) after this module.
- **Q4** Should some admins see only their own branch?
- **Q5** When a kid moves to another batch or branch mid-term, keep the same enrolment (sessions left carry over)?
- **Q6** How long do we keep data of kids who left (DPDP retention)? Then we anonymise.
- **Q7** Can a staff member (coach) also be a parent with their own login?
- **Q8** Is 24 sessions the right default for every program, and is the renewal start "right after the previous end date"?

## Addendum 1 Dec 2026: People Management (Students page) on the API
- The Students page reads `GET /kids` (rows now carry `gender`) and opens `GET /kids/:id` (now carries `lead: {id, code}`, the enquiry the kid was converted from) plus `GET /kids/:id/sensitive` (medical notes, own permission; hidden when the role lacks it).
- Edit: `PATCH /kids/:id` (name, DOB, gender), `PATCH /kids/:id/guardians/:parentId` (name, email; the mobile is the parent's login and is not edited), `PUT /kids/:id/sensitive`. Program, centre and batch are not edited on the kid: they change through enrolment.
- No hard delete. The trash action is a withdrawal with reason and effective date (`POST /enrolments/:id/withdraw`, audited). Status shown on the page is derived from the enrolment phase (Active / Ended / Withdrawn), never stored.
- Fees, rank and badges belong to other modules and are shown empty until those exist.
