# CKMOS Design System and UX Specification

## 1. Design intent

**Direction:** Editorial Tech Wrapped — a calm, numbers-first institutional report and operational workspace, not an ordinary SaaS dashboard.

CKMOS should feel like a dependable, high-craft enterprise product used every day by students, faculty, administrators, and university leadership. The same visual language scales from an annual or term-level executive overview down to daily operational queues and tools.

**Core principles:**
1. **Hierarchy over decoration.** The user should immediately understand where they are, what number matters most, what needs attention, and what action to take.
2. **Numbers first.** Lead dashboards and summaries with tabular, real institutional data — never placeholder vanity metrics.
3. **Neutral background, disciplined colour.** Stay on the ivory canvas; reserve green strictly for achievement and activity.
4. **Lots of space.** Use generous rhythm on dashboards and reading surfaces, while keeping dense operational workspaces compact and legible.
5. **Role-aware, not role-fragmented.** Each role gets a tailored home view, while navigation, tokens, and interaction patterns stay consistent.
6. **Trust through transparency.** Show status, owner, timestamps, approval state, source, and execution history for important operations.
7. **Accessible by default.** Keyboard access, verified contrast, semantic labels, focus rings, and responsive layouts are requirements.

---

## 2. Visual language

### 2.1 Tokens (`styles/tokens.css`)

Place the canonical tokens in `packages/design-tokens/styles/tokens.css` and consume them across web, mobile, and desktop clients.

```css
:root {
  --ivory: #F7F7F3;  --white: #FFFFFF;  --ink: #171918;
  --green: #168344;  --mint: #D0EBDD;   --grey: #E5E2D9;
  --blue: #347FC1;   --blue-dark: #34789D;
  --yellow: #F1DE56; --amber: #B87919;

  --radius-lg: 28px; --radius-md: 20px;
  --border: 1px solid var(--grey);
  --shadow: 0 12px 32px rgb(23 25 24 / 0.06);
  --gap: 20px;

  --font-head: 'Space Grotesk', Inter, system-ui, sans-serif;
  --font-mono: 'IBM Plex Mono', 'JetBrains Mono', monospace;
}
```

| Token group | Usage |
|---|---|
| `--ivory` | Main application canvas |
| `--white` | Default cards, tables, panels |
| `--ink` | Primary text, primary buttons, dark hero stat cards (with `--white` or `--ivory` text) |
| `--green` / `--mint` | Achievement, healthy status, completed activity, heatmap peak/steps |
| `--grey` | Hairline borders, dividers, flat loading skeletons, inactive heatmap cells |
| `--blue` / `--blue-dark` | Chart segments and large visual shapes (not small text) |
| `--yellow` / `--amber` | Attention/low-threshold highlights (`--yellow` card surface with `--ink` text; `--amber` for shapes and large text) |

- **Currency formatting:** Institution-configurable. Default is **INR (`₹`, Indian digit grouping)** formatted strictly from **integer paise** (never floating-point money). Other institutions may configure their ISO currency and locale formatting rules without changing underlying integer minor-unit math.
- **Dark theme:** Individual hero cards use `--ink` background with `--white` or `--ivory` text. A full dark mode may be added later only as a designed token set, never inverted colours.
- **Error / destructive hue:** Prefer high-contrast `--ink` text, explicit labels, borders, and `--yellow`/`--amber` cues. Do not introduce neon or arbitrary reds; if an institution requires a dedicated destructive token beyond `--ink`/`--amber`, add one verified token centrally in `packages/design-tokens`.

### 2.2 Background

Ivory canvas with a 20px micro-dot grid and very faint paper grain:

```css
body {
  background-color: var(--ivory);
  background-image: radial-gradient(rgb(23 25 24 / 0.07) 1px, transparent 1px);
  background-size: 20px 20px;
}
body::after {
  content: ""; position: fixed; inset: 0; pointer-events: none; opacity: 0.04;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='.9'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E");
}
```

The radial gradient only draws the dots. **There are no decorative gradients.**

### 2.3 Typography

Load `Space Grotesk` and `IBM Plex Mono` via Google Fonts, or self-host with `@fontsource` (recommended for dedicated/private university deployments and strict offline/CSP environments).

