# Module 2: Leads & Demos: implementation plan

**Status:** backend done (tasks 1-8, 343 server tests pass); frontend (task 9) next · **Planned:** 29 Nov 2026 · **Branch:** `feat/leads-demos`
**Requirements:** LEAD-01..07, DEMO-01 (admin side), DEMO-02, DEMO-03, DEMO-06 (admin marks), BR-01..04, BR-06 (event only), BR-07 (later), PLAT-04 (lost job).
**Read with:** `docs/requirements/02_business_analysis.md` §3.1, `docs/design/02_LLD.md` §1.2 (LEADS, LEAD_ACTIVITIES, DEMO_BOOKINGS), §2.2 (public), §2.3 (leads, demos), §3.1-3.2 (state machines), `docs/engineering/*`.
**Wires UI pages:** Admin → Academy Management → **Enquiries** (`EnquiryManagement.jsx`) and **Demo** (`DemoManagementModule.jsx`), plus a NEW public enquiry form (new screen, matches the login-page look).

## 1. Business flow (owner's words, mapped to rules)
1. The academy sends a customer the web form link on WhatsApp (sent by hand for now). The customer fills the form; a lead appears in **Enquiries** (priority "call back").
2. Admin calls and books a **Demo** (centre, programme, date, time) → lead = **Demo Requested**.
3. On demo day the child attends the live class. Admin marks:
   - **Attended** → lead = **Demo Attended** (conversion follow-up by admin).
   - **Did not attend** → demo = No-show, lead = **Demo No-show** (admin can rebook).
   - Parent says "I do not want the demo" → admin cancels with **Lost demo request**: demo = Cancelled, lead = **Lost** (reason saved).
4. No response after the demo (or at any open stage) → lead becomes **Stale** after 14 days and **Lost** after 30 days (decision 29 Nov: requirements numbers, not the old 5-day UI rule).

## 2. Scope
**In:** tables `leads`, `lead_activities`, `demo_bookings`; public form endpoint; admin lead list/detail/manual entry/edit/activity/stage; admin demo book/rebook/cancel/mark; nightly lost job; audit + outbox events; Enquiries and Demo pages wired; public form page.
**Out (later):** WhatsApp sending (Module 7; events are written to `domain_events`), coach attendance sheet marking (Module 5 calls the same `DemoService.mark()`), public self-booking of slots (DEMO-01 web side), "Mark as Enrolled" (calls `EnrolmentService.enrolNewKid()`, plan 03; `lead_id` on enrolments added then), CSV import/export, WhatsApp/Instagram auto capture, BI.

### Deviations from the LLD (flagged, per CLAUDE.md)
| LLD | This module | Why |
|---|---|---|
| `demo_bookings.session_id` required | Optional. A demo stores `center_id, program_id, demo_date, start_time`. `session_id` is filled when Module 5 links it to a roster | No batches or sessions exist yet (0 rows), so a session-bound demo cannot be booked |
| `leads.is_active` stored, updated nightly | **Derived on read** (`isStale`) from `last_response_at` | `engineering/01` rule 5 (derived values are computed, not stored) |
| Active/Inactive based on `created_at` (BR-01) | Based on **last response** (starts at created date) | Owner: "attended, no response → stale". BA open question 15 stays open |
| Coach marks demo | **Admin** marks (confirm only for override) | Owner decision 29 Nov; the same `DemoService.mark()` is called by Module 5 later |

## 3. Data (migration `leads_demos`)
- `leads`: id, source (WEBSITE/WHATSAPP/INSTAGRAM/PHONE/WALK_IN/REFERRAL), source_ref, parent_name, phone_e164, email, child_name, child_age_months, program_interest_id, preferred_center_id, stage (NEW/CONTACTED/DEMO_REQUESTED/DEMO_ATTENDED/DEMO_NO_SHOW/CONVERTED/LOST/CLOSED), priority_flag, last_response_at, lost_reason, closed_reason, consent_at (DPDP, web form), notes, created_by, version, created_at, updated_at, deleted_at.
  - DB constraints: partial UNIQUE (`phone_e164`) where stage is open (NEW, CONTACTED, DEMO_REQUESTED, DEMO_ATTENDED, DEMO_NO_SHOW); CHECK `child_age_months` 0..216; CHECK lost needs `lost_reason`, closed needs `closed_reason`.
- `lead_activities`: id, lead_id, type (CALL/NOTE/WHATSAPP_OUT/WHATSAPP_IN/STAGE_CHANGE/SYSTEM), body, counts_as_response, actor_user_id, occurred_at.
- `demo_bookings`: id, lead_id, center_id, program_id, session_id (nullable), demo_date (date), start_time (text HH:MM), child_name, child_age_months, status (BOOKED/ATTENDED/NO_SHOW/CANCELLED/RESCHEDULED), booked_via (ADMIN/WEBSITE/WHATSAPP), rebook_of_id, cancel_reason, marked_by, marked_at, created_by, created_at, updated_at.
  - DB constraints: partial UNIQUE (`lead_id`) where status = BOOKED (one live demo per lead).
