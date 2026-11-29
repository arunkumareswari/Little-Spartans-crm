# Little Spartans: Project Plan (PM view)

**Project:** a new public website plus 4 role-based portals (Admin, Super Coach, Coach, Parent), with WhatsApp automation and a lead CRM.
**Scope v1.1:** B2B (schools) and online payments/invoicing are **out of scope** and deferred to the future. See `04_scope_change_v1.1.md`.
**Model:** freelance, run the way an IT services company runs a project: SDLC with Agile sprints of 2 weeks each.

---

## 1. How an IT company runs a project like this

```
Pre-sales → Discovery → Design → Development (Sprints) → QA/UAT → Go-live → Support
```

| Stage | What happens | Output (deliverable) | Client sign-off? |
|---|---|---|---|
| 0. Pre-sales | Read the requirements, estimate, send a proposal | Proposal + quote + phases | ✅ Proposal accepted, advance paid |
| 1. Discovery (1–2 weeks) | Clarification call, finalise the 24 open questions, confirm workflows | **SRS / Scope document**, user stories, wireframe list | ✅ Scope freeze |
| 2. UI/UX Design (2–3 weeks) | Wireframes, then hi-fi Figma designs (parent portal must be colourful and kid-friendly) | Figma screens + clickable prototype | ✅ Design sign-off |
| 3. Architecture (overlaps design) | Tech stack, DB schema, integrations | Architecture doc + ER diagram | Internal |
| 4. Development (sprints) | 2-week sprints, demo to the client at the end of each sprint | Working builds on a staging URL | ✅ Sprint demo feedback |
| 5. QA | Functional, regression, mobile, security testing | Test cases + bug reports | Internal |
| 6. UAT | Client tests with real data on staging | UAT sign-off sheet | ✅ UAT sign-off |
| 7. Go-live | Data migration, DNS switch from Wix, WhatsApp templates live | Production + handover docs | ✅ Go-live approval |
| 8. Support / AMC | 30–90 days of free bug fixes, then a paid AMC | Maintenance contract | ✅ |

---

## 2. Team roles: who does what

In a real company these are separate people. As a freelancer you'll do most of them yourself. **The AI agents below cover the analysis roles.**

| Role | Responsibility on this project | Agent used for this analysis |
|---|---|---|
| **Project Manager** (you) | Client communication, scope, timeline, invoices, risk, weekly status report | Me (coordinator) |
| **Business Analyst** | Requirement breakdown, workflows, business rules, gap questions | 🤖 BA Agent → `02_business_analysis.md` |
| **Solution Architect** | Tech stack, DB design, integrations, security | 🤖 Architect Agent → `03_architecture.md` |
| **UI/UX Designer** | Wireframes, Figma, design system (colourful kids theme for parents, clean dashboard for admin) | Freelance designer or you, using Figma |
| **Frontend Developer** | Next.js pages, dashboards, charts, responsive UI | You / Claude |
| **Backend Developer** | APIs, DB, RBAC, cron jobs, WhatsApp integration | You / Claude |
| **QA Engineer** | Test plan, manual + automated tests (Playwright), bug tracking | Claude can write the tests |
| **DevOps** | Hosting, CI/CD, backups, monitoring, domain/SSL | You / Claude |
| **Web / SEO Analyst** | Audit of the current site, SEO migration plan | 🤖 Website Agent → `01_website_audit.md` |

---

## 3. Phasing and timeline (estimate, 1–2 developers)

| Phase | Scope | Duration |
|---|---|---|
| **Discovery + Design** | SRS, Figma for all key screens | 3–4 weeks |
| **Phase 1: MVP** | Public website + demo booking, lead CRM funnel, centre/program/batch masters, **manual "Mark as Enrolled"** + parent onboarding + login, coach attendance, super coach scheduling + leave, coach master data (encrypted docs), comp classes, break requests (fee collected offline), WhatsApp automation (demo confirm, follow-ups, onboarding, cancellations), basic BI dashboard, parent dashboard, tickets, audit log | 8–10 weeks |
| **Phase 2: Coaching quality** | Training + credits/levels, lesson plans, photo/video approval, badges + milestones + radar chart, MOBAK tests (request-based), equipment, feedback/complaints | 6–8 weeks |
| **Phase 3: Growth** | Instagram auto-import, MCQ tests, lesson-plan builder, PWA polish | 4–6 weeks |
| *Future (separate quote)* | **Payments + GST invoices + revenue dashboard**, **B2B schools module + school portal**, store, coupons, venue/party booking | TBD |

**Total:** about 5–6 months. **The MVP can go live in about 3 months.**

> Phases are estimates; finalise them after the discovery call. Always quote **phase-wise** (fixed price per phase), and treat anything beyond the signed scope as a **change request** (CR) with an extra charge.

---

## 4. Payment milestones (common freelance structure)

| Milestone | % |
|---|---|
| Advance on signing | 20–30% |
| Design sign-off | 15% |
| MVP on staging (UAT) | 25% |
| MVP go-live | 20% |
| Phase 2 / 3 | Separate quotes |
| AMC (hosting + support) | Monthly or yearly |

Third-party costs are **paid by the client** and kept separate: WhatsApp API per-message charges, hosting, SMS/OTP and the domain.

---

## 5. Process you follow every week

1. **Monday:** plan the sprint tasks (GitHub Projects or Trello / Jira).
2. **Daily:** code → PR → review → merge to `develop` → auto-deploy to **staging**.
3. **Friday:** weekly status mail to the client: done, next week's plan, blockers, and pending inputs from them.
4. **End of each sprint:** live demo to the client and collect feedback. Only approved items go to production.
5. **Change requests:** anything new is written down, estimated, and approved before work starts.

---

## 6. Inputs to collect from the client (the PDF says "to be provided")

- [ ] Message templates: demo confirm / attended / not attended, welcome, cancellation, holiday, comp, break
- [ ] T&C + parent do's & don'ts documents
- [ ] Badge images + badge content, milestone list, radar-chart parameters
- [ ] Certificate design, coach rating scale, level badge + jersey designs
- [ ] Break rules (min sessions, max duration), comp rules
- [ ] Coach dossier docs, program content, FAQs
- [ ] Brand assets: logo, colours, fonts, photos
- [ ] WhatsApp Business number + Meta Business verification
- [ ] Existing data (parents/children/leads) in Excel for migration

---

## 7. Top risks and how to handle them

| Risk | Mitigation |
|---|---|
| Scope creep (the requirements are huge) | Phase-wise fixed scope + a CR process |
| Client content delays | Put content dates in the plan; delays move the timeline, not your cost |
| WhatsApp template approval / cost | Start Meta verification in week 1 |
| Children's data (DPDP Act) and coach Aadhaar/PAN | Parental consent, encryption, RBAC, audit log |
| Weak default password rule in the PDF | Propose OTP login or a set-password link instead |
| Contradictory rules (comp auto-book vs admin confirm) | Resolve in discovery, document in the SRS |

---

## 8. Immediate next steps

1. Send the **clarification questions** (in `02_business_analysis.md`, section 5.4) to the client.
2. Schedule a **discovery call**.
3. Prepare the **proposal + quotation** phase-wise.
4. After sign-off: set up the repo and staging, and start Figma.
