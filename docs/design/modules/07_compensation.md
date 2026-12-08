# Module 6b: Compensation (make-up classes)

Built: credits from absences, Admin booking of make-up sessions, comp rows in the session roster. Not built: parent requests (REQUESTED then Admin decision, HELD credits), breaks (BR-21, BR-22), expiry job and WhatsApp messages, `ADMIN_GRANT` and cancelled-class credits (`LS_CANCELLATION`).

## Model
- `compensation_credits`: one per ABSENT regular attendance row (`source_attendance_id` unique). `status` AVAILABLE, USED, EXPIRED, VOID. `expires_on` = the enrolment end date. An AVAILABLE credit past `expires_on` is shown EXPIRED when read (no cron needed).
- `compensation_bookings`: credit, kid, target session, `status` CONFIRMED, ATTENDED, MISSED, CANCELLED. Partial unique indexes: one live booking per credit; a kid booked into a session at most once.

## Rules
- CP-01 (BR-15) A regular ABSENT creates a credit. Changing the mark to PRESENT voids an unspent credit; back to ABSENT revives it. If the credit is already USED the change is refused (422 `CREDIT_IN_USE`): cancel the booking first.
- CP-02 A make-up needs a spendable credit still valid on the session date (BR-17). The credit that expires first is used.
- CP-03 The session starts at least 24 hours from now (BR-16).
- CP-04 The program's age band fits the kid on that date, at any centre (BR-18).
- CP-05 A seat is free (capacity minus enrolled kids and bookings); the kid is not on that session's own roster and not already booked.
- CP-06 Admin booking is CONFIRMED at once (BR-20); the credit becomes USED and the kid appears in that session's roster as `kind: COMPENSATION`.
- CP-07 Cancelling a CONFIRMED booking before the session releases the credit.
- Marking the make-up session moves the booking to ATTENDED or MISSED; a miss earns no new credit.

## API (Admin, `comp:decide`)
`GET /compensation-credits?childId&status`, `GET /compensations/eligible-sessions?childId`, `GET /compensations?childId&status&from&to`, `POST /compensations {childId, sessionId}`, `POST /compensations/:id/cancel {reason}`. Events `COMP_CONFIRMED`, `COMP_CANCELLED`.

## Screen
Admin > Attendance and Compensation > Compensation Management: Credits and Bookings tabs, "Book Make-up Class" dialog with the eligible sessions. The old `AdminCompensationSlotManager` mock is no longer mounted.

## Make-up slots (added 2026-12-04, owner decision)
`/compensation-slots` (`comp:decide`): list, create, `/:id/allocate {childId, note}`, `/:id/cancel`. Rules CP-08..CP-10 in `compensation-slot.service.ts`. The `AdminCompensationSlotManager` screen is mounted again and uses these.

## Centre summary (added 2026-12-08, owner decision: counts only for the Super Coach)
`GET /compensations/summary?centerId` (`comp:summary`: Admin, Super Coach) → `{ pendingAllocations, availableSlots, scheduled, completed }`. No kid is named; credits, bookings and slots lists stay `comp:decide` (Admin).
- pendingAllocations: AVAILABLE, unexpired credits earned in the centre's classes.
- availableSlots: upcoming, not cancelled slots at the centre with a free seat.
- scheduled: upcoming CONFIRMED make-up bookings at the centre plus unreleased slot placements there.
- completed: ATTENDED make-up bookings at the centre.
Screen: Super Coach > Locations > Inspect Operations > Compensation.
