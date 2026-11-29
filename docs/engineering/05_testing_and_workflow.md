# Testing and workflow

## What to test
| Kind | Where | Rule |
|---|---|---|
| **Rule tests** | next to the pure function or service (`*.test.ts`) | One test **per rule ID**, named with the ID (`K-24 capacity…`). Test the edge (min inclusive, max exclusive), not just the middle |
| **Integration tests** | `server/test/<feature>.int.test.ts`, real PostgreSQL | Every endpoint: allowed role works; each other role `403`; anonymous `401`; the main error codes; the audit row and outbox event exist |
| **RBAC matrix** | inside the integration test | Never skip. A new endpoint without a denied-role test is not done |
| **UI tests** | beside the feature | The states a person sees: loading, empty, error, success; the message from a server error appears next to the field |
| **Time** | any rule using dates | Inject a fake clock with a known instant and compute the weekdays/dates in the test with code, never by hand |

Fakes (in-memory repositories, fake clock, fake notifier) make rule tests fast. Use the real database for anything about constraints, transactions, ordering or SQL.

## Page-by-page checklist (Definition of Done)
- [ ] Requirement IDs and LLD sections named in the PR
- [ ] API contract in the PR description (endpoint, request, response, errors)
- [ ] Migration reviewed (constraints, indexes, rollback story); seed still idempotent
- [ ] Rules in services/pure functions, one test per rule ID
- [ ] Endpoints: Zod in/out, `requirePermission`, integration test with denied roles
- [ ] Transaction: change + audit + outbox in one `uow.run`; no side effects inside it
- [ ] Sensitive change: confirmation + reason + audit entry
- [ ] Personal data: encrypted if sensitive, not in lists, access logged, consent respected
- [ ] The page **looks exactly as before** (design frozen); loading, empty and error states in the existing style
- [ ] Works at phone width (390 px): no sideways scroll, tap targets ≥ 44 px
- [ ] Typecheck, tests and build pass in every package touched
- [ ] No secrets, no `.env`, no full test output pasted

## Git
- One page or module per branch: `feat/<page>`, `fix/<what>`, `chore/<what>`. Small PRs, one purpose each.
- Commit messages say what and why. Do not commit generated files (`dist`, `node_modules`, build info) or `.env`.
- PR to `main` of the fork; CI must pass; the owner approves the merge. Never force-push `main`.
- After merge, delete the branch; start the next one from an up-to-date `main`.

## Review questions (use these on your own diff)
1. Is there a rule in the UI or a route that belongs in a service?
2. If this code were wrong, would a constraint still protect the data?
3. What happens if two people do this at the same time?
4. What happens if it fails halfway? Is everything rolled back?
5. Who can call this, and is that tested?
6. What would a log line or error message reveal about a child?
