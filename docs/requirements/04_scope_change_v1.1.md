# Scope Change v1.1: B2B and Payments removed (deferred to future)

**Date:** 28 Nov 2026
**Decision:** The B2B (schools) module and the online payment / invoicing module are **out of scope** for this project. They may be added later as separate phases.

This document **overrides** anything in `02_business_analysis.md` and `03_architecture.md` that conflicts with it.

---

## 1. Removed from scope

### B2B (schools)
- Admin Console B2B: all 5 items (client details, program details, payment details, class management, student details)
- Super Coach: assigning coaches to schools, School Curriculum Management, School coach assignments, Sports Day Planning
- School contact role / school portal
- Tables: `schools`, `school_contracts`, `school_calendars`, `school_programs`, `school_students`, and related tables

### Payments
- Payment gateway (Razorpay checkout, payment links, webhooks, reconciliation job)
- Auto-generated GST invoices and invoice download in the parent portal
- Financials dashboard (revenue from program fees, break fees, venues, parties)
- Online payment for break fee, MOBAK test fee, sticker/medal/store orders
- Discounts / coupons (already TBD)
- Tables: `payments`, `invoices`, `invoice_items`, `payment_webhooks`, `credit_notes`, `discounts`

---

## 2. How the dependent features work without payments

Payment is collected **outside the system** (cash, UPI, bank transfer, as the client does today). Inside the system, the **admin records the outcome manually**.

| Feature | Original (PDF) | New behaviour (v1.1) |
|---|---|---|
| Paid customer → onboarding | Triggered by payment | Admin clicks **"Mark as Enrolled"** on a converted lead and enters program, batch, start date and number of sessions. This triggers onboarding (login invite, batch assignment, welcome WhatsApp). |
| Re-enrolment | Payment | Admin clicks **"Renew enrolment"** (new session count / end date). A re-enrolment flag/colour is applied as per the PDF. |
| Break fee | Parent pays the fee online | Parent submits a **break request** (dates/sessions). Admin approves it after collecting the fee offline and can enter an optional "fee collected" note. On approval: sessions are frozen and the re-enrolment date is extended. |
| MOBAK test | Parent pays a fee | Parent submits a **MOBAK request**, and admin confirms it (fee offline). The rest of the flow is unchanged. |
| Enrolment expiring in 2 weeks (BI) | Unchanged | Unchanged: based on the enrolment end date. |
| Invoices in parent portal | Auto-generated | **Not shown.** The first-login T&C acceptance stays; the "download invoice" step is removed. |
| Printables / store | Paid orders | Remain "coming soon". The quarterly certificate PDF download (free) stays. |

**Optional (low effort, recommended):** an `enrolment.payment_note` free-text field (e.g. "Paid UPI 12-Dec, ref 4581") so the admin has a record without full payment tracking. This is *not* accounting.

---

## 3. Future-proofing: so they're easy to add later

- **Enrolment is the single source of truth.** A future payment module only needs to call the same `activateEnrolment()` / `renewEnrolment()` / `approveBreak()` services that the admin buttons call today. No workflow rewrite.
- Keep an `enrolment.source` field (`manual` now; `payment` later).
- **Super coach scheduling** is designed around a generic "assignable venue/class" so schools can be added later as another venue type.
- **Roles/RBAC** are table-driven, so a `school_contact` role can be added without code changes to the auth layer.
- The `notifications` / WhatsApp template system is generic, so school messages can be reused later.

---

## 4. Updated phasing

| Phase | Scope | Estimate |
|---|---|---|
| Discovery + Design | SRS, Figma | 3–4 weeks |
| **Phase 1: MVP** | Public website + demo booking, lead CRM funnel, masters (centre/program/batch), manual enrolment + onboarding, parent login (OTP / set-password), coach attendance, super-coach scheduling + leave, comp classes, break requests, WhatsApp automation, basic BI, parent dashboard, tickets, audit log | **8–10 weeks** (was 10–12) |
| **Phase 2** | Badges + milestones + radar chart, MOBAK (request-based), photo/video approval, coach training + credits/levels, lesson plans, equipment, feedback/complaints, coach dossier/profiles | **6–8 weeks** (was 8–10) |
| **Phase 3** | Instagram auto-import, MCQ tests, lesson-plan builder | 4–6 weeks |
| *Future (separate quote)* | **Payments + GST invoices + financial dashboard**, **B2B schools module + school portal**, store/printables, discounts, venue/party bookings | TBD |

**New total:** about **5–6 months** (was 6–8). The MVP can go live in about **3 months**.

---

## 5. Client questions that are no longer needed
From `02_business_analysis.md` §5.4: **#4 discounts, #5 payment gateway, #6 invoice/GST, #17 school portal** are deferred. **#14 (break rules)** is reduced to rules only, with no pricing. **#19 venue/party bookings** is deferred.

## 6. Still needs client confirmation
- That the manual "Mark as Enrolled" flow is acceptable for this phase.
- Whether the break-fee amount should be **displayed** to parents (an info-only pricing table) even though it is paid offline.
