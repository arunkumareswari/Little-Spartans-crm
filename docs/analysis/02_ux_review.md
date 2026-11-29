# 02 · UX / UI Review: Little Spartans ZenConnect prototype

| | |
|---|---|
| **Reviewed build** | `npm run build` of the current repo (React 18 + Vite 6, Tailwind 3), served with `vite preview` |
| **Date** | 2026-11-28 |
| **Method** | Logged in to each role with the login page's demo-fill buttons, then clicked every sidebar item (admin: 15 representative sub-pages out of 39). Screenshots at 1440×900 for all roles, and at 390×844 (touch emulation) for Coach and Parent. Each mobile page was measured with a DOM script for tap-target height, font size and horizontal overflow. Code was checked against `ui-ux-pro-max` (quick-reference priorities 1–10) and `web-design-guidelines` (Vercel rules). |
| **Requirement baseline** | `LS_Requirements.pdf` (Parent console §1 Visual; Coach §2 Class details; Admin B2C lead and flag rules), `02_business_analysis.md` (LEAD-06, CUST-04/05, BR-11/12, PRT-02), `04_scope_change_v1.1.md` (payments and B2B out of scope), `CLAUDE.md` (confirmation dialog and audit log on every attendance change) |
| **Screenshots** | 60 files in [`screenshots/`](screenshots/). Files named `*-cssfix-mobile` were taken with a **test-only CSS override** (sidebar `position:fixed` below 1024 px) and a runtime stub for the missing `CalendarPlus` icon. They show the mobile design *behind* the two blocking bugs. No source code was changed. |

---

## 1. Verdict at a glance

| Portal | Score /10 | One-line verdict |
|---|---|---|
| **Admin** | **5** | Polished, consistent "SaaS dashboard" look and good desktop data tables. But the navigation is very large (50 entries), none of the requirement-mandated priority highlighting exists, attendance changes have no confirmation, and out-of-scope payment modules are still in the nav. |
| **Super Coach** | **5.5** | The smallest and cleanest staff nav (9 items) and a useful dashboard. Headers are duplicated and wrong (every page says "Dashboard" with a 👋 greeting), dense tabbed pages, and broken avatar images. |
| **Coach** | **2** | Fails its main job. On phones the content column is **134 px wide** (layout bug affecting every portal). **"Attendance & Leave" crashes** (`CalendarPlus is not defined`). Three nav items open the same page. Even after the fixes, attendance is a desktop filter-and-table screen with 11 px buttons about 26 px tall, which is unusable outdoors. |
| **Parent** | **4** (desktop 6.5 / mobile 2) | The desktop dashboard and the "Autumn Adventure" achievements trail come closest to "colourful, friendly, inviting". But mobile, which is where parents will use it, is broken by the same layout bug. Pages are dense with 10–11 px text, images are stock photos with no fallback, and a **"Make Tuition Payment"** call to action sits on a feature that is out of scope. |

**The two blocking bugs first.** Until they are fixed, no field test with coaches or parents is possible:

1. **Mobile layout bug (all portals, every viewport below 1024 px).** In `src/components/common/Sidebar.jsx:584` the `<aside>` has both `fixed` and `relative` in one class list. Tailwind emits `.relative` after `.fixed`, so the sidebar stays in the document flow. It is translated off-screen but still takes 256 px of width. Measured: `aside position: relative, width 256, x -256; main x 256, width 134` on a 390 px viewport. **Fix:** remove `relative` (or use `max-lg:fixed lg:relative`).
2. **The coach's attendance page crashes.** `src/portals/coach/CoachPortalView.jsx:2122` uses `<CalendarPlus/>` but does not import it from `lucide-react`. The error boundary shows "Something went wrong in this view" ([coach-attendance-and-leave-desktop.png](screenshots/coach-attendance-and-leave-desktop.png)). **Fix:** add the import, and add a lint rule (`react/jsx-no-undef`) so this cannot ship again.

---

## 2. Portal reviews

### 2.1 Admin portal: 5/10

![Admin dashboard](screenshots/admin-landing-desktop.png)

**What works:** strong brand colours (navy and Spartan orange), consistent card language, KPI row then workflow cards (Enquiry intake → Demo → Admission → Engagement), which already *is* the real daily workflow. Data tables have clear status chips ([admin-enquiries-desktop.png](screenshots/admin-enquiries-desktop.png)).

