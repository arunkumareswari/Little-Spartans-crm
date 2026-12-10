# Database rules (PostgreSQL 16, Prisma)

## Changes
1. The schema changes **only through migrations** (`prisma migrate dev --create-only`, review the SQL, commit). Never edit the database by hand, never edit a migration that has been applied anywhere else.
2. Things Prisma cannot express (CHECK constraints, partial unique indexes, triggers) go at the end of the same migration as SQL, with a comment saying which rule they enforce.
3. Production runs `prisma migrate deploy` before the API starts. A migration must work on a table that already has data: add the column nullable (or with a default), backfill, then tighten.
4. **The API connects as `ls_app`, not the owner** (R2-02). A migration that adds a table also grants `ls_app` exactly what the code needs on it (never TRUNCATE; no DELETE where rows are never deleted) and adds the table to the plan in `server/test/db-privileges.int.test.ts`, which fails otherwise. Roles and passwords: `docs/deployment.md`, "Database roles".
5. Seed scripts are **idempotent** (running twice changes nothing) and never contain real people's data or passwords.

## Naming and keys
- Tables plural `snake_case` (`class_sessions`), columns `snake_case`; map in Prisma with `@map` / `@@map`.
- Primary key: `uuid` v7 (time-ordered, safe to expose, index-friendly). Human-readable codes (`LS-2026-0001`) are a **separate unique column**, generated from a per-year counter table inside the creating transaction.
- Every table has `created_at` and `updated_at` (`timestamptz`); tables written by people also have `created_by`.
- Enums for closed sets (status, role). Adding a value is a migration; removing one is a data migration.

## Time
- **Instants** (something happened or will happen at a moment): `timestamptz`, stored as UTC.
- **Calendar dates** (a holiday, an enrolment end date, a date of birth): `date`, meaning the date in `Asia/Kolkata`. Never store them as midnight timestamps.
- The academy uses a fixed UTC+05:30 offset, no daylight saving, so no timezone library is needed. Convert in one helper module and unit-test it.

## Integrity lives in the database
App code can have bugs; constraints cannot be bypassed. For every rule ask "must this hold even if the code is wrong?" and if yes add:
- `NOT NULL` by default; nullable only when absence has a meaning.
- Foreign keys everywhere. Choose `RESTRICT` (default) for business data; cascade only for pure child rows.
- `UNIQUE` for natural identity (phone, email, code, `(batch_id, occurrence_date)` for idempotent generation).
- `CHECK` for value rules (`sessions_total BETWEEN 1 AND 200`, `end_date >= first_session_date`, a status that implies a date: `(status='WITHDRAWN') = (withdrawn_on IS NOT NULL)`).
- **Partial unique index** for "at most one of": `UNIQUE (child_id) WHERE is_primary` (one main guardian per child).
- **Append-only** tables (audit log) get a trigger that rejects UPDATE and DELETE.

## Deleting
- Master data (centres, programs, batches): **soft delete or status** (`INACTIVE`, `deleted_at`); history keeps pointing at it. Closing a branch is a status change, not a delete.
- Transactional records (enrolments, attendance, audit, consents): **never hard-deleted**. Corrections are new rows or a status (`WITHDRAWN`), with who and why.
- Personal-data erasure is an explicit **anonymise** job with its own audit entry, not a `DELETE`.

## Queries and indexes
- Index every foreign key and every column used to filter or sort a list; put equality columns before range columns in composite indexes.
- Lists are **paginated in SQL** (`limit`, `offset` or keyset). Filters run in SQL. If a derived filter forces in-memory paging, note the size limit in the code.
- No N+1: load related rows in one query (`include` / join / `IN`) or one query per level.
- Select only the columns you return. Never return a whole row from a repository if it holds encrypted or sensitive fields.
- Counters ("next kid code") use one statement: `INSERT … ON CONFLICT DO UPDATE SET value = value + 1 RETURNING value`, inside the creating transaction.

## Personal data (DPDP Act 2023)
- Collect only what a feature needs. Children: name, date of birth, a special-needs yes/no. No address, school or ID numbers unless a requirement says so.
- Sensitive text (care notes, medical notes, coach Aadhaar / PAN / bank): **encrypted in the application** (AES-256-GCM, versioned blob in a `*_enc` column), never in list or detail responses, read through one dedicated endpoint that writes an audit entry on every read.
- Consent is a table (`consents`): who, for which child, which purpose, which policy version, when given, when withdrawn. Withdrawal sets a date; rows are never deleted.
- Phones are stored normalised (E.164). Logs and audit metadata mask phones and never contain note text, passwords or tokens. Tokens and OTPs are stored as keyed hashes, never plain.

## Testing the database
- Integration tests use a separate database (`ls_test`), refuse to run against any other URL, and truncate between files.
- Every CHECK and partial unique index has a test that tries to break it through the service or directly.
