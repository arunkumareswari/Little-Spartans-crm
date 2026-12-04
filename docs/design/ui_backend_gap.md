# UI to backend: what is wired, what is left

The frontend is the base (co-developer repo, `upstream/main`). The backend adapts to it: wiring changes where a screen gets its data, not how it looks. A missing field or action is added to the backend, not removed from the UI.

After the `upstream/main` merge only sign-in, session restore, sign-out and the public `/enquiry` form call the API. Every other screen reads `CrmContext` again.

Earlier wired versions of the screens are on the `backend-wiring` branch, for reference.

## Backend ready, screen to be wired

Field-by-field differences are checked when each section is wired.

| Order | Section | Backend module | API client |
|---|---|---|---|
| 1 | Programs, batches, class schedules | master data, scheduling | `catalogue.js`, `batches.js`, `sessions.js`, `masterData.js` |
| 2 | Coaches, coach assignments | coaches, assignments | `coaches.js`, `assignments.js` |
| 3 | Enquiries, demos | leads, demos | `leads.js`, `demos.js` |
| 4 | Students | kids | `kids.js` |
| 5 | Student attendance, compensation | attendance, compensation | `attendance.js`, `compensation.js` |
| 6 | Coach attendance, coach leave | coach attendance, leave | `coachAttendance.js`, `coachLeaves.js` |
| 7 | Equipment | equipment | `equipment.js` |

Super Coach and Coach portal views of these sections are wired together with the section.

## No backend yet

- Parent portal (onboarding, kid linking, child selection)
- Fees and payments
- Sports events
- Communication and notifications
- Evaluations and student progression
- Reports and analytics, including Super Coach multi-location analytics
- Access management, terms management, academy settings
- Support portal