- Phone is personal data: masked in logs and audit; children's data limited to name and age (DPDP).

## 4. Rules (each has a test named with its ID)
| ID | Rule | Source |
|---|---|---|
| L-01 | Phone normalised to +91 E.164; invalid phone refused | existing `normaliseIndianMobile` |
| L-02 | Web form creates a lead: source WEBSITE, stage NEW, `priority_flag` true; consent required | LEAD-05, LEAD-06 |
| L-03 | One open lead per phone: a second submission merges into the open lead (activity added, response timer reset), never a duplicate. A phone whose lead is Lost/Closed/Converted gets a new lead | BR-04 |
| L-04 | Admin manual lead: source PHONE/WALK_IN/INSTAGRAM/REFERRAL/WHATSAPP, no priority flag | LEAD-07/08 |
| L-05 | **Stale** = open stage and `now - last_response_at >= 14 days` (derived) | BR-01 (owner) |
| L-06 | Job: open stage and `now - last_response_at >= 30 days` → LOST, reason "No response for 30 days", audit actor = system, event; idempotent | BR-02, PLAT-04 |
| L-07 | Activity with `countsAsResponse` resets `last_response_at`; stage changes and demo events also reset it | BR-02 |
| L-08 | Manual stage: CONTACTED, CLOSED (reason), LOST (reason), reopen from CLOSED/LOST to CONTACTED (reason). CONVERTED only through enrolment (not here) | LLD 3.1 |
| L-09 | First CALL activity or CONTACTED clears `priority_flag` | LEAD-06 |
| L-10 | Edits use optimistic `version`; stale write = 409 `STALE` | engineering/03 |
| D-01 | Book: lead open (not Lost/Closed/Converted), no live demo, date today or later (IST), centre and programme active, child age inside the programme band → lead DEMO_REQUESTED | DEMO-02, LLD DemoService.book |
| D-02 | One live (BOOKED) demo per lead (also a DB index) | LLD |
| D-03 | Rebook from BOOKED or NO_SHOW: old booking → RESCHEDULED, new booking linked with `rebook_of_id`, lead DEMO_REQUESTED | DEMO-08 |
| D-04 | Mark Attended / No-show only on or after the demo date (IST); only from BOOKED; lead → DEMO_ATTENDED / DEMO_NO_SHOW | DEMO-06 |
| D-05 | Override Attended ↔ No-show needs `{confirm, reason}`, audited; lead stage follows only while the lead is still in a demo stage | BA §1 matrix |
| D-06 | Cancel BOOKED demo: `loseLead=false` → lead CONTACTED; `loseLead=true` ("Lost demo request") → lead LOST with reason. Needs `{confirm, reason}` | owner |
| D-07 | Every lead/demo change = one transaction with its audit row and outbox event (`LEAD_CAPTURED`, `DEMO_BOOKED`, `DEMO_ATTENDED`, `DEMO_NO_SHOW`, `DEMO_CANCELLED`, `LEAD_LOST`) | engineering/03 |
| D-08 | Double click safe: mark/cancel update `WHERE status = 'BOOKED'`; zero rows → 409 | engineering/03 |

