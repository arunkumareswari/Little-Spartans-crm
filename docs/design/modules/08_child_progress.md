# Module 8: Child Progress (PROG-01..04)

Status: **Slices 1 (quarterly evaluation) and 2 (badges and milestones) built 2026-12-17; slices 3 and 4 not built.** Written 2026-12-14 from the existing screens (the frontend is the base) and LLD §1.5 / §2.10.
Out of scope for this slice: MOBAK (PROG-06), quarterly certificate PDF (PROG-05), monthly reviews (CURR-06), session photos (CURR-07), lesson plans and session focus (CURR-01..05).

## What the screens do today (and what the LLD says)
| Screen | What it does | LLD |
|---|---|---|
| Coach > Evaluations (`ChildEvaluationModule`) | Per child, per **quarter**: star ratings 1 to 5 on four skills (Balance, Jumping & Landing, Throwing & Catching, Running), a note per skill, strengths, improvement areas, next-session focus, coach observation. Save draft, submit to the Super Coach. | PROG-01 describes a per-session milestone grid. **Differs.** |
| Super Coach > Evaluation Review | Queue of submitted evaluations. The Super Coach may change a rating, then approve (published to the parent) or return with a reason. | PROG-02 (confirm before the parent sees it). Matches. |
| Admin > Evaluation Reviews | Today approves or returns. Traceability §3 #22: **make it view-only**. | BA matrix: Admin views. |
| Child journey: badges and milestones | Badge catalogue per program, locked / in progress / completed, milestones the coach marks and the Super Coach confirms. | PROG-03, tables `badges`, `milestones`, `child_badges`, `child_milestones`. |
| Child journey: radar | Nine axes scored 0 to 100 (Balance, Coordination, Agility, Strength, Flexibility, Stamina, Focus, Confidence, Instructions). | PROG-04, `observation_traits`, `observations`. |

## Decision: follow the screens
The quarterly skill evaluation is what the coach and Super Coach use, so it is built as the screen has it (`child_evaluations`), not as the per-session grid in the LLD. The badge/milestone tracker and the radar follow in later slices. This is a deviation from the LLD and from PROG-01's wording ("per session"); it is flagged for the client.

## Slices
1. **Quarterly evaluation** (this document, below): coach writes, Super Coach confirms or returns, Admin views, "My Performance" counts.
2. Badges and milestones: catalogue, coach marks, Super Coach confirms, progress %.
3. Radar observations.
4. Parent view of confirmed results (with the Parent portal).

## Slice 1: quarterly evaluation

### Tables
- `evaluation_skills`: the skills the form asks about. `id, name, description, sequence, status ACTIVE/INACTIVE`. Super Coach manages them. The four skills of the current screen are inserted by the migration as ordinary rows (editable, not in code), because the client's list is still pending.
- `child_evaluations`: one per child per quarter. `id, child_id, period ("2026-Q4"), batch_id (the batch the coach evaluated in), coach_id (author), status DRAFT/SUBMITTED/CONFIRMED/RETURNED, strengths, improvement_areas, next_session_focus, coach_observation, overall (average of the confirmed ratings, 1 decimal), submitted_at, reviewed_by, reviewed_at, review_note, version`. Unique `(child_id, period)`.
- `child_evaluation_scores`: `evaluation_id, skill_id, coach_rating (1..5), final_rating (1..5, null until the Super Coach confirms or changes it), notes`. Primary key `(evaluation_id, skill_id)`.