| # | Severity | Issue | Evidence | Concrete fix |
|---|---|---|---|---|
| A1 | **Critical** | **No priority highlighting from the requirements.** Requirements ask for: web enquiries flagged "Call on priority" (LEAD-06), special-needs and out-of-age flags (CUST-04/BR-11), a re-enrolment colour or keyword (CUST-05/BR-12), and demo students on top in a different colour (Coach §2). None of these exists in the enquiry, kids, attendance or demo UIs (`grep -i "special.?need\|out.of.age"` finds nothing in `EnquiryManagement`, `StudentManagement`, `AttendanceManagement`). Every enquiry row is the same yellow "Stale Lead". | [admin-enquiries-desktop.png](screenshots/admin-enquiries-desktop.png), [admin-kids-attendance-desktop.png](screenshots/admin-kids-attendance-desktop.png) | Add a `PriorityFlags` chip set used everywhere a child or lead is listed: 🔴 **Call now** (web lead under 24 h), 🟣 **Special needs** (icon plus text, visible only to permitted roles), 🟠 **Age out of band**, 🔵 **Re-enrol ×N**, 🟢 **Demo** (row pinned to the top with a tinted background). Always use icon plus keyword, never colour alone. Sort actionable rows first by default. |
| A2 | **Critical** | **Attendance changes need no confirmation and leave no visible audit trail.** In the Kids Attendance register, a single tap on Present, Absent, Leave or Comp stages a change, and "Save Attendance" writes it immediately (`AttendanceManagement.jsx:219`). The only `window.confirm` calls in the app are for deleting a batch, deleting equipment and withdrawing a leave request. | [admin-kids-attendance-desktop.png](screenshots/admin-kids-attendance-desktop.png) | On Save: open a modal summarising "3 changes: Priya S Absent→Present …" with a required reason when editing a past date. Write an audit entry and show "Last edited by … at …" on the row. |
| A3 | **High** | **Navigation overload:** Dashboard + 10 groups + 39 sub-items = **50 nav entries**, and most modules repeat their sub-items again as in-page tabs (for example Communication has 7 sidebar sub-items *and* the same 7 as an inner menu, [admin-inbox-desktop.png](screenshots/admin-inbox-desktop.png)). Sidebar labels do not match page titles: "Kids Attendance" opens the "Student Register" tab, "Create Batch" opens "Training Batches", "Attendance Management" opens "Attendance & Compensation Classes". "Academy Management" is both a section heading and a group name. "Reports & Settings" and "Settings" overlap. | [admin-kids-attendance-desktop.png](screenshots/admin-kids-attendance-desktop.png), [admin-class-schedule-desktop.png](screenshots/admin-class-schedule-desktop.png) | See the simplified IA in §3. |
| A4 | **High** | **Out-of-scope modules are still exposed:** the "Fees & Payments" group ("Payments Features", "Payment Gateway & Invoices – Coming Soon"), a "Fee Status: Pending" column on Kids, and a "Revenue ₹0" chart in Analytics. Scope v1.1 removes payments. | [admin-students-class-packages-desktop.png](screenshots/admin-students-class-packages-desktop.png), [admin-academy-analytics-desktop.png](screenshots/admin-academy-analytics-desktop.png) | Hide behind a feature flag. Rename the remaining "Class Packages" to **Enrolments** (24 sessions, 3-month validity, manual activation), which is what admins actually manage. |
| A5 | **High** | **Data shown is wrong in ways an admin would notice immediately:** coaches appear as kids (`COACH-KARTHIK-N`, "yrs • Athlete", parent "Guardian"); the attendance date is hard-coded to `11/11/2026` (`AttendanceManagement.jsx:52`) when today is 28 Nov; programs are generic ("Junior Football Champions", "Basketball Rising Stars") rather than the real Multi-Sports, Little Flippers, Little Yogis and Art of Falling. | [admin-kids-desktop.png](screenshots/admin-kids-desktop.png) | Seed realistic data. Default every date picker to today (Asia/Kolkata). |
| A6 | Medium | Dashboard KPI labels are truncated ("NEW ENQUIRI…", "DEMO AS…"). The page header says "Program & Classes 👋 / Dashboard" on a non-dashboard page. The tab bar overflows and clips ("Le…" for Leave Requests). | [admin-landing-desktop.png](screenshots/admin-landing-desktop.png), [admin-compensation-classes-desktop.png](screenshots/admin-compensation-classes-desktop.png) | Shorter labels ("Enquiries", "Demos done"). Breadcrumb from the route. Scrollable tabs with a fade, or move tabs into the nav. |
| A7 | Medium | Six or seven filter dropdowns sit above every table (Enquiries, Attendance, Packages). This is heavy for daily use. | [admin-kids-attendance-desktop.png](screenshots/admin-kids-attendance-desktop.png) | Show 2 primary filters (Centre, Date) plus "More filters". Remember the last centre per user. |
| A8 | Low | Row actions on demos go off the right edge ("Convert t…"). | [admin-demo-desktop.jpg](screenshots/admin-demo-desktop.jpg) | Collapse secondary actions into a ⋯ menu. |

