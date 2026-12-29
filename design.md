# CampusOS Design System and UX Specification

## 1. Design intent

CampusOS should feel like a dependable enterprise product used every day by students, faculty, administrators, and university leadership. The interface should be premium and contemporary without looking like a generic analytics template.

**Direction:** premium enterprise dashboard — clean structure, strong information hierarchy, restrained colour, precise typography, subtle depth, generous spacing, and highly usable data tables.

Design principles:
1. **Clarity over decoration.** The user should immediately understand where they are, what needs attention, and what action is available.
2. **Role-aware, not role-fragmented.** Each role gets a tailored home page, while navigation and interaction patterns remain consistent.
3. **Action-oriented dashboards.** Show pending tasks, exceptions, deadlines, and next steps before vanity metrics.
4. **Progressive disclosure.** Keep the default view simple; reveal advanced filters, audit details, and configuration when needed.
5. **Trust through transparency.** Show status, owner, timestamps, approval state, source, and execution history for important operations.
6. **Accessible by default.** Keyboard access, sufficient contrast, semantic labels, focus states, and responsive layouts are requirements.

## 2. Visual language

### 2.1 Palette

Use a neutral base with one confident primary accent. Avoid using colour as the only way to communicate meaning.

| Token | Suggested value | Usage |
|---|---|---|
| `background` | `#F6F8FB` | Main application canvas |
| `surface` | `#FFFFFF` | Cards, tables, panels |
| `surface-muted` | `#F0F3F8` | Secondary panels and hover backgrounds |
| `text-primary` | `#172033` | Main text |
| `text-secondary` | `#5E6B80` | Supporting text |
| `border` | `#E2E8F0` | Dividers and card borders |
| `brand` | `#2457D6` | Primary actions, links, active navigation |
| `brand-hover` | `#1D46B2` | Hover/pressed state |
| `success` | `#16845B` | Completed / healthy |
| `warning` | `#B7791F` | Attention required |
| `danger` | `#C2414B` | Errors / critical status |
| `info` | `#2878B8` | Informational state |

Dark mode can be added after the light theme is polished. If supported, it must use a designed token set rather than inverted colours.

### 2.2 Typography

- Use a highly legible UI sans-serif such as Inter or Geist.
- Use a clear type scale: page title, section heading, card title, body, label, caption.
- Use tabular numerals for money, counts, attendance rates, and dates in data-heavy contexts.
- Avoid excessive uppercase labels and tiny low-contrast metadata.

### 2.3 Layout and spacing

- Desktop admin shell: collapsible left navigation, top utility bar, central content canvas, optional contextual right panel.
- Use an 8-point spacing rhythm.
- Cards should align to a consistent grid and avoid nested-card overload.
- Use a comfortable reading width for policy/document pages.
- Keep primary actions in predictable positions; avoid moving destructive actions into ambiguous icon-only controls.

### 2.4 Shape and elevation

- Use restrained radii (8–12 px for common surfaces; larger for major containers).
- Prefer subtle borders over heavy shadows.
- Use elevation only to establish hierarchy, such as menus, dialogs, and floating workflow panels.
- Motion should clarify state changes; avoid decorative motion in administrative workflows.

## 3. Application shell

### Desktop web layout

```text
+--------------------------------------------------------------------------------+
| University / Campus switcher | Global search | Help | Notifications | Profile |
+----------------------+---------------------------------------------------------+
| Primary navigation   | Breadcrumbs                                              |
|                      | Page title                         Primary action        |
| Overview             |---------------------------------------------------------|
| Students             | KPI / task summary row                                 |
| Admissions           |                                                         |
| Academics            | Main content: tables, charts, queues, forms             |
| Attendance           |                                                         |
| Examinations         |                                                         |
| Finance              |                                                         |
| Automation           |                                                         |
| Reports              |                                                         |
| Administration       |                                                         |
+----------------------+---------------------------------------------------------+
```

The active institution/campus must always be visible when a user can switch scope. If the deployment contains only one institution, do not waste space on a redundant switcher.

### Mobile layout

