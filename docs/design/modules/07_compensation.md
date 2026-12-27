# Module 6b: Compensation (make-up classes)

Built: credits from absences, Admin booking of make-up sessions, comp rows in the session roster. Not built: parent requests (REQUESTED then Admin decision, HELD credits), breaks (BR-21, BR-22), expiry job and WhatsApp messages, `ADMIN_GRANT` and cancelled-class credits (`LS_CANCELLATION`).

## Model
- `compensation_credits`: one per ABSENT regular attendance row (`source_attendance_id` unique). `status` AVAILABLE, USED, EXPIRED, VOID. `expires_on` = the enrolment end date plus the plan's extra weeks; it moves when the end date moves. An AVAILABLE credit past `expires_on` is shown EXPIRED when read (no cron needed).
- `compensation_bookings`: credit, kid, target session, `status` CONFIRMED, ATTENDED, MISSED, CANCELLED. Partial unique indexes: one live booking per credit; a kid booked into a session at most once.

## Rules
- CP-01 (BR-15) A regular ABSENT creates a credit. Changing the mark to PRESENT voids an unspent credit; back to ABSENT revives it. If the credit is already USED the change is refused (422 `CREDIT_IN_USE`): cancel the booking first.
- CP-13 (owner decision 2026-12-27) A pack earns at most `extraWeeks` x classes per week credits (Quarterly at 2 a week: 2). The extra weeks are only for this: they are not classes of the pack. Absences after the limit earn nothing; when a credit is voided, the earliest absence without one takes its place. A credit can be used from the day it is earned. An enrolment without a plan has no limit.
- CP-02 A make-up needs a spendable credit still valid on the session date (BR-17). The credit that expires first is used.
- CP-03 The session starts at least 24 hours from now (BR-16).
- CP-04 The program's age band fits the kid on that date, at any centre (BR-18).
- CP-05 A seat is free (capacity minus enrolled kids and bookings); the kid is not on that session's own roster and not already booked.
- CP-06 Admin booking is CONFIRMED at once (BR-20); the credit becomes USED and the kid appears in that session's roster as `kind: COMPENSATION`.
- CP-07 Cancelling a CONFIRMED booking before the session releases the credit.
- CP-11 The session does not overlap another class of the kid (own classes or other bookings).
- CP-12 A CONFIRMED booking can be moved to another session: same credit, same rules. When its class was cancelled it can still be moved or cancelled later.
- CP-14 (owner decision 2026-12-27) When the kid has renewed, the first class of the new pack can become the compensation class. The API lists it with `renewedClass: true` and books it only with `moveRegular: true` (else 409 `RENEWED_CLASS`); the new pack then starts at its next class with the same number of classes. Cancelling or moving the booking gives the class back while the pack has not moved on.
- Marking the make-up session moves the booking to ATTENDED or MISSED; a miss earns no new credit.

## API (Admin, `comp:decide`)
`GET /compensation-credits?childId&status`, `GET /compensations/eligible-sessions?childId&creditId&bookingId`, `GET /compensations?childId&centerId&status&from&to` (`comp:read`: also the Super Coach), `POST /compensations {childId, sessionId, creditId?}`, `POST /compensations/:id/move {sessionId}`, `POST /compensations/:id/cancel {reason}`. Events `COMP_CONFIRMED`, `COMP_CANCELLED`.

## Screen
Admin > Kids > Compensation Classes (`AdminCompensationPage`): Waiting Kids (Book) and Booked (Reallocate, Cancel). Super Coach > Inspect Operations > Compensation: the bookings of a centre, view only. The coach sees the kid in the class roster. Separate compensation slots (`/compensation-slots`) have no screen any more.

## Make-up slots (added 2026-12-04, owner decision)
`/compensation-slots` (`comp:decide`): list, create, `/:id/allocate {childId, note}`, `/:id/cancel`. Rules CP-08..CP-10 in `compensation-slot.service.ts`. The `AdminCompensationSlotManager` screen is mounted again and uses these.

## Centre summary (added 2026-12-08, owner decision: counts only for the Super Coach)
`GET /compensations/summary?centerId` (`comp:summary`: Admin, Super Coach) → `{ pendingAllocations, availableSlots, scheduled, completed }`. No kid is named; credits, bookings and slots lists stay `comp:decide` (Admin).
- pendingAllocations: AVAILABLE, unexpired credits earned in the centre's classes.
- availableSlots: upcoming, not cancelled slots at the centre with a free seat.
- scheduled: upcoming CONFIRMED make-up bookings at the centre plus unreleased slot placements there.
- completed: ATTENDED make-up bookings at the centre.
Screen: Super Coach > Locations > Inspect Operations > Compensation.