### Rules
| ID | Rule |
|---|---|
| EV-01 | Only a coach writes an evaluation, for a child enrolled in a batch the coach is assigned to this quarter (`NOT_YOUR_CHILD`). |
| EV-02 | One evaluation per child per quarter. A coach edits their own `DRAFT` or `RETURNED` one; a `SUBMITTED` or `CONFIRMED` one is read only (`EVALUATION_LOCKED`). |
| EV-03 | Ratings are whole numbers 1 to 5 and only for active skills. To submit, every active skill needs a rating (`INCOMPLETE_EVALUATION`). A draft may be partial. |
| EV-04 | The quarter has started (not a future one). |
| EV-05 | Submit moves `DRAFT` or `RETURNED` to `SUBMITTED`. |
| EV-06 | Only the Super Coach decides: CONFIRM (may change any rating, the changed value goes in `final_rating`; unchanged ones copy the coach's rating) or RETURN (a note is required). Only a `SUBMITTED` one (`EVALUATION_NOT_PENDING`). |
| EV-07 | `overall` is the average of `final_rating`, set on confirm. |
| EV-08 | The Admin and the Super Coach read all; a coach reads their own; a parent reads only `CONFIRMED` ones of their own child (BR-29), through the parent portal slice. |
| EV-09 | Every save, submit and decision is audited with old and new ratings. (The notification to the parent when an evaluation is confirmed comes with Messaging, Phase 4.) |

### API
`GET /evaluation-skills`, `POST /evaluation-skills`, `PATCH /evaluation-skills/:id` (Super Coach writes, staff read) ·
`GET /evaluations?period&batchId&childId&status` · `PUT /evaluations` (body `{childId, period, batchId, scores:[{skillId, rating, notes}], texts, submit}` saves a draft or submits) · `GET /evaluations/pending` (Super Coach queue) · `POST /evaluations/:id/decide` (`{decision: CONFIRM|RETURN, note?, ratings?:[{skillId, rating}]}`) ·
`GET /evaluations/my-performance` (coach: counts for the dashboard).
Permissions already in the matrix: `evaluation:write` (coach), `evaluation:confirm` (Super Coach), `progress:read` (Admin, Super Coach, coach). New: `evaluation:read` is not needed; `progress:read` covers reading.

### Screens
- Coach > Evaluations: roster of the coach's batches with status per child (Not evaluated, Draft, Pending, Evaluated), the form as it is, Save Draft and Submit. History tab.
- Super Coach > Evaluation Review: queue, rating changes, Approve / Return.
- Admin > Evaluation Reviews: view only (the approve and return buttons go).
- Coach dashboard "Coaching Performance": Evaluation Submission % = children with a SUBMITTED or CONFIRMED evaluation this quarter / children the coach is responsible for.

### Not in this slice (and why)
- "Previous rating" and "progress %" per skill on the form are computed from the previous quarter's confirmed evaluation.
- Strengths, improvement areas and next focus are free text; parents see them only after confirmation.
- The frontend's mock data (Coach Sam, five invented kids, stock photos, hard-coded "Quarter 4" label, program names such as "Foundational Movement") is removed when the screen is wired.

## Open questions for the client
1. Is the four-skill quarterly form the real evaluation, or should it be per session with milestones (PROG-01)?
2. The skill list and the rating scale (1 to 5 stars here) are not confirmed.
3. Who may see an evaluation text before confirmation (only the Super Coach)?

## Built in slice 1 (2026-12-17)
- Tables `evaluation_skills` (four default rows), `child_evaluations`, `child_evaluation_scores`; migration `20261217100000_child_evaluations`. Rules EV-01 to EV-09, API as above, permission `evaluation_skill:write` (Super Coach), tests in `server/test/evaluations.int.test.ts`.
- The evaluation view carries the centre and program names so the review screen can filter without other lookups.
- The Super Coach and Admin lists hide DRAFTs on the screen (the server returns them; a draft is the coach's own work).
- Screens wired: Coach > Evaluations (skills tab, History, Returned), Super Coach and Admin > Evaluation Review (evaluation scoring mode), coach dashboard Evaluation Submission %.
- Screen changes: the "Simulate Submission" / "Create Sample Evaluation" buttons and modal are gone (a Super Coach does not write evaluations), "Save Changes" is gone (rating changes are saved when the Super Coach confirms), the Admin sees no Approve, Return or Bulk Approve, the "Mid-Term Assessment" cycle is gone (only quarters), stock photos became initials, and no values are pre-filled in the form.
- Still sample data on the coach screen: the Badges, Milestones, Observations (radar) and Submissions tabs (slices 2 and 3). The Super Coach screen's Child Development mode is also still sample data.

## Slice 2: badges and milestones (design, 2026-12-17)

### What the screens do
Coach > Evaluations > Badges tab: for the selected child, the program's badge catalogue with status Locked, In Progress (the coach sets 0, 30, 60, 90 or 100 percent), Ready for Review, Completed. The coach submits a badge (session date, evidence note, ticked list of what the child showed) or an academy milestone to the Super Coach. Super Coach > Evaluation Review > Child Development: queue of those submissions, Approve, Return (correction) or Reject, with a note. An approved badge is shown to the parent.
The LLD has per-session `child_milestones` flags that roll up to `child_badges.progress_pct`. The screens have **submissions to verify** instead, so that is what is built (flagged, same reason as slice 1).

### Tables
- `badges`: program, name, category, description, rubric, age group, icon key, colour, `demonstrates` (the list the coach ticks), sequence, status. Unique per program and name.
- `milestones`: optional program (empty = every program), title, category, description, age group, icon key, status.
- `child_badge_progress`: child, badge, percent 0 to 100, who set it. The coach's own estimate; it never completes a badge.
- `child_achievements`: one submission: kind BADGE or MILESTONE, child, the badge or milestone, batch, coach, session date, evidence note, `demonstrated` list, status SUBMITTED / CONFIRMED / RETURNED / REJECTED, review fields. Partial unique indexes: one open (SUBMITTED) and one CONFIRMED per child and item.
- No catalogue rows are seeded: programs are the client's data. A script imports the sample catalogue (from the frontend file) into programs of the same name on a dev database.

### Rules
| ID | Rule |
|---|---|
| BM-01 | The Super Coach creates, edits and switches off badges and milestones. Every staff role reads them. |
| BM-02 | A coach sets progress, and submits, only for a child on an active enrolment in a batch they teach this quarter (`NOT_YOUR_CHILD`), and only for a badge of that batch's program or a milestone of that program or of all programs (`NOT_IN_PROGRAM`). |
| BM-03 | Progress is a whole number 0 to 100 in steps of 5. A completed badge cannot be changed. |
| BM-04 | A submission needs a session date that is not in the future. A badge submission needs at least one ticked item. |
| BM-05 | One open submission per child and item (`ALREADY_SUBMITTED`); none once it is confirmed (`ALREADY_ACHIEVED`). After RETURNED or REJECTED the coach may submit again. |
| BM-06 | Only the Super Coach decides, only on SUBMITTED: CONFIRM, RETURN or REJECT. RETURN and REJECT need a note. |
| BM-07 | A confirmed badge is Completed (100 percent). Status shown: Completed if confirmed, Ready for Review if a submission is open, In Progress if progress is above 0, else Locked. |
| BM-08 | Admin and Super Coach read every child, a coach the children they teach. A parent reads only confirmed ones (Parent portal slice). Every change is audited. |

### API
`GET|POST /badges`, `PATCH /badges/:id`, `GET|POST /milestones`, `PATCH /milestones/:id` (Super Coach writes) · `GET /children/:id/achievements` (the child's pathway: badges with status and progress, milestones with achieved flag) · `PUT /children/:id/badge-progress` · `POST /achievements` (coach submits) · `GET /achievements?status&childId&kind` · `POST /achievements/:id/decide`. New permission `catalog:write` (Super Coach).

### Built in slice 2 (2026-12-17)
- Migration `20261218100000_badges_milestones`, module `server/src/modules/achievements`, rules BM-01 to BM-08, tests in `server/test/achievements.int.test.ts`, permission `catalog:write` (Super Coach).
- Screens wired: coach Badges tab (pathway, progress, submit badge, submit milestone) and Submissions tab; Super Coach Child Development mode (queue, approve, return, reject); the Admin sees it read only.
- **No screen manages the catalogue.** The frontend has none, so badges and milestones are created through the API. `npm run job:badge-catalog -- ../src/services/childDevelopmentService.js` loads the sample catalogue into a dev database; badges go to the program of the same name, so nothing is loaded for programs that do not exist. A catalogue screen for the Super Coach is a decision for the client.
- Screen changes: no pre-filled evidence text or fixed dates, the ticked list in the badge form now counts, a badge waiting for the Super Coach shows "Awaiting Super Coach", ages and photos are not shown (the API does not carry them), the Admin has no decision buttons.
- Still sample data: the Observations (radar) tab and its "Save to Development Profile" (slice 3).

## Slice 3: development observations, the radar (2026-12-07)

### What the screens do
The coach's Observations tab had nine hard-coded sliders (Balance to Instructions, 20 to 100 in steps of 5), six hard-coded checklist lines, and a "Save to Development Profile" button that wrote to the in-memory context. The notes box says "Visible to Parent after approval".

### Decision
Following LLD BR-29 and that label, an observation goes to the Super Coach before it counts. It shows in the Super Coach's existing Child Development queue as a third kind ("Observation"), next to badges and milestones; no new screen. Flagged: the screen never said who approves it.

### Tables
- `development_dimensions` (name unique, sequence, status) and `observation_points` (text unique, sequence, status), seeded by the migration with the screen's nine dimensions and six lines. The Super Coach manages them (`catalog:write`); there is no screen for it yet.
- `child_observations` (child, batch, coach, assessed on, ticked lines, notes, status SUBMITTED/CONFIRMED/RETURNED/REJECTED, review fields) and `child_observation_scores` (one row per dimension, 0 to 100 in steps of 5, checked in the database).

### Rules
- OB-01: only a coach, only for a child enrolled in a batch they teach (`NOT_YOUR_CHILD`).
- OB-02: one open (SUBMITTED) observation per child (`ALREADY_SUBMITTED`; partial unique index too).
- OB-03: every active dimension scored, scores 0 to 100 in steps of 5 (`INCOMPLETE_OBSERVATION`, `BAD_DIMENSION`, `BAD_SCORE`); ticked lines must be on the active list (`BAD_POINT`).
- OB-04: only the Super Coach decides; return and reject need a note (`NOTE_REQUIRED`); only a submitted one can be decided (`OBSERVATION_NOT_PENDING`). Every decision is audited.
- OB-05: the development profile is the latest confirmed observation plus the one before it, for comparison. Coach (own children), Super Coach and Admin may read it.
- OB-06: parents are refused for now; slice 4 gives the parent portal its confirmed view.

### API
`GET/POST /development-dimensions`, `PATCH /development-dimensions/:id`, `GET/POST /observation-points`, `PATCH /observation-points/:id`, `GET /children/:id/development-profile`, `GET /observations`, `POST /observations`, `POST /observations/:id/decide`.

### Built in slice 3
- Backend module `server/src/modules/observations`, migration `20261219100000_development_observations`, tests `test/observations.int.test.ts` (5).
- Coach tab: sliders and lines come from the API; sliders start at the child's latest confirmed scores, or 75 when there is none (the old screen's fallback value). The button now submits for review: label "Submit to Development Profile", and "Awaiting Super Coach Review" (disabled) while one is open. The header's "9 developmental dimensions" now counts the active list.
- Super Coach queue: observations are merged in with the badge and milestone submissions; the checklist shows each dimension's score and the ticked lines. The detail pane's sample fallbacks (three made-up checklist lines, a made-up coach note) were removed: it shows the real data or "—".
- Not yet: the parent portal's radar (slice 4); a screen to manage dimensions and lines.

## Slice 4: the parent's view (2026-12-07)

### What the screen did
The parent portal read everything from the in-memory context: the children were matched by name, email or phone against sample students (and two made-up children when none matched), and Programs & Achievements showed a sample journey: a hard-coded trail of five badges ("Jumping" completed, "Week 6 of 12"), six sample badges, three sample milestones, a sample radar and one sample evaluation card.

### Rules
- FM-01: `GET /family/children` lists the children the signed-in parent is guardian of (a `guardianships` row), with their active enrolments. Other roles are refused.
- EV-10: a parent may list evaluations of their own child only (`childId` required), confirmed only. They see the final ratings (the coach's own rating is replaced by it), and neither the per-skill coach notes nor the Super Coach's review note.
- BM-09: a parent may read their own child's pathway. Open submissions are hidden (a badge waiting for review shows its progress state; a milestone is not "pending").
- OB-06: a parent may read their own child's development profile (confirmed observations only).
- The pathway now carries, for a confirmed badge or milestone, who submitted it, who confirmed it and what the coach ticked (`confirmation`), so the badge details show real names instead of sample ones.

### Built in slice 4
- Backend module `server/src/modules/family`; parent checks in the evaluation, achievement and observation services; tests `test/family.int.test.ts` (3).
- Parent portal: the children come from `GET /family/children` (age from the date of birth; program, batch and centre from the first active enrolment).
- Programs & Achievements:
  - The trail shows the program's first five badges in the same five places and styles, with their real state. The pin shows the week of the current quarter. The counters are real.
  - The badge, milestone and observation cards, the radar (spokes from the active dimensions) and the profile tab read the confirmed data. Without a confirmed observation the radar is at zero, and dates and notes show "—".
  - The evaluation tab lists the confirmed evaluations, newest quarter first.
  - The sample fallbacks were removed, including "Super Coach Alex", "Oct 31, 2026", made-up "what the child did" lines and the 60% default.
- Not built, flagged:
  - Certificates have no backend, so the list is empty.
  - The quarter dropdown on the trail lists the last three quarters but does not filter anything: badges are not per quarter.
  - The green "completed" stretch of the trail path is fixed art.
  - Child and coach photos are still the stock fallback images.
  - The parent's other tabs (dashboard cards, attendance, fees, schedule) still read sample data. With real children they show empty values until those are wired.