- Bottom navigation for the highest-frequency destinations (Home, Timetable, Tasks, Notifications, Profile) or a compact tab set depending on user role.
- Use full-screen forms and focused detail pages.
- Prioritize quick actions, status checks, approvals, and push notification deep links.
- Do not squeeze wide administrative tables into a phone; provide card/list views and filters.

### Desktop app

- Reuse the web shell in a Tauri window.
- Respect OS window controls, keyboard shortcuts, deep links, and optional native notifications.
- Keep the same permissions and session security as the browser version.

## 4. Information architecture and navigation

Recommended primary navigation groups:

1. **Overview** — role-specific dashboard and task inbox.
2. **People** — students, faculty, staff, guardians, admissions.
3. **Academics** — programmes, courses, terms, sections, timetable.
4. **Operations** — attendance, examinations, documents, finance.
5. **Campus** — library, hostel, transport, events (enabled by institution).
6. **Automation** — workflow studio, approvals, execution history, templates.
7. **Insights** — reports, analytics, scheduled reports.
8. **Administration** — users, roles, settings, integrations, audit logs.

Navigation is permission-filtered. A user should not see modules they cannot access, but direct URL access must still be denied by the backend.

## 5. Role-based dashboard specifications

### 5.1 Super Admin / University Admin

Priority order:
- Institution health and key operational indicators.
- Approvals awaiting action.
- Automation failures and workflows needing attention.
- Admission and enrollment trends.
- Attendance and examination readiness.
- Finance summaries with clear date range and accounting meaning.
- Recent administrative activity and audit shortcuts.

Do not present every metric at once. Provide drill-downs with permission checks.

### 5.2 HOD / Department Admin

- Department overview and active cohorts.
- Course and faculty coverage.
- Attendance exceptions and shortage watchlist.
- Internal assessment completion.
- Pending department approvals.
- Faculty workload and leave calendar.
- Department reports and scheduled report status.

### 5.3 Faculty

- Today's timetable and upcoming classes.
- Attendance to submit or correct.
- Assignment/assessment tasks.
- Marks-entry deadlines.
- Student advisee alerts, where assigned.
- Leave requests and approval status.
- Notices relevant to the faculty member.

### 5.4 Student

- Personal academic summary.
- Today's timetable and next deadlines.
- Attendance by course with institution-defined threshold indicators.
- Fee balance and receipts.
- Assignment and examination notices.
- Result and document request status.
- AI assistant entry point.

Never expose other students' personal information through class rankings or broad lists unless a documented institutional purpose and permission allow it.

### 5.5 Finance Officer

- Payments received and pending reconciliation.
- Invoice aging and overdue balances.
- Payment exceptions and failed callbacks.
- Refund/concession approval queue.
- Daily/monthly collection reports.
- Ledger/reconciliation audit trail.

### 5.6 Examination Office

- Upcoming examinations and readiness.
- Eligibility exceptions.
- Marks-entry progress.
- Moderation/verification queue.
- Results awaiting approval and publication.
- Re-evaluation requests and report generation.

## 6. Key screens

### 6.1 Workflow Studio

The visual workflow builder is a flagship screen and must support both a useful canvas and a comprehensible configuration panel.

