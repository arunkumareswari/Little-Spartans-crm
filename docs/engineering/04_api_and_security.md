# API and security

## API conventions
- Base path `/api/v1`. Resources are plural nouns (`/kids`, `/batches`); actions that are not CRUD are `POST /resource/:id/<verb>` (`/enrolments/:id/withdraw`).
- **Zod schema for input and for output** on every endpoint. Output schemas stop fields (encrypted columns, internal ids) from leaking by accident.
- Errors are RFC 9457 `application/problem+json` with `status`, `title`, `detail`, a stable machine `code` (`BATCH_FULL`) and, for validation, `errors: [{ path, message }]` so the UI can show the message next to the field.
- Lists are paginated (`page`, `limit ≤ 100`) and return `{ items, total, page, limit }`. Filters are query parameters validated by Zod.
- Dates in JSON are `YYYY-MM-DD` (calendar dates) or ISO-8601 UTC (instants).
- **Sensitive changes** (marked in the LLD) require a body `{ confirm: true, reason }`; the reason is stored in the audit log. The UI shows a confirmation dialog first.
- Conflicts use `409` with a code (`STALE`, `ALREADY_ENROLLED`); rule violations `422` with a code; unknown ids `404`; missing permission `403`; not signed in `401`.
- An endpoint that previews an action (`/enrolments/preview`) never writes.

## Authorisation (RBAC)
- Permissions are **data** (`role_permissions` table), seeded from one catalogue file. Adding who-can-do-what is a data change.
- Every route has `requirePermission('x:y', …)` listing **every** permission it needs. A permission shared with another role (parents hold `customer:read`) is never enough for an admin route: add an admin-only permission.
- Ownership ("a parent sees only their own children", "a coach sees only their own sessions") is enforced in the **repository/service query**, not by hiding things in the UI.
- Test matrix per endpoint: the allowed role succeeds; every other role gets `403`; anonymous gets `401`.

## Authentication
- Passwords: **argon2id**, minimum **8 characters for every role**, a blocklist of easy passwords (12345678, password…), not containing the email name. Short passwords are acceptable only because of the next two lines.
- Rate limit sign-in per IP, lock the account for 15 minutes after repeated failures, and give the same error and timing for unknown account and wrong password.
- **2FA (TOTP)** for Admin and Super Coach (configurable per role, mandatory for Admin in production). Parents sign in with email + password, or a one-time code on WhatsApp.
- Session: random token in an `httpOnly`, `SameSite` cookie (`Secure` in production), stored hashed, revocable, with an expiry. CSRF: check `Origin` on state-changing requests.
- Invite and reset links are single-use, expire, carry the token in the URL fragment, and are stored hashed. The admin never sets or sees another person's password.
- First login shows the Terms and Do's & Don'ts and cannot continue until accepted (requirement CUST-06).

## Secrets and configuration
- Secrets come from environment variables only and are validated at start (the server refuses to boot with a missing or weak one). `.env` is git-ignored; `.env.example` lists the names with empty values.
- **No passwords, keys, tokens or demo credentials in the repository**, tests included (tests generate their own).
- Different keys for development and production. Losing the encryption key makes encrypted fields unreadable: document where it is backed up.

## Children's data and logs
- DPDP Act 2023: minimal collection, parental consent recorded, a way to withdraw, retention period agreed with the client, erasure by anonymisation.
- Logs and error reports never contain note text, full phone numbers, passwords, OTPs, tokens or cookies. Mask phones (`+91 ••••• ••345`).
- Photos and videos of children are shown only with the matching consent and after the required approval.

## HTTP hardening
Security headers (helmet), CORS limited to the web origin, request size limits, JSON only, no stack traces to clients, dependency updates reviewed.