| Role | Font | Size / weight |
|---|---|---|
| Key number | Space Grotesk | `clamp(3rem, 9vw, 7rem)` / 700, tabular figures |
| Headline | Space Grotesk | `clamp(2rem, 5vw, 4rem)` / 700 |
| Card title | Space Grotesk | `1.25rem` / 600 |
| Body | Space Grotesk | `1rem` / 400 |
| Section label | IBM Plex Mono | `0.75rem`, uppercase, letter-spacing `0.12em` |
| Metadata, handles, IDs | IBM Plex Mono | `0.8125rem` |

- Always enable `font-variant-numeric: tabular-nums` for currency, attendance rates, marks, counts, IDs, and dates.
- Keep uppercase micro-labels concise and high-contrast.

### 2.4 Shape, elevation, and spacing

- Major dashboard surfaces use `--radius-lg` (`28px`); secondary cards, panels, and inputs use `--radius-md` (`20px`) or restrained rounded corners inside dense controls.
- Use `--border` (`1px solid var(--grey)`) as the default structural separator.
- Reserve `--shadow` (`0 12px 32px rgb(23 25 24 / 0.06)`) only for floating hierarchy (menus, dialogs, drawers, floating Workflow Studio panels).
- Use generous **28px card padding** and **20px grid gaps** (`--gap`) on bento dashboards and report summaries.
- Use tighter **16–20px padding** on dense operational workspaces (Workflow Studio, OCR Review, Marks Entry, wide Data Tables) while preserving the same ivory canvas, tokens, typography, and hairline borders.
- Motion clarifies state transitions only; avoid decorative animations and always respect `prefers-reduced-motion`.

---

## 3. Layout and application shell

### 3.1 Bento layout (dashboards and summaries)

Dashboards, term/year reviews, and summary pages use a **12-column bento grid**, `max-width: 1200px`, centered on the ivory canvas, collapsing to **1 column below `640px`**. Card padding is `28px`.

```text
INSTITUTION OVERVIEW
(emblem) @campus-code                           {TERM / YEAR} IN REVIEW
Your semester at a glance.

┌──────────────────────────────┬──────────────────┐
│ FEES COLLECTED (dark card)   │ ENROLLED STUDENTS│
│ ₹ 4,82,30,000                │ 1,248            │
├───────────────┬──────────────┼──────────────────┤
│ ATTENDANCE    │ BELOW THRESH │ PENDING APPROVALS│
│ (mint card)   │ (yellow)     │                  │
├───────────────┴──────────────┴──────────────────┤
│ DAILY ATTENDANCE & ACTIVITY — heatmap           │
├─────────────────────────────────────────────────┤
│ FEE COLLECTION BY PROGRAMME — segmented bar     │
└─────────────────────────────────────────────────┘
                                   CKMOS · {year}
```

> Numbers in the wireframe above are illustrative placeholders only. Live screens display real, permission-filtered institutional data only.

### 3.2 Desktop web shell

- Collapsible left navigation (on `--ivory` or `--white` with `--border`), minimal top utility bar (institution/campus switcher when multi-scope, global search trigger, help, notifications, profile), central content area.
- For **dashboards/reports**, constrain the content area to `max-width: 1200px` using the 12-column bento grid.
- For **dense workspaces** (Workflow Studio canvas, OCR side-by-side preview, Marks Entry grids, wide multi-column tables), allow full available workspace width with tighter padding so users do not scroll unnecessarily.
- If the deployment has only one institution/campus, omit the redundant switcher.

### 3.3 Mobile layout

- Single-column stack below `640px` with compact header and bottom navigation for high-frequency destinations (Home, Timetable, Tasks, Notifications, Profile).
- Full-screen forms and focused detail pages; deep links from push notifications.
- Replace wide administrative tables with stacked card/list views using monospace IDs and right-aligned tabular figures.
- Wrap every `Heatmap` inside a horizontal scroll container so full-year grids never overflow `375px` viewports.

### 3.4 Desktop app (Tauri)

- Reuse the web shell directly inside the Tauri window.
- Respect OS window controls, keyboard shortcuts, deep links, and optional native notifications.
- Preserve identical tokens, permissions, and session security as the browser client.

---

## 4. Information architecture and navigation

Primary navigation groups (permission-filtered; backend enforces every route regardless of nav visibility):

1. **Overview** — role-specific bento dashboard and task inbox.
2. **People** — students, faculty, staff, guardians, admissions.
3. **Academics** — programmes, courses, terms, sections, timetable.
4. **Operations** — attendance, examinations, documents, finance.
5. **Campus** — library, hostel, transport, events (enabled per institution).
6. **Automation** — workflow studio, approvals, execution history, templates.
7. **Insights** — reports, analytics, term/annual review, scheduled reports.
8. **Administration** — users, roles, settings, integrations, audit logs.