### 2.2 Super Coach portal: 5.5/10

![Super coach dashboard](screenshots/super-coach-landing-desktop.png)

| # | Severity | Issue | Evidence | Fix |
|---|---|---|---|---|
| S1 | High | **Double header:** the global "Good Morning, Super Coach! 👋 / Dashboard" header stays on every page, and module pages add a *second* header with their own search, bell and profile (Coach Management). The breadcrumb always says "Dashboard". | [super-coach-coach-management-desktop.png](screenshots/super-coach-coach-management-desktop.png), [super-coach-attendance-and-progress-desktop.png](screenshots/super-coach-attendance-and-progress-desktop.png) | Show the greeting only on the dashboard. Use one app bar plus a page title. |
| S2 | Medium | Dashboard cards repeat one another ("Authorized Locations" KPI tile *and* card; "Operations Command" tile *and* card; "Class Schedule" *and* "Today's Classes"). | landing | Merge into an **Approvals inbox** (evaluations, leaves, equipment requests to approve), which is the super coach's real job, followed by Today's classes and coach coverage. |
| S3 | Medium | The profile image in the header is broken (alt text "Sup" shows). This affects every role (`images.unsplash.com` hot-links, 94 of them, with no fallback). | landing | Use local assets, or show initials when `onError` fires. |
| S4 | Low | "Attendance & Progress" has 5 page tabs, each with its own filters. "Multi-Location Hub" and "Reports & Analytics" overlap. | [super-coach-attendance-and-progress-desktop.png](screenshots/super-coach-attendance-and-progress-desktop.png) | Group as Approvals / Coaches / Schedule / Attendance / Equipment / Reports. |

### 2.3 Coach portal: 2/10

| Desktop dashboard | Mobile as shipped | Mobile with sidebar CSS fixed |
|---|---|---|
| ![](screenshots/coach-landing-desktop.png) | ![](screenshots/coach-landing-mobile.png) | ![](screenshots/coach-dashboard-cssfix-mobile.png) |

