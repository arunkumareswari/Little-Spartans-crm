# Transactions and ACID

## The rule

**One business operation = one database transaction.** The state change, its audit entry and the outbox event it produces commit together or not at all. Services run inside a `UnitOfWork`; they never open their own transactions or call the database outside it for writes.

```
uow.run(async (repos) => {
  check the rules (reads)
  write the change
  repos.audit.append(...)        // who, what, when, why
  repos.events.append(...)       // outbox: what other parts of the system must react to
})                               // commit. Any throw above = rollback of everything.
```

## A: Atomicity
- Enrolling a kid creates the parent login, the child, links, consents, the enrolment, the audit rows and the event in one transaction. If the last step fails, nothing exists.
- **No side effects inside the transaction.** Sending WhatsApp or email, calling an API, writing files: never inside `uow.run`. A rollback cannot unsend a message. The service writes an **outbox row** (`domain_events`); a worker sends after commit.
- Cross-module reactions that must be atomic (a holiday changes enrolment end dates) are called **inside** the same transaction through a port (listener interface). If the reaction refuses, the whole change is rolled back.

## C: Consistency
Three layers, each catches different mistakes:
1. UI: early hint (not trusted).
2. Service: the business rule with a clear error code and message.
3. Database: constraint as the last line (`02_database_rules.md`).

Cross-row rules that a constraint cannot express (batch capacity, no overlapping enrolments) are checked in the service **inside the transaction** and protected against races (see Isolation).

## I: Isolation (races)
PostgreSQL default is READ COMMITTED. That is fine for most reads, but two requests can both pass a check and both write. Use the right tool:

| Situation | Tool |
|---|---|
| Two admins edit the same record | **Optimistic locking**: `version` column; update `WHERE id = ? AND version = ?`; zero rows updated → `409 STALE`; the client reloads |
| "Only one of" / duplicate protection | A **unique constraint** (or partial unique index). Catch the violation and return a clear error |
| Counters and codes | `INSERT … ON CONFLICT DO UPDATE … RETURNING` in one statement |
| Capacity ("seats left"), "at most N" | Take a **transaction-scoped advisory lock** on the thing being filled before counting: `SELECT pg_advisory_xact_lock(hashtext('batch:' \|\| id))`. Without it two simultaneous enrolments can both see one free seat |
| Idempotent jobs (generate sessions) | Unique key on the natural identity so running twice is harmless |
| Double submit / retry of a create with no natural unique key (F-11) | **Idempotency-Key** header: the route passes `idempotencyOf(request)` to the service, which passes it to `uow.run(work, idempotency)`. The key is claimed (`INSERT … ON CONFLICT DO NOTHING` on `(key, user_id)`) as the first statement of the create's transaction and the result (ids only) stored in the same transaction; a parallel twin waits on the unique index, then replays. Same key, other body → `422 IDEMPOTENCY_KEY_REUSED`. Used by `POST /kids`, `/coach-leaves`, `/equipment-requests`, `/coach-issues`; keys are purged after 48 hours |

> Known gap in the first build: the batch capacity check counts then inserts without a lock. Add the advisory lock before launch.

Keep transactions **short**: no network calls, no waiting for users, no long loops of queries; load what you need in a few queries.

## D: Durability
- A committed row is on disk (WAL). Keep WAL archiving and daily backups with point-in-time recovery; test a restore before launch and then every quarter.
- Anything that must not be lost (jobs, messages to send, audit) lives **in the database** (outbox, pg-boss), never in memory or in a process-local queue.
- Outbox consumers are **at-least-once**, so every consumer must be **idempotent** (store the event id with the result; skip if seen).

## Audit log
- Append-only (database trigger rejects UPDATE and DELETE). Columns: actor, role, action (`enrolment.withdraw`), entity type and id, before, after, reason, ip, request id, time.
- Written **in the same transaction** as the change, so there is never a change without an entry or an entry without a change.
- Sensitive values never go into before/after: log **which fields** changed, mask phones, never log notes, passwords, tokens.
- Every admin change to attendance, enrolment, comp or breaks, and every read of encrypted data, has an entry and (for changes) a confirmation + reason from the user.

## Errors
Services throw; the transaction rolls back; the error handler maps to HTTP. Never catch an error inside `uow.run` and carry on with a half-written state. A business-rule refusal is a `4xx` with a stable `code`, not a `500`.