---

## 5. Role-based dashboard specifications

Every role dashboard uses the **12-column bento grid** (`28px` padding, `20px` gap), leading with real tabular numbers and immediate tasks before secondary analytics.

### 5.1 Super Admin / University Admin
- **Top row:** Dark `StatCard` for primary institutional figure (e.g., term fee collection or enrollment total) + white `StatCard` for active students / campus health.
- **Second row:** Mint `StatCard` (overall attendance / healthy KPI), yellow `StatCard` (workflows needing attention / overdue approvals), white `StatCard` (approvals awaiting action).
- **Full-width rows:** Daily activity/attendance `Heatmap`, `SegmentBar` (e.g., collection or enrollment by programme/department, top 5 segments), recent activity & audit `Table`.

### 5.2 HOD / Department Admin
- **Top row:** Dark `StatCard` (department attendance rate or active cohort count) + white `StatCard` (active course offerings / faculty coverage).
- **Second row:** Mint `StatCard` (assessments completed), yellow `StatCard` (students below attendance threshold), white `StatCard` (pending department approvals).
- **Full-width rows:** Department daily attendance `Heatmap`, `SegmentBar` (cohort/course breakdown), shortage watchlist & scheduled report status `Table`.

### 5.3 Faculty
- **Top row:** Dark `StatCard` (classes remaining today / term completion) + white `StatCard` (attendance submissions pending).
- **Second row:** Mint `StatCard` (submitted marks/assessments), yellow `StatCard` (marks-entry deadlines / advisee alerts), white `StatCard` (leave/request status).
- **Full-width rows:** Today's timetable & deadlines `Table`, teaching/submission activity `Heatmap`, relevant notices.

### 5.4 Student
- **Top row:** Dark `StatCard` (overall attendance % or current CGPA — only released/authorized figures) + white `StatCard` (fee balance in configured currency / INR `₹`).
- **Second row:** Mint `StatCard` (courses on track), yellow `StatCard` (courses near/below configured threshold), white `StatCard` (upcoming exam/assignment deadlines).
- **Full-width rows:** Personal daily attendance `Heatmap`, `SegmentBar` (credit/course progress), today's timetable & notices `Table`, plain minimal AI assistant entry point.
- Never expose other students' personal data through rankings or broad lists unless policy and permissions explicitly permit it.

### 5.5 Finance Officer
- **Top row:** Dark `StatCard` (net collected in selected period, INR `₹` paise-accurate) + white `StatCard` (pending reconciliation count/amount).
- **Second row:** Mint `StatCard` (verified payments today), yellow `StatCard` (overdue invoices / failed callbacks), white `StatCard` (refund/concession queue).
- **Full-width rows:** Daily collection `Heatmap`, `SegmentBar` (collection by fee head or programme), recent payments & ledger exceptions `Table`.

### 5.6 Examination Office
- **Top row:** Dark `StatCard` (upcoming exams / readiness %) + white `StatCard` (marks-entry completion).
- **Second row:** Mint `StatCard` (verified/published results), yellow `StatCard` (eligibility exceptions), white `StatCard` (awaiting approval / re-evaluation requests).
- **Full-width rows:** Submission progress `Heatmap`, `SegmentBar` (status distribution across programmes), moderation & publication queue `Table`.

---

## 6. Key screens

Dense operational screens keep CKMOS's exact tokens, fonts, ivory canvas, flat surfaces, and hairline borders, while switching to **tighter padding (`16–20px`)** and full workspace width where needed.

### 6.1 Workflow Studio (workspace layout)

```text
+-------------------------------------------------------------------------------+
| Workflow name | Draft v3 | Validate | Test run | Activate | More              |
+----------------------+--------------------------------------+-----------------+
| Node palette         | Workflow canvas (ivory micro-dot)    | Node settings   |
| Triggers             |                                      |                 |
| Conditions           | [Trigger] -> [Condition]             | Configuration   |
| Approvals            |                  |                   | Input schema    |
| Actions              |             [Approval]               | Permissions     |
| Delays               |                  |                   | Test values     |
| End                  |               [Action]               |                 |
+----------------------+--------------------------------------+-----------------+
| Validation results / execution preview / version history                    |
+-------------------------------------------------------------------------------+
```