| # | Severity | Issue | Evidence | Fix |
|---|---|---|---|---|
| C1 | **Critical** | **Mobile layout broken:** content is 134 px wide, headings wrap per word, the timer clips, and "Check In" is cut off. Coaches use phones on outdoor fields, so the portal is unusable for them. | [coach-landing-mobile.png](screenshots/coach-landing-mobile.png), [coach-my-batches-mobile.png](screenshots/coach-my-batches-mobile.png) | See bug 1 in §1. |
| C2 | **Critical** | **"Attendance & Leave" crashes** (missing `CalendarPlus` import), so coaches cannot mark attendance at all. Every "Mark Attendance" shortcut on the dashboard leads to the crash. | [coach-attendance-and-leave-desktop.png](screenshots/coach-attendance-and-leave-desktop.png), [coach-attendance-and-leave-mobile.png](screenshots/coach-attendance-and-leave-mobile.png) | See bug 2 in §1. |
| C3 | **Critical** | **The attendance UI is the admin desktop register reused** (`<AttendanceManagement portalRole="coach">`). On a phone (after the fixes) the coach scrolls past 7 filter controls before reaching the list. The table is 557 px inside a 348 px card (horizontal scroll), so the Present/Absent buttons are off-screen on the right. The buttons are 11 px text, `py-1` (about 26 px tall), with no confirmation dialog. For the logged-in coach the register shows **"No students found"**. | [coach-attendance-cssfix-mobile.png](screenshots/coach-attendance-cssfix-mobile.png), [coach-attendance-register-cssfix-mobile.png](screenshots/coach-attendance-register-cssfix-mobile.png) | Build a dedicated **"Today's class → roll call"** screen: auto-select the current class from the schedule; one full-width card per child with name, photo and flags (Demo pinned on top in a distinct colour, Comp, Special needs); a 56 px two-state toggle (✓ Present / ✗ Absent) with "Mark all present"; a sticky bottom "Submit (12/14)" bar followed by a confirmation sheet; high-contrast theme for sunlight (navy on white, 16 px or larger). |
| C4 | High | **Three nav items open the same page:** "My Performance", "Announcements" and "My Profile" all render "My Coach Workspace" (a leave dashboard). The required coach level and credits progress bar, and the announcements list, are missing. | [coach-my-performance-desktop.png](screenshots/coach-my-performance-desktop.png), [coach-announcements-desktop.png](screenshots/coach-announcements-desktop.png), [coach-my-profile-desktop.png](screenshots/coach-my-profile-desktop.png) | Use five destinations: **Today** · **Schedule** · **Evaluations** · **Equipment** · **Me** (level, leave, profile). Put them in a bottom tab bar on mobile. |
| C5 | High | **Identity is inconsistent:** the logged-in user is Arun Prakash (sidebar), but Evaluations shows "Coach Sam – Lead Coach" in the header, and the dashboard says 0 sessions while the schedule lists Coach Sam's classes. | [coach-evaluations-desktop.png](screenshots/coach-evaluations-desktop.png) | Take the identity from the session everywhere. |
| C6 | Medium | Mobile measurements on the coach dashboard (with the CSS fix): **20 of 24** controls are under 44 px tall (15 under 32 px), and **47 of 79** text elements are under 12 px. The hidden hamburger drawer is the only navigation. | [coach-dashboard-cssfix-mobile.png](screenshots/coach-dashboard-cssfix-mobile.png), [coach-nav-open-mobile.png](screenshots/coach-nav-open-mobile.png) | Minimum 44 px targets and 14–16 px body text. Bottom nav with 5 items or fewer. |
| C7 | Medium | The Evaluations editor is a 3-column desktop layout (child list, form, notes) with free-text inputs that truncate. On mobile it is unusable even with the CSS fix. | [coach-evaluations-desktop.png](screenshots/coach-evaluations-desktop.png), [coach-evaluations-mobile.png](screenshots/coach-evaluations-mobile.png) | Stepper per child with large star or slider controls. Notes in a bottom sheet. |

### 2.4 Parent portal: 4/10 (desktop 6.5, mobile 2)

| Desktop dashboard | Mobile as shipped | Mobile with sidebar CSS fixed |
|---|---|---|
| ![](screenshots/parent-landing-desktop.png) | ![](screenshots/parent-landing-mobile.png) | ![](screenshots/parent-dashboard-cssfix-mobile.png) |

**Does it meet "uncluttered, friendly, colourful, inviting, not like a professional landing page"?** *Partly, on desktop only.*
- ✅ **Colourful and friendly:** pastel skill cards (mint, peach, lilac, sky), a cartoon kids illustration, a warm greeting, a colour-coded attendance calendar ([parent-attendance-desktop.png](screenshots/parent-attendance-desktop.png)), and the **"Autumn Adventure" skill trail** with badges ([parent-achievements-desktop.png](screenshots/parent-achievements-desktop.png)). That trail is the best screen in the product and matches the brief exactly.
- ❌ **Uncluttered:** the dashboard has 7 sections plus an 8-tile "Parent Quick Hub" that duplicates the sidebar. The attendance page shows 4 KPI tiles, a calendar, a details panel *and* a leave form at the same time. Measured on mobile (CSS fix): **40 of 142** text elements under 12 px, and **all 47 of 47** controls under 44 px.
- ❌ **"Not like a professional landing page":** the dark "SaaS" sidebar, "Parent ID: PAR-002", the IDs "LS-CH-2026-1045 / LOC-002" and the "Programs" catalogue with marketing hero ("Build Skills · Stay Active · Make Friends") read as corporate rather than playful ([parent-programs-desktop.png](screenshots/parent-programs-desktop.png)).
- ❌ **Ease of use on the device parents actually use (a phone):** broken by the layout bug ([parent-programs-mobile.png](screenshots/parent-programs-mobile.png)).