## 5. API (LLD 2.2, 2.3; `/api/v1`)
| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/public/centers`, `/public/programs` | public | Active only, minimal fields, for the form drop-downs |
| POST | `/public/enquiries` | public, rate-limited | Honeypot field; response never reveals whether the phone already existed |
| GET | `/leads` | `lead:read` | filters: `stage, source, status (active/stale), priority, centerId, programId, q, page, limit`; returns `isStale`, `daysSinceResponse` |
| POST | `/leads` | `lead:write` | manual lead |
| GET / PATCH | `/leads/:id` | `lead:read` / `lead:write` | detail with activities and demos; PATCH needs `version` |
| POST | `/leads/:id/activities` | `lead:write` | log call/note |
| POST | `/leads/:id/stage` | `lead:write` | CONTACTED / CLOSED / LOST / reopen; reasons required |
| GET | `/demos` | `demo:read` | filters: `centerId, programId, dateFrom, dateTo, status, leadId` |
| POST | `/demos` | `demo:write` | book for a lead |
| POST | `/demos/:id/rebook`, `/cancel`, `/mark` | `demo:write` | `cancel`/override need `{confirm, reason}` |
Roles: ADMIN has all of the above (already in `permissions.ts`). Super coach gets `demo:read` only. Denied-role tests required.

## 6. Tasks
1. Schema + migration (with the partial indexes and CHECKs). 2. Pure rules `lead-rules.ts` (+tests L-05, L-06 thresholds, phone). 3. Repositories (interface + Prisma) and fakes. 4. `LeadService`, `DemoService`, `LeadAgeingService` (+unit tests per rule ID). 5. Routes + Zod schemas. 6. Wire `container.ts`, `app.ts`, `unit-of-work.ts`, new event types. 7. Job `npm run job:leads`. 8. Integration tests incl. denied roles and races. 9. Frontend: `src/services/leads.js`, `src/services/demos.js`, wire Enquiries, then Demo, then the public form page. 10. Checklist in `docs/engineering/05_testing_and_workflow.md`.

## Addendum (30 Nov 2026): enrolling a lead, demo coach, conversion stage

- **L-12 Enrol a lead.** `POST /kids` takes an optional `leadId`. In the same transaction the lead becomes `CONVERTED`, `enrolments.lead_id` links the two, a lead activity "Enrolled as LS-…" is written, plus audit `lead.convert` and event `LEAD_CONVERTED`. Refused when the lead is already converted (409 `LEAD_ALREADY_CONVERTED`), is Lost/Closed (422 `LEAD_NOT_OPEN`, reopen first) or still has a booked demo (422 `LEAD_HAS_LIVE_DEMO`, mark or cancel it first). Nothing is saved when any check fails.
- **D-09 Demo coach.** `demo_bookings.coach_id` (active COACH or SUPER_COACH user). `GET /demos/coaches`, `POST /demos/:id/coach {coachId|null}`; only while the demo is `BOOKED`; audit `demo.coach`. A re-booking starts without a coach.
- **Conversion stage (Demo page)** is derived, never stored: Pending Demo, Demo Attended, Demo Absent, Re-demo Requested, Converted to Student, Not Converted. Choosing a stage in the dropdown performs the matching action (mark demo, close lead, open re-book, open the enrol dialog).
- Tests: `server/test/leads.int.test.ts` (L-12, D-09). Server suite: 356 pass.

- **D-03 (revised 30 Nov 2026, again).** Reschedule moves the SAME booking (code never changes, `reschedule_count` +1, coach cleared, audit `demo.reschedule`, event `DEMO_RESCHEDULED`): `POST /demos/:id/reschedule`, booked demos only. A re-demo is a NEW booking coded `<root>-R<n>` after the first demo is over (attended, no-show or cancelled): `POST /demos/:id/redemo`. The old `/rebook` is removed. Migration `demo_reschedule_in_place` folded earlier RESCHEDULED chains into one row. Server suite: 359 pass.
- **D-03b (final).** A re-demo does NOT create a new row. `POST /demos/:id/redemo` books the SAME demo again once it is over (attended, no-show or cancelled): new slot, status back to `BOOKED`, `redemo_count` +1, marks and coach cleared, lead back to `DEMO_REQUESTED`; what happened before stays in the audit log (`demo.redemo`, with the previous status) and the lead activity. A lead has exactly one demo row (`DEMO_ALREADY_EXISTS` otherwise). `rebook_of_id` and the `-R<n>` codes were dropped (migration `redemo_in_place`). The Demo page shows "Rescheduled ×n" and "Re-demo ×n" on the one row. Server suite: 360 pass.
- **D-03 (final, 30 Nov 2026).** "Reschedule" and "re-demo" are the same thing: the parent cannot come and picks another day. There is ONE action, `POST /demos/:id/reschedule`, and ONE counter (`reschedule_count`, shown "Rescheduled ×n", any number of times). It works while the demo is booked and also after it was missed or cancelled (it is booked again, the lead goes back to `DEMO_REQUESTED`); an attended demo cannot be moved. The coach is cleared; earlier outcomes stay in the audit log. "Re-demo Requested" on the Demo page is only the conversion-stage label of a rescheduled, booked demo. `/redemo`, `redemo_count`, `rebook_of_id` and `-R<n>` codes are gone (migrations `redemo_in_place`, `one_reschedule`). A lead has one demo row. Server suite: 359 pass.

## D-10: the coach marks their own demos (2026-12-07)

The co-developer's coach screen added a Demo Attendance tab (A/P per demo). Until now only the Admin could mark a demo (`demo:write`), and a coach could list every demo with the parent's full number.

- A coach (`demo:mark`, new) may mark a demo the Admin gave them (`coachId` is their user), on or after the demo day (D-04), once. Changing a mark stays with the Admin (D-05), so a coach gets `ASK_ADMIN_TO_CHANGE`.
- `GET /demos` gives a coach only the demos given to them, with the parent's number masked. The Admin and the Super Coach see all, as before.
- Tests: `test/leads.int.test.ts` ("the coach marks their own demos").

## D-11: the class's coaches see its demos (2026-12-26)

- A demo is booked on a real class time, so its coaches are the ACTIVE coaches of the class at the same centre, program, day and start time (`classCoaches`, worked out on every read, never stored): one, two or more, and a replaced coach is swapped by itself.
- Those coaches see the demo in Kids Attendance > Demos and may mark it once (D-10 rules). A coach given by the Admin (D-09) sees it too, which covers a demo at a time with no class.
- The Super Coach has a view-only Demos page for every centre. Test: `test/leads.int.test.ts` (D-11).
