# Docs index: what to read, and what not to

| Need | Read | Size |
|---|---|---|
| Requirements and rule IDs (BR-xx, LEAD-01 …) | `requirements/02_business_analysis.md` (§4 rules, §3 workflows) | large: read the section you need |
| Scope changes (no payments, no B2B) | `requirements/04_scope_change_v1.1.md` | short, **read first** |
| Data model, API list, RBAC matrix, jobs | `design/02_LLD.md` (§1 ER, §2 API, §4 rules, §5 RBAC, §6 jobs) | large: grep for the section |
| Use cases / sequences for a flow | `design/03_use_cases.md`, `design/04_sequence_diagrams.md` | search by UC-ID |
| Worked examples of a module plan (rules with IDs, API, task order) | `design/modules/NN_*.md` | examples from the first build; the code is on the fork branch `reference/backend-and-new-web` |
| **How to build it** (SOLID, DB rules, ACID, API, security, testing) | `engineering/` | short: read before writing code |
| **How to run it in production** (VPS, Caddy, secrets, backups, monitoring checklist) | `deployment.md` | before the first deploy |
| Requirement coverage | `analysis/01_requirements_traceability.md` | |

**Superseded, do not read for decisions:** `requirements/03_architecture.md` (Next.js / Razorpay era; the stack and data model in
`design/` replace it), `requirements/05_code_review_existing_frontend.md` and `analysis/02_ux_review.md` (about the old prototype).