```text
+-------------------------------------------------------------------------------+
| Workflow name | Draft v3 | Validate | Test run | Activate | More              |
+----------------------+--------------------------------------+-----------------+
| Node palette         | Workflow canvas                      | Node settings   |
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

Required UX:
- Typed node palette with search and clear categories.
- Schema-aware forms; do not ask users to edit raw JSON in the normal path.
- Visible edges, branches, and failure paths.
- Draft, validated, active, paused, and archived states.
- Validate graph before activation.
- Test/simulation mode with masked sample data.
- Display required permissions, approval checkpoints, and outbound message effects.
- Show version history and compare changes.
- Explain why a node failed and offer safe retry/replay controls.
- Warn before activating a workflow that can message many recipients or change records.

### 6.2 Approval Inbox

- Tabs: Assigned to me, My requests, Delegated, Completed.
- Each item shows requester, subject, scope, deadline, age, and risk/impact label.
- Detail view contains the original request, relevant source records, policy context, and audit history.
- Approve/reject requires an optional or mandatory comment based on policy.
- Bulk approval is disabled for high-impact operations unless the institution explicitly enables it with safeguards.

### 6.3 Student profile

Use tabs or sections: Overview, Personal, Academic, Attendance, Fees, Examinations, Documents, Requests, Activity. Clearly label who can see/edit each sensitive section. Show status history and record source.

### 6.4 Student/faculty list pages

- Search, filters, saved views, sort, column selection, pagination, export permission checks.
- Bulk actions require a confirmation summary and audit record.
- Preserve applied filters when opening and returning from a record.
- Provide empty, loading, no-result, and error states.

### 6.5 Reports

- Report title, owner, definition/version, date range, timezone, data scope, and last refreshed time.
- Scheduled report settings show recipients and delivery channel before saving.
- Sensitive exports require explicit confirmation and are watermarked or access-logged where appropriate.

### 6.6 AI Assistant

- Distinguish sourced answers, generated summaries, and suggested actions.
- Show source links for institutional policy answers.
- For record-specific answers, link to the source record the user is allowed to access.
- For actions, present a review card showing exact proposed action, target record, consequences, and required confirmation/approval.
- Include feedback and report-an-issue controls.
- Never present a fabricated answer as an official university policy.

### 6.7 OCR review queue

- Show original document preview beside extracted fields.
- Display confidence and mismatch flags without treating confidence as authenticity.
- Highlight fields that need manual confirmation.
- Keep reviewer correction history.
- Provide approve-extracted-fields, edit, reject, and request-resubmission actions according to permission.

## 7. Design system components

Build and document reusable components:

- App shell, navigation item, breadcrumb, page header
- KPI/stat card with definition and time period
- Data table, mobile record list, filter bar, saved-view menu
- Status badge with text + icon
- Timeline and activity feed
- Empty state, error state, skeleton, loading indicator
- Form field, date/time selector, file uploader, document preview
- Command/search palette
- Notification inbox and toast
- Approval card and approval detail panel
- Workflow node, connector, minimap, validation panel
- Chart container with accessible data summary
- Confirmation dialog and destructive-action dialog
- Audit event row and execution trace

Components should have consistent variants, disabled states, focus states, and accessible names. Avoid icon-only buttons without tooltips/labels.

## 8. Interaction and feedback rules

- Every save action provides a visible success or failure result.
- Long-running tasks show progress or a queued status and link to the task detail.
- Do not imply a payment, admission, result, or approval is final until the backend confirms the state transition.
- For irreversible or high-impact actions, show a specific confirmation summary.
- Preserve form input after recoverable errors.
- Use optimistic UI only for low-risk actions and reconcile with server response.
- Distinguish `Draft`, `Submitted`, `Under review`, `Approved`, `Rejected`, `Published`, `Failed`, and `Cancelled` precisely.

## 9. Accessibility and responsive requirements

- Target WCAG 2.2 AA as the design and testing baseline.
- All functionality keyboard-operable; visible focus indicators.
- Semantic headings, labels, table headers, and landmarks.
- Do not use colour alone for status.
- Provide accessible chart summaries and tabular alternatives.
- Respect reduced-motion preferences.
- Ensure mobile touch targets are comfortably sized.
- Test zoom/reflow and long translated text.

## 10. Content and language

- Use plain, direct language appropriate for university staff and students.
- Prefer action labels such as “Submit attendance” or “Request certificate” over vague labels such as “Proceed”.
- Explain academic abbreviations on first use or provide contextual help.
- Use each institution's configured date, number, currency, and language formats.
- Make policy wording institution-configurable and versioned.

## 11. Design quality gates

Before a screen is considered ready:
- Review at desktop, tablet, and mobile widths.
- Check loading, empty, error, success, disabled, and permission-denied states.
- Check keyboard navigation and screen-reader semantics.
- Verify text contrast and zoom behaviour.
- Confirm that sensitive information is not exposed in cards, push previews, or screenshots by default.
- Check that actions match the backend workflow and permission model.
