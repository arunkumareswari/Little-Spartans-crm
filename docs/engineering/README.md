# Engineering rules

Read these before writing backend or API code. They are short on purpose and every rule has a reason.

| File | What it covers |
|---|---|
| `01_architecture_solid.md` | Layers, SOLID with examples, where each kind of code lives |
| `02_database_rules.md` | Schema, keys, time, constraints, indexes, migrations, personal data |
| `03_transactions_acid.md` | Atomicity, consistency, isolation, durability; audit and outbox; races |
| `04_api_and_security.md` | API conventions, RBAC, authentication, secrets, children's data |
| `05_testing_and_workflow.md` | What to test, the page-by-page checklist, git and review |

Where a rule here and `docs/design/02_LLD.md` differ, the LLD describes the target data model and API; these files describe **how** to build it.
