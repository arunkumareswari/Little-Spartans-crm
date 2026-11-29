# Architecture and SOLID

## Layers (one direction only)

```
HTTP request
  → route        HTTP only: parse (Zod), authorise (requirePermission), call one service, shape the response (Zod)
  → service      business rules, orchestration, audit, events. No HTTP, no SQL.
  → repository   persistence behind an interface. No business rules.
  → database
```

- A **route** never contains a rule and never talks to the database.
- A **service** never knows about HTTP (no request/response objects, no status codes). It throws typed errors (`ValidationError`, `NotFoundError`, `BusinessRuleError(code, message)`); the error handler maps them to HTTP.
- A **repository** returns plain domain objects. ORM types (Prisma models) never leave the repository.
- **Pure functions** hold the rules that need no database (age band, end-date calculation, capacity, comp timing). They take everything as arguments: no clock, no database, no globals. They are the easiest to test and carry most of the rule tests.
- **Composition root** (`server/src/container.ts`): the only file that picks concrete classes and wires them. Everything else receives dependencies through its constructor.

## SOLID, applied

| Principle | What it means here | Do | Don't |
|---|---|---|---|
| **S**ingle responsibility | One reason to change per file | `KidService` = kid rules; `kid.routes.ts` = HTTP; `kid.repository.ts` = SQL | A route that checks age bands; a service that builds JSON for the UI |
| **O**pen/closed | Add behaviour by adding, not editing | New permission = new row in the permission table; new message template = new key; new page = new entry in a registry | An `if (role === 'X')` chain you edit for every new role |
| **L**iskov | Any implementation of an interface works the same | In-memory fakes pass the same tests as Prisma repositories; a `NoEnrolmentListener` is a valid listener | A fake that skips a rule the real one enforces |
| **I**nterface segregation | Depend on the few methods you use | `UnitOfWork<Pick<Repositories, 'kids' \| 'audit'>>` | A service that receives "all repositories" |
| **D**ependency inversion | Depend on abstractions you own | Services depend on `KidRepository`, `Clock`, `FieldCipher`, `Notifier` interfaces | `new PrismaClient()` or `new Date()` inside a service |

## Ports for everything outside the process

`Clock`, `FieldCipher` (encryption), `Notifier` (email / WhatsApp), `PasswordHasher`, file storage. Each is an interface with a real and a fake implementation. This is what makes rules testable without the internet, the database or the real time.

## Rules for rules

1. Every business rule has an **ID** from the requirements (`BR-16`, `LEAD-03`) or the module plan (`K-24`) and **at least one test named with that ID**.
2. A rule is enforced in the **backend**. The UI may mirror it to give early feedback, never instead of it.
3. A rule that must hold even if code is wrong is **also a database constraint** (see `02_database_rules.md`).
4. Time-dependent rules take `now` from the `Clock`, never `new Date()`.
5. Derived values (phase, flags, sessions left) are computed on read, not stored, unless there is a measured need.

## Module shape

```
server/src/modules/<feature>/
  <feature>.routes.ts        HTTP only
  <feature>.schemas.ts       Zod input and output
  <feature>.service.ts       rules, audit, events
  <feature>.repository.ts    interface + Prisma implementation
  <rule>.ts + <rule>.test.ts pure functions and their tests
server/test/<feature>.int.test.ts   real database, every endpoint, allowed and denied roles
```

Keep files under about 300 lines. If a service grows past that, split by use case (`EnrolmentService`, `KidService`, `KidQueryService`), not by technical layer.

## Frontend rules (existing UI)

- The design is frozen (see `CLAUDE.md`). Replace data, not looks.
- One service file per feature in `src/services/` holds the API calls. Pages and components never call `fetch` directly.
- No new logic in `src/context/CrmContext.jsx`. Migrated pages read from the API (TanStack Query); the context shrinks until it can be deleted.
- UI checks (hide a button) are for display only. The server decides.
