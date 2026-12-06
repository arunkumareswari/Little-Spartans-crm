# Module 8: Child Progress (PROG-01..04)

Status: **Slice 1 (quarterly evaluation) built 2026-12-17; slices 2 to 4 not built.** Written 2026-12-14 from the existing screens (the frontend is the base) and LLD §1.5 / §2.10.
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