- Typed node palette with search and clear categories; schema-aware forms (no raw JSON in the normal path).
- Visible edges, branches, and failure paths on the `--ivory` micro-dot canvas using `--border` and `--ink`/`--green` active states.
- Clear lifecycle states: `Draft`, `Validated`, `Active`, `Paused`, `Archived`.
- Test/simulation mode with masked sample data; display required permissions, approval checkpoints, and outbound message impact before activation.
- Version history, diff summary, and safe retry/replay controls for failed nodes.

### 6.2 Approval Inbox
- Tabs: Assigned to me, My requests, Delegated, Completed.
- Clean `Table`/card list showing monospace ID, requester, subject, scope, deadline, age, and impact label.
- Detail panel shows original request, linked source records, policy context, and audit trail.
- Approve/reject uses `--ink` fill primary and outline secondary buttons with optional/mandatory comments per policy. No bulk approval for high-impact actions without explicit safeguards.

### 6.3 Student Profile
- Header with identity (avatar, name, monospace registration ID / `@id`, programme/cohort metadata) followed by optional mini bento summary cards (attendance, fee balance, earned credits).
- Tabs: Overview, Personal, Academic, Attendance, Fees, Examinations, Documents, Requests, Activity.
- Clearly label who can see/edit each sensitive section; preserve status history and record source.

### 6.4 Student / Faculty List Pages (1,000+ record scale)
- Search, filters, saved views, sort, column selector, cursor pagination, and permission-checked export.
- Bulk actions (including CSV/XLSX bulk import progress) require a confirmation summary, chunked background status, and audit record.
- Preserve filters when navigating into and back from a record.
- Support empty, flat loading skeleton, no-result, and actionable error states.

### 6.5 Reports & Term Review
- Editorial bento layout for executive snapshots and scheduled term/year reviews; `Table` layout for drill-downs.
- Show report title, owner, definition version, date range, timezone, scope, and last refreshed time.
- Scheduled report settings display recipients and delivery channel before saving; sensitive exports require explicit confirmation and access logging.

### 6.6 AI Assistant
- Calm, editorial interface — **no neon glows, pulsing orbs, gradients, or "AI" gimmicks**.
- Visually distinguish sourced answers, generated summaries, and suggested actions with crisp hairline cards and `IBM Plex Mono` labels.
- Show source links for institutional policy answers and permission-filtered records.
- For proposed write actions, show a confirmation card detailing exact action, target record, consequences, and required approval.
- Include feedback and report-an-issue controls. Never present fabricated text as official university policy.

### 6.7 OCR Review Queue
- Tighter split-pane workspace: original document preview beside extracted fields (`IBM Plex Mono` keys/IDs, tabular extracted values).
- Display confidence and mismatch flags without treating confidence as authenticity.
- Highlight fields requiring manual review using `--yellow` surface / `--amber` border and explicit text labels.
- Preserve reviewer correction history; support confirm, edit, reject, and request-resubmission actions per permission.

---

## 7. Components

### Core Editorial Tech Wrapped components

- **StatCard:** `IBM Plex Mono` uppercase section label, huge `Space Grotesk` tabular key number, one concise line of context. Variants: `white`, `dark` (`--ink` background with `--white`/`--ivory` text), `mint` (`--mint`), `yellow` (`--yellow`).
- **SegmentBar:** `12px` rounded horizontal bar with **at most 5 segments** (`--green`, `--blue`, `--yellow`, `--blue-dark`, `--amber`), paired with a legend showing exact labels and tabular values.
- **Heatmap:** `12px` square cells, `3px` gap. Levels: `#E5E2D9`, `#D0EBDD`, `#8CCBA6`, `#4BA774`, `#168344`. Every cell exposes an accessible text label (e.g., `"12 Mar: 94% attendance"` or `"12 Mar: 42 submissions"`). Wrap in a horizontal scroll container on mobile so a full year never overflows `375px` viewports.
- **Table:** Thin `--grey` borders, `IBM Plex Mono` IDs, right-aligned tabular amounts/numbers, hover surface subtle highlight, keyboard-navigable rows, mobile card/list adaptation.
- **Button:** `--ink` fill with `--white` text for the primary action; crisp `--border` outline (`--ink` text) for secondary actions. Avoid icon-only buttons without tooltips/accessible labels.

### Supporting CKMOS components

