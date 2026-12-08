# Module 4: Coaches (master, profile, KYC)

Scope of this slice: COACH-01 (onboard), COACH-02 (master list), profile edits, deactivate / reactivate, and the restricted KYC fields (Aadhaar, PAN, bank). Out of scope for now: documents upload, pay rates, leave, ratings, training, session assignment (BR-23, the Super Coach owns it, built with Scheduling).

## Model

A coach is a login (`users`, role `COACH` or `SUPER_COACH`) plus a profile (`coaches`, 1:1 with the user). KYC lives in `coach_sensitive`, AES-256-GCM encrypted per field, reachable only through `CoachSensitiveService`.

| Table | Notes |
|---|---|
| `coaches` | `code` COACH-0001 (counter `coach`), dob, gender, address, whatsapp, specialization, experience_years, qualifications, skills[], employment_type, joined_on, status (`ACTIVE`/`ON_LEAVE`/`LEFT`), left_on/left_reason, `version` |
| `coach_sensitive` | aadhaar, pan, bank_account, ifsc, bank_name, account_holder: all encrypted `bytea`, plus updated_at/updated_by |

## Rules

- **C-01** Onboarding is one transaction: user (status INVITED) + profile + audit `coach.create` + event `COACH_CREATED`. The invite link is issued after the commit (it can be re-sent: `POST /coaches/:id/invite`).
- **C-02** Email and mobile are unique across all accounts (staff and parents). Mobile is required and normalised to E.164.
- **C-03** Roles: `COACH` (default) or `SUPER_COACH`. Admin rights are not granted here (Access Management does that).
- **C-04** Code `COACH-0001`, never reused.
- **C-05** A coach must be at least 16 and born in the past; experience 0 to 60 years; up to 20 skills.
- **C-06** Edits carry `version` (409 `VERSION_CONFLICT` when stale). The edit is audited with the field names changed.
- **C-07** Deactivate (`LEFT`) needs `{confirm, reason}`: suspends the login, signs the person out everywhere, stamps `left_on`/`left_reason`. Refused while the coach still has booked demos from today on (`COACH_HAS_UPCOMING_DEMOS`): reassign them first. An account that also holds the ADMIN role is managed in Access Management (`COACH_IS_ADMIN`).
- **C-08** Reactivate needs `{confirm, reason}`: back to `ACTIVE`; the login returns to `ACTIVE` when the person had set a password, otherwise `INVITED`.
- **C-09** KYC formats: Aadhaar 12 digits (not starting 0 or 1), PAN `AAAAA9999A`, IFSC `AAAA0XXXXXX`, account number 9 to 18 digits. Stored encrypted, never in list or detail responses.
- **C-10** KYC read is masked by default (last 4 visible). `?reveal=true` returns the full values, needs the admin permission and writes audit `VIEW_SENSITIVE` (the step-up authenticator code of LLD 2.4 comes with the MFA step-up work). KYC write needs `{confirm, reason}` and audits field names only, never values.

## Who sees what (BR-26)

| Caller | List / detail | KYC |
|---|---|---|
| Admin (`coach:write`) | everything incl. dob, address | masked, or full with reveal (`coach_sensitive:read`) |
| Super Coach | name, code, contact, specialization, experience, skills, status: no dob, address, KYC | none |
| Coach | own record only | own, masked only (never reveal) |

## API (`/api/v1/coaches`)

| Method | Path | Permission |
|---|---|---|
| GET | `/` | `coach:read` (search, status, role, page) |
| GET | `/:id` | `coach:read` |
| POST | `/` | `coach:write` |
| PATCH | `/:id` | `coach:write` |
| POST | `/:id/deactivate`, `/:id/reactivate` | `coach:write` |
| POST | `/:id/invite` | `coach:write` |
| GET | `/:id/sensitive` | `coach_sensitive:read` |
| PUT | `/:id/sensitive` | `coach_sensitive:write` |

## Addendum: Coach Management page wire (2026-12-01)

- `coaches.certification` (headline certification on the card) and an encrypted `branch` in `coach_sensitive` were added for the page (migration `20261201120000_coach_certification_branch`).
- `GET /coaches/:id/audit` (permission `audit:read`) returns the coach history newest first: onboarding, edits, leave/return, KYC changes and reveals, with who did it. Values of KYC fields are never in it.
- UI: documents, photo, salary/pay rates, rating and active batches are not part of this module yet and show "coming soon" or "—" (never invented). Deactivate/Activate asks for a reason. The email is the login and is not edited on the page. The invite link is shown once after onboarding and can be re-issued while the coach is still INVITED.

## Addendum: Coach leave (COACH-04, BR-24, BR-25)
Table `coach_leaves` (statuses PENDING_SUPER_COACH, RETURNED, REJECTED_BY_SUPER_COACH, PENDING_ADMIN, APPROVED, REJECTED, CANCELLED). Module `server/src/modules/leave/`.
- LV-01 A coach requests leave from today on; a half day is one day with MORNING or EVENING (also a DB check).
- LV-02 No overlap with the coach's other live leave (409 `LEAVE_OVERLAP`).
- LV-03 Super Coach review: RECOMMEND to the Admin, RETURN (comment required), REJECT (comment required).
- LV-04 A returned leave is edited by its coach and goes back to the Super Coach.
- LV-05 Admin decision on a recommended leave: APPROVE, or REJECT (comment required).
- LV-06 The coach cancels their own leave: pending and returned any time, approved only before it starts.
- LV-07 Approved leave is the real `CoachLeaveChecker`: the coach cannot be assigned on those dates (BR-24). On approval the response carries `conflicts` (assignments already in the range) and a `LEAVE_CONFLICT` event is written. A half day also takes the coach off that whole day (session time is not compared).

API: `GET /coach-leaves`, `GET /coach-leaves/calendar`, `POST /coach-leaves`, `PATCH /coach-leaves/:id`, `POST /coach-leaves/:id/review`, `POST /coach-leaves/:id/decision`, `POST /coach-leaves/:id/cancel`.
Not built: student leave, notification delivery of the alert (only the event), an attachment on the request.
Screens: one shared `portals/common/CoachLeaveRequestsManager.jsx` with `mode` coach / super_coach / admin (the old 1731-line mock version is replaced).

## Addendum: Faculty issues (2026-12-08)
Table `coach_issues` (types PUNCTUALITY, CURRICULUM, PARENT_INTERACTION, EQUIPMENT, OTHER; priorities LOW to CRITICAL; statuses OPEN, RESOLVED). Migration `20261220100000_coach_issues`, module `server/src/modules/coach-issues/`.
- CI-01 Only the Super Coach reports an issue (`coach_issue:report`), about an existing coach who has not left (`COACH_LEFT`).
- CI-02 A description is required; the centre is optional and must exist when given.
- CI-03 The Admin and the Super Coach read every issue (`coach_issue:read`); a coach never sees issues about them.
- CI-04 Only the Admin resolves an open issue, with a note (`coach_issue:resolve`); a second resolve is `ISSUE_NOT_OPEN`.
- CI-05 Reporting and resolving are audited (`coach_issue.report`, `coach_issue.resolve`).

API: `GET /coach-issues?status&coachId`, `POST /coach-issues`, `POST /coach-issues/:id/resolve`.
Screens: the Super Coach's "Report Faculty Issue" form (dashboard coach rows); Admin > Attendance Management > Faculty Issues (`AdminFacultyIssuesTab`, added 2026-12-08, owner decision): Open / Resolved / All, search, Resolve with a required note. Not built: notifying the Admin.