| # | Severity | Issue | Evidence | Fix |
|---|---|---|---|---|
| P1 | **Critical** | Mobile layout broken (same root cause as C1). | [parent-landing-mobile.png](screenshots/parent-landing-mobile.png), [parent-attendance-mobile.png](screenshots/parent-attendance-mobile.png) | See bug 1 in §1. |
| P2 | High | **Out-of-scope payments are exposed to parents:** "Fees & Payments" nav item, "Make Tuition Payment" button (twice), and a "Fees & Payments" Quick Hub tile. | [parent-fees-and-payments-desktop.png](screenshots/parent-fees-and-payments-desktop.png) | Remove. Replace with **"My Enrolment"**: sessions left (for example 14/24), end date, comp credits, with "Contact academy on WhatsApp" for renewal. |
| P3 | High | **Too dense and too small for a parent on a phone:** 10–11 px text is used about 1,350 times across the codebase (`text-[10px]` 714, `text-[11px]` 642). | [parent-attendance-cssfix-mobile.png](screenshots/parent-attendance-cssfix-mobile.png) | Parent type scale: 16 px body, 14 px minimum meta, 20–28 px headings. One primary card per screen section. |
| P4 | High | **No mobile navigation pattern:** only a hamburger drawer with 7 items, and the dark drawer clashes with the "colourful" brief. | [parent-nav-open-mobile.png](screenshots/parent-nav-open-mobile.png) | Bottom tab bar with 4–5 items: **Home · Attendance · Progress · Messages · More**. Use a light or brand-gradient drawer. |
| P5 | Medium | Generic greeting "Good Morning, Parent!" although the name (Karthik K) is known. "Enrolled in Athletics" rather than the real program. Broken child avatar and program photos show alt text (Unsplash hot-links). | [parent-landing-desktop.png](screenshots/parent-landing-desktop.png), [parent-programs-desktop.png](screenshots/parent-programs-desktop.png) | Personalise with the parent and child names. Local illustrations per real program (Multi-Sports age bands, Little Flippers, Little Yogis, Art of Falling). Initials or illustration fallback for images. |
| P6 | Medium | The leave and compensation request form is open inline next to the calendar, so it is always visible (clutter). The comp-credit balance and re-enrolment date (PRT-02, SESS-11) are not surfaced prominently. | [parent-attendance-desktop.png](screenshots/parent-attendance-desktop.png) | A summary strip "18 attended · 6 left · 1 comp credit · renews 31 Jan", with "Request leave" and "Book make-up" as two big buttons that open a sheet. |
| P7 | Low | A success toast "Terms & Conditions accepted" covers the bottom of the mobile screen until dismissed. | [parent-dashboard-cssfix-mobile.png](screenshots/parent-dashboard-cssfix-mobile.png) | Auto-dismiss after 4 s. Respect safe-area insets. |

---

## 3. Information architecture

### 3.1 Current state

| Portal | Top-level items | Total nav entries | Depth | Notes |
|---|---|---|---|---|
| Admin | 11 (Dashboard + 10 groups) | **50** | 3 levels (group → sub-item → in-page tabs, often repeating the sub-items) | Accordion opens one group at a time. Labels are system-oriented ("Access Management", "Raw Data Export", "Settings Audit Log"), not task-oriented. |
| Super Coach | 9 | 9 | 2 (pages contain 3–5 tabs) | Reasonable. |
| Coach | 8 | 8 | 2 | 3 items are duplicates of the same page. |
| Parent | 7 | 7 | 2 | Includes an out-of-scope item (Fees). |