Style all supporting primitives strictly with the tokens above:
- App shell, collapsible sidebar, breadcrumb, page header
- Filter bar, saved-view menu, cursor pagination controls
- Status badge (text + minimal icon — never colour alone)
- Timeline and activity feed
- Empty state, error state, flat `--grey` skeleton loader
- Form field, date/time selector, file uploader, document preview
- Command/search palette
- Notification inbox and toast
- Approval card and detail panel
- Workflow node, connector, minimap, validation panel
- Confirmation and destructive-action dialogs
- Audit event row and workflow execution trace

---

## 8. States and feedback

- **Empty:** State clearly what to do next (e.g., `"Add your first programme"`, `"Import your first student batch"`, or `"Create your first workflow"`).
- **Loading:** Flat `--grey` blocks matching the card's exact shape and radius (no shimmering gradients or spinning clutter).
- **Error:** Explain what happened and how to fix it (e.g., `"Only 2 seats left in CS-201. Lower the selection or pick another section."`). Preserve user input after recoverable errors.
- **Save & async feedback:** Every save shows explicit success or failure. Long-running tasks (bulk imports, PDF generation, invoicing, OCR) display queued/progress state with link to job detail.
- **Finality & confirmation:** Do not imply a payment, admission, result, or approval is final until the backend confirms the transition. Require specific confirmation summaries for high-impact actions.
- **Status precision:** Distinguish `Draft`, `Submitted`, `Under review`, `Approved`, `Rejected`, `Published`, `Failed`, and `Cancelled` precisely. Use optimistic UI only for low-risk actions.

---

## 9. Accessibility and responsive requirements

Baseline target: **WCAG 2.2 AA**.

- `--ink` text (`#171918`) is safe on `--ivory`, `--white`, `--mint`, `--yellow`, and `--grey`.
- Dark cards (`--ink` background) must use `--white` or `--ivory` text (`>15:1` contrast).
- `--green` text (`#168344`) reaches **4.8:1 on `--white`** but only **4.48:1 on `--ivory`** — use small green text **only inside white cards**, never directly on ivory.
- `--blue` (`#347FC1`) and `--amber` (`#B87919`) are for **shapes and large text only**, not small body/badge text.
- **Never use colour alone:** always pair status or data encoding with a clear text label or number.
- Visible focus rings on every interactive control; full keyboard operability.
- Semantic headings, form labels, table headers, and ARIA landmarks; accessible summaries/tables alongside `Heatmap` and `SegmentBar`.
- Respect `prefers-reduced-motion`.
- Comfortable touch targets on mobile; horizontal scroll container on full-year `Heatmap` views so `375px` viewports never overflow.
- Test zoom/reflow (up to 200%) and long translated text.

---

## 10. Content and language

- Plain, direct language appropriate for university staff and students.
- Specific action labels (e.g., `"Submit attendance"`, `"Import students"`, `"Publish results"`) over vague labels like `"Proceed"`.
- Explain academic abbreviations on first use or via contextual help.
- Use each institution's configured date, timezone, number, currency (default INR `₹`, Indian digit grouping from integer paise), and language formats.
- Keep policy wording institution-configurable and versioned.

---

## 11. Avoid

- **Glassmorphism** (frosted blur panels, translucent floating chrome)
- **Neon or "AI" styling** (glows, purple/cyan gradients, sparkling icons)
- **Decorative gradients** (radial dot grid on `body` only)
- **Extra icons** (use typography, hierarchy, and numbers instead of icon noise)
- **Heavy shadows** (stick to hairline `--border`; reserve `--shadow` for overlays/dialogs)
- **Clutter** (nested-card overload, unrequested charts, placeholder numbers in live views)

---

## 12. Design quality gates

Before a screen is considered ready:
- Review at desktop (`1200px+`), tablet, and mobile (`375px`, verifying `Heatmap` scrolls cleanly without page overflow).
- Check empty, flat-skeleton loading, error, success, disabled, and permission-denied states.
- Verify contrast rules: no small `--green` text on `--ivory`, no small `--blue`/`--amber` text, `--white`/`--ivory` text on `--ink` cards.
- Verify keyboard navigation, visible focus rings, screen-reader labels, and `prefers-reduced-motion`.
- Confirm zero glassmorphism, neon/AI styling, decorative gradients, or heavy shadows.
- Confirm currency displays from integer minor units (default INR `₹`, Indian digit grouping) and tabular figures are enabled.
- Confirm actions match backend workflows and authorization, and sensitive data is hidden by default in cards, push previews, and screenshots.
