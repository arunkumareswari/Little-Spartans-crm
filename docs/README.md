# Docs index: what to read, and what not to

| Need | Read | Size |
|---|---|---|
| Requirements and rule IDs (BR-xx, LEAD-01 …) | `requirements/02_business_analysis.md` (§4 rules, §3 workflows) | large: read the section you need |
| Scope changes (no payments, no B2B) | `requirements/04_scope_change_v1.1.md` | short, **read first** |
| Data model, API list, RBAC matrix, jobs | `design/02_LLD.md` (§1 ER, §2 API, §4 rules, §5 RBAC, §6 jobs) | large: grep for the section |
| Use cases / sequences for a flow | `design/03_use_cases.md`, `design/04_sequence_diagrams.md` | search by UC-ID |
| How a module is built (rules, tasks, tests) | `design/modules/NN_*.md` | the plan for that module only |
| Deployment | `deployment.md` | short |
| What is done vs missing | `analysis/01_requirements_traceability.md` (bottom: per-module updates) | |

**Superseded, do not read for decisions:** `requirements/03_architecture.md` (Next.js / Razorpay era; the stack and data model in
`design/` replace it), `requirements/05_code_review_existing_frontend.md` and `analysis/02_ux_review.md` (about the old prototype).