**Is it too many modules for an admin?** Yes. 50 entries is about 5× what a front-desk academy admin needs every day. The rule of thumb in `ui-ux-pro-max` (nav ≤ 7±2 top-level items; avoid "overloaded nav") is broken, and items needed every few minutes (today's attendance, call-backs) sit next to items needed a few times a year (backup, brand palette, T&C versions).

### 3.2 Proposed admin navigation (follows the real daily workflow)

```
TODAY (home)          ← call-backs due, demos today, classes today, unmarked attendance, pending comp/break requests
──────────── Daily workflow ────────────
1. Leads              ← all sources, "Call now" flag, funnel filter chips (New / Active / Stale / Lost)
2. Demos              ← booked, attended, outcome → "Convert to enrolment"
3. Enrolments         ← children + parent accounts + 24-session packages, activate manually, re-enrol marker
4. Classes            ← batches & schedule (calendar), coach assignment shown read-only
5. Attendance         ← today's registers by centre, edit with confirmation + audit
6. Comp & Breaks      ← make-up slots, break requests, approvals
7. Messages           ← WhatsApp/announcements/templates in ONE page with tabs
8. Reports            ← funnel, attendance, retention, export
──────────── Admin (collapsed) ─────────
⚙ Setup               ← centres, programs & age bands, academic calendar, T&C, users & roles, equipment, audit log, backup
```

- 9 top-level items. All daily work is one click away. Configuration sits behind a single "Setup" area.
- Removed from v1.1: Fees/Payments, Payment Gateway, Brand Palette (move to Setup), separate "Reports & Settings" vs "Settings".
- **People** splits by job: children and parents live in *Enrolments*; coaches are managed by the Super Coach (requirement: "only the super coach assigns coaches"), with a read-only list in Setup → Users.
- Each item maps to one route (React Router per the migration plan), so the URL reflects state and deep links work (web-design-guidelines: "URL reflects state").

**Coach (mobile bottom bar):** Today · Schedule · Evaluations · Equipment · Me.
**Parent (mobile bottom bar):** Home · Attendance · Progress · Messages · More (Programs, Feedback, Coach profiles, Settings).
**Super Coach:** Approvals · Coaches · Schedule · Attendance · Equipment · Reports.

---

## 4. Mobile usability (Coach attendance and Parent)

Measured at 390×844 with touch emulation. "As shipped" shows the real behaviour. "CSS fix" shows the design behind the layout bug.

| Page | As shipped: main width | CSS fix: controls under 44 px tall | CSS fix: text under 12 px | Horizontal scroll |
|---|---|---|---|---|
| Coach Dashboard | **134 px** | 20 / 24 (15 under 32 px) | 47 / 79 | Page: no. Content clipped by `overflow-hidden`. |
| Coach Attendance | crash → 134 px | 19 / 19 | 5 / 33 | **Yes, inside the register card** (table 557 px in 348 px) |
| Parent Dashboard | **134 px** | 13 / 13 | 31 / 89 | Page: no. Content clipped. |
| Parent Attendance | **134 px** | **47 / 47** (12 under 32 px) | 40 / 142 | No |

Other findings:
- **Login inputs use 12–13 px text**, so iOS Safari zooms in on focus (rule `readable-font-size`: 16 px minimum on inputs). The demo-fill pills are 20 px tall and the password eye toggle is 16×16 px ([login-mobile.png](screenshots/login-mobile.png)). (Demo credentials are hard-coded in `SpartzenLoginPage.jsx`, which violates the `CLAUDE.md` security rules. Remove them before any pilot.)
- The sidebar expands on hover (`onMouseEnter`), so touch devices with a pointer get inconsistent behaviour (rule `hover-vs-tap`).
- No `touch-action: manipulation`, no safe-area insets, no `overscroll-behavior` on drawers or modals.
- **Outdoor readability:** the attendance status colours rely on pastel chips (emerald-600 on white is 3.77:1). White text on Spartan orange `#F4510B` is **3.48:1**, which fails AA for normal text, and this combination is on every primary button. In direct sunlight, use navy `#172B50` on white (14:1) for the roll-call list and a darker orange (`#C2410C`, about 5.2:1) for buttons.

---

## 5. Accessibility

| Check (skill rule) | Finding | Severity |
|---|---|---|
| `focus-states` | `outline-none` / `focus:outline-none` appears **381×**. `focus-visible` appears **0×**. Many custom buttons have no visible keyboard focus. | High |
| `aria-labels` / icon-only buttons | **31** `aria-label`s for **1,035** `<button>`s. Icon-only header buttons (search, bell, upload, calendar), the pin toggle, row ⋯ menus and the eye toggle are mostly unlabeled (some use `title`). | High |
| `form-labels` | 517 `<label>` but only **3** `htmlFor`. Most labels are not programmatically tied to their inputs. | High |
| `color-contrast` | White on `#F4510B` is 3.48:1 (fails for text under 18.7 px bold). Orange text on cream `#FFF4E8` is 3.21:1. Placeholder `#8A99AD` is 2.9:1. `#94A3B8` meta text ("Coach Assessed") is 2.56:1. `#172B50` at 60 % opacity is 3.98:1. Passing: `#485C82` body text 6.7:1, sidebar sub-items at white/60 on teal about 4.5:1. | High |
| `color-not-only` | Attendance calendar days are coloured circles only (the legend is separate). Status relies on colour. | Medium |
| `no-emoji-icons` | 82 emoji or dingbat glyphs in JSX (👋 in every page header, 🏆 📍 🕒 ⚽ 🥋, ★/☆ as rating). Most iconography correctly uses lucide-react, so emoji are inconsistent. Emoji are acceptable as decorative flourishes for the *parent* brief, but must be `aria-hidden` and not carry meaning. | Low–Medium |
| `skip-links`, `heading-hierarchy` | No skip link. Every page renders the global "Good Morning…" `h1` plus a module `h1`. | Medium |
| `reduced-motion` | `animate-*` appears 154× and `transition-all` 643×, with **no** `prefers-reduced-motion` handling (both skills flag `transition: all`). | Medium |
| `alt-text` | Alt text exists, but because images are hot-linked with no fallback, alt strings render in the UI as visible text ("Smiling Young Spartan Athlete", "Football"). | Medium |
| Errors | The error boundary is friendly but exposes the raw message ("CalendarPlus is not defined") to end users. | Low |

---

## 6. Visual consistency

- **Colour:** brand tokens exist in `tailwind.config.js` (`spartan.orange`, `spartan.navy`, …) but are used **0** times. Instead there are **8,759** raw `#F4510B` / `#172B50` literals and **226** distinct hex values in JSX (rule: "semantic colour tokens, no raw hex"). Admin uses a blue/teal sidebar. Other portals use near-black `#0B0F17`. KPI cards come in at least 3 styles (white with icon, pastel tinted with swoosh, pastel with border).
- **Typography:** one family (Plus Jakarta Sans, with Inter also loaded but rarely used), which is good. The scale is ad hoc: `text-[8.5px]`, `[9px]`, `[9.5px]`, `[10px]`, `[10.5px]`, `[11px]`, `[11.5px]`, `[13px]`, `[14.5px]`… No 12/14/16/20/24/32 scale.
- **Radius and shadow:** `rounded-xl` (1,571), `2xl` (541), `3xl` (88) plus arbitrary `[22px]`/`[24px]`/`[26px]`/`[28px]`. There are 11 shadow utilities in use, and the custom `shadow-card`/`shadow-subtle` tokens are underused. Define 3 elevations (flat, card, overlay) and 3 radii (8, 12, 20).
- **Spacing and headers:** page headers differ per module (icon tile + title; eyebrow badge "MODULE 9" + title; breadcrumb + title; duplicate global greeting). Use one `PageHeader` component (title, optional subtitle, primary action) and drop internal jargon ("MODULE 3 • TIMETABLE, VENUES & CONFLICT GUARD", "Admin Command Center", "Auto-synchronized…").
- **Parent vs staff:** the parent portal uses the same dark sidebar and card system as the admin console, so it looks like a staff tool. It needs its own lighter, rounder, more illustrated theme (see §7).

## 7. Performance perception

- A single JS chunk of **2.92 MB (644 KB gzip)**, plus 150 KB CSS. All four portals, jsPDF, html2canvas and the 7,864-line `CrmContext` load before the login screen renders. On a mid-range Android phone over 4G at an outdoor venue, expect **4–8 s** to interactive.
- No route-level code splitting (rules `bundle-splitting`, `lazy-loading`). Vite warns about it.
- 94 hot-linked Unsplash images with no `width`/`height`, `loading="lazy"` or fallback, which causes layout shift and broken tiles offline.
- Google Fonts loads 2 families with 9 weights. Only Plus Jakarta Sans is needed (rule `font-loading`: preload one or two weights).
- **Fix:** `React.lazy` per portal and per module; dynamic `import('jspdf')` and `import('html2canvas')` on export click; local WebP images with fixed dimensions; skeleton loaders instead of blank cards; a goal of a login chunk under 200 KB gzip.

---

## 8. Prioritised UX fix list

| Priority | Fix | Portals | Effort |
|---|---|---|---|
| **P0-1** | Remove `relative` from the `<aside>` class list (mobile layout) and verify at 360/390/768 px. | All | XS |
| **P0-2** | Import `CalendarPlus` in `CoachPortalView.jsx`. Add the `react/jsx-no-undef` lint rule and a smoke test that clicks every nav item for every role. | Coach | XS |
| **P0-3** | Build a dedicated mobile **roll-call** screen for coaches: current class auto-selected, demo kids pinned on top in a distinct colour, 56 px toggles, "Mark all present", sticky submit, **confirmation sheet**, offline-tolerant. | Coach | M |
| **P0-4** | **Confirmation dialog and audit entry** for every attendance, comp, break or enrolment change (coach and admin). Show "edited by/at" on rows. | Admin, Coach | S |
| **P1-1** | Priority flag system (Call now · Special needs · Age out of band · Re-enrol ×N · Demo · Comp), icon plus keyword plus colour, sorted to the top. Used in Leads, Demos, Enrolments, Attendance and Today. | Admin, Coach, Super Coach | M |
| **P1-2** | Remove Fees & Payments (admin nav, parent nav, "Make Tuition Payment", revenue chart, Fee Status column) per scope v1.1. Replace with an "Enrolment / sessions left" view. | Admin, Parent | S |
| **P1-3** | Restructure the admin nav to the 9-item workflow IA (§3.2) with one route per page. Remove duplicate in-page sub-navs. Align labels with page titles. | Admin | M |
| **P1-4** | Mobile bottom tab bars (Coach: 5 items, Parent: 5 items). Mobile type scale with 16 px body and 44 px minimum targets. | Coach, Parent | M |
| **P1-5** | Parent theme pass: light, colourful shell (no dark sidebar), personalised greeting, one summary strip (sessions left, comp credits, renewal date), the skill trail on the dashboard, real program illustrations, and IDs hidden. | Parent | M |
| **P1-6** | Fix the coach nav duplicates (My Performance, Announcements, Profile) and build the coach level and credits view from the requirements. | Coach | S–M |
| **P2-1** | Accessibility sweep: `focus-visible` rings, `aria-label` on icon buttons, `htmlFor`/`id` pairs, a darker orange for text and buttons (≥4.5:1), `prefers-reduced-motion`, a skip link, a single `h1` per page. | All | M |
| **P2-2** | Design tokens: use the `spartan.*` Tailwind colours, plus a type scale, radius scale and 3 elevations. Lint against arbitrary `text-[Npx]` and raw hex. | All | M |
| **P2-3** | Single `PageHeader`. Greeting on the dashboard only. Real breadcrumbs. Remove internal jargon badges. Fix identity mismatches (Coach Sam vs Arun; "Parent" vs the real name). | All | S |
| **P2-4** | Code-split per portal and module, and lazy-load jsPDF/html2canvas. Local images with fallbacks and dimensions. Skeleton states. | All | S–M |
| **P2-5** | Realistic seed data (real programs, age bands and centres; coaches not listed as kids). Default dates to today (Asia/Kolkata). Shorter KPI labels. Remove hard-coded demo credentials from the login page. | All | S |
| **P3** | Collapse row actions into ⋯ menus. Progressive filters ("More filters"). Auto-dismiss toasts and respect safe areas. Emoji become `aria-hidden` decoration only. | All | S |

---

### Appendix: screenshot index

`login-desktop`, `login-mobile` · Admin (15): `admin-landing`, `-enquiries`, `-demo`, `-kids`, `-coaches`, `-create-batch`, `-class-schedule`, `-attendance-overview`, `-kids-attendance`, `-compensation-classes`, `-students-class-packages`, `-location-inventory`, `-accounts-directory`, `-inbox`, `-academy-analytics` · Super Coach (9): `super-coach-landing` and every nav item · Coach desktop (8) and mobile (9, including 3 `cssfix`) · Parent desktop (7) and mobile (9, including 2 `cssfix`). All files are in [`screenshots/`](screenshots/).
