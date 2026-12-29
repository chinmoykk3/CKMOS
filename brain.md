# Project Brain — CKMOS University ERP

> Living product and engineering context for developers and AI coding agents. Read this file before changing architecture, workflows, data models, permissions, or product behaviour.

## 1. Product identity

- **Product name:** CKMOS.
- **Product:** An advanced, automation-first university ERP and digital campus platform.
- **Deployment promise:** One shared core codebase (never forked per college) supporting (a) **completely isolated dedicated deployments** per university, and (b) **multi-university group deployments** when multiple universities run under a single owner/trust. Separate customers are never interconnected.
- **Clients:** Web application, mobile application, and desktop application.
- **Design direction:** Editorial Tech Wrapped — calm, numbers-first ivory micro-dot canvas, `Space Grotesk` + `IBM Plex Mono`, bento dashboards with tighter workspaces for dense tools (see `design.md`).
- **Primary differentiator:** A governed visual workflow studio that lets authorized university staff automate operational processes without writing code.

## 2. Product north star

Make university operations coordinated, auditable, and easier to complete. Enter verified information once, then reuse it in the modules where the user has permission to see it. The platform should surface the next useful action, automate routine work, and preserve human authority over consequential decisions.

The product is not just a collection of CRUD screens. It is a connected operating system for a university:

1. A trusted institutional record for students, staff, programmes, courses, terms, payments, and documents.
2. Role-specific workspaces for students, faculty, HODs, administrative teams, finance, examinations, and leadership.
3. A reliable workflow engine for triggers, conditions, approval checkpoints, actions, retries, and audit trails.
4. An AI assistance layer that answers from approved university knowledge and permission-filtered records.
5. Analytics and scheduled reports built on governed, traceable data.

## 3. Confirmed product decisions

| Area | Decision |
|---|---|
| Deployment | Isolated dedicated deployment per university + multi-university group under a single owner (shared codebase, zero cross-customer interconnection) |
| Clients | Web + mobile + desktop |
| Visual direction | Editorial Tech Wrapped (see `design.md`) |
| Must-have automation | Visual workflow builder |
| Must-have automation | AI university assistant |
| Must-have automation | Automated approvals |
| Must-have automation | Scheduled reports |
| Must-have automation | Smart notifications |
| Must-have automation | OCR document verification support |

These are the agreed baseline. Additional modules such as hostel, transport, library, placements, HR/payroll, accreditation, and alumni can be added as product modules, but must not delay the core platform and governance foundations.

## 4. Recommended implementation baseline

Use a **modular monolith first**, with explicit module boundaries and event-driven background work. Do not begin with microservices. Extract services only when measured scale, deployment independence, or team ownership justifies it.

| Layer | Baseline |
|---|---|
| Web | Next.js + TypeScript |
| Mobile | React Native + Expo + TypeScript |
| Desktop | Tauri shell around the approved web experience; use a secure hosted-app model initially |
| Backend | NestJS + TypeScript modular monolith |
| API | REST, versioned under `/api/v1`; OpenAPI contract |
| Main database | PostgreSQL + Prisma ORM |
| Cache / queue | Redis + BullMQ |
| Workflow canvas | React Flow-based editor |
| Workflow execution | First-party persisted workflow engine on BullMQ (core ERP approvals/rules); optional standalone self-hosted n8n per customer infra via signed webhooks for external integrations only (never embedded/white-labeled) |
| AI / OCR services | Python + FastAPI behind an internal service boundary |
| Retrieval | PostgreSQL full-text search + pgvector, with tenant and permission filters |
| File storage | S3-compatible object storage; MinIO for local development |
| Real-time updates | Server-Sent Events initially; WebSockets only where bidirectional interaction is needed |
| Authentication | OIDC-compatible identity provider; use Keycloak for self-hosted/enterprise deployments or a managed OIDC provider for SaaS |
| Observability | OpenTelemetry, structured logs, metrics, traces, error reporting |
| Deployment | Docker for local and server environments; managed PostgreSQL/Redis/object storage for production where possible |

### Important client decision

The desktop application is initially a secure Tauri wrapper over the web product, not a separate offline ERP. Do not store sensitive institutional records in an unencrypted local database. Offline workflows, if later required, must be designed as an explicit sync feature with conflict resolution and local encryption.

## 5. Architecture rules

1. Keep business rules in backend domain services, never only in the UI.
2. Every tenant-owned record must carry a tenant boundary. Enforce tenant context in every request, job, report, file access, and AI retrieval.
3. Enforce authorization on the server for every read and write. A hidden button is not authorization.
4. Use RBAC plus contextual scope checks (campus, department, programme, cohort, assigned class, record ownership).
5. All automation execution must be persisted, observable, retryable, idempotent, and auditable.
6. Workflow definitions must be versioned. An execution uses the exact version that started it.
7. Do not allow arbitrary JavaScript, Python, SQL, or shell execution in user-authored workflows.
8. Financial transactions, published results, admission decisions, disciplinary actions, and other high-impact outcomes require explicit institutional rules and appropriate human authorization.
9. AI may summarize, recommend, classify, extract, or prepare drafts. AI must not independently make final high-impact decisions.
10. AI tool calls must use the same server-side permission and validation services as ordinary application actions.
11. OCR output is extracted evidence, not proof of authenticity. Low confidence or inconsistency routes to human review.
12. Store timestamps in UTC; render using the institution/user timezone. Store dates that represent academic dates as dates, not accidental UTC timestamps.
13. Use immutable or append-only records for audit events and financial ledger entries. Corrections should create reversing/correcting entries, not erase history.
14. Use an outbox pattern when a database transaction must reliably publish an event to a queue.
15. Every external provider must be accessed through an adapter. Never couple domain logic to one SMS, email, payment, OCR, or LLM vendor.
16. Validate inputs at the API boundary and again in domain services where invariants matter.
17. Use migrations for schema changes. Never edit production data manually as a normal workflow.
18. Add tests for authorization, tenancy isolation, workflow retries, duplicate events, and important business calculations.

## 6. Product module map

### Platform foundation
- Tenant and institution configuration
- Campus, department, school, programme, course, academic year, semester/term, section, and classroom master data
- Identity, users, memberships, role and permission administration
- Audit log, document service, notification preferences, integration registry

### Core ERP
- Student information and lifecycle
- Admissions and enrollment
- Faculty and staff directory
- Academic structure and course offerings
- Timetable and room scheduling
- Attendance
- Examinations, marks, grades, results, and transcripts
- Fees, invoices, payments, concessions, refunds, and finance reports
- Notices and university communication

### Automation and intelligence
- Visual workflow studio
- Approval inbox and delegated approvers
- Workflow execution history and failure queue
- Smart notification rules and templates
- Scheduled and on-demand reports
- AI university assistant with retrieval and safe tools
- OCR intake, extraction, validation, and reviewer queue

### Expansion modules
- LMS, assignments, and assessments
- Library and digital resources
- Hostel and mess
- Transport and fleet
- HR, leave, and payroll
- Placement and career services
- Events, clubs, and campus bookings
- Grievance and helpdesk
- Alumni
- Accreditation and evidence management

## 7. Roles and scope model

Initial role templates:

- Platform Operator (SaaS operations only; cannot casually inspect tenant academic data)
- University Super Admin
- Registrar / University Administration
- HOD / Department Administrator
- Faculty / Advisor
- Examination Controller / Exam Office
- Finance Officer / Accountant
- Admission Officer
- HR Officer
- Librarian
- Hostel Warden
- Transport Manager
- Student
- Parent / Guardian (limited, explicitly linked access)
- Auditor / Read-only Reviewer

Role templates are starting points, not hard-coded assumptions. Institutions must be able to configure roles and permissions. Scope constraints should be represented explicitly, for example `campus_id`, `department_id`, `programme_id`, `cohort_id`, `course_offering_id`, or `student_id`.

## 8. Core automation contract

A workflow consists of:

- **Trigger:** domain event, schedule, manual run, or approved webhook.
- **Conditions:** typed comparisons against a validated event/context schema.
- **Actions:** a registered, allow-listed action such as create task, send notification, request approval, generate report, or update an allowed status.
- **Approval checkpoint:** named approver or role/scope resolution, decision, comment, deadline, delegation, and escalation policy.
- **Execution:** immutable workflow version reference, current state, step state, timestamps, attempts, result summary, and correlation ID.
- **Audit:** actor/system identity, input/output references, decisions, and side effects.

Minimum execution states: `queued`, `running`, `waiting_for_approval`, `waiting_for_schedule`, `succeeded`, `failed`, `cancelled`, `needs_attention`.

Guarantees to design for:
- At-least-once job delivery with idempotent actions.
- No assumption of exactly-once message delivery.
- Exponential backoff for retryable failures.
- Dead-letter/failed execution queue with a human re-run path.
- Per-workflow concurrency and rate limits.
- Preview/test mode using sample or masked data.
- Version pinning and a clear activation/deactivation process.

## 9. AI and OCR safety contract

### AI assistant
- Retrieve only content and records the current user is allowed to access.
- Filter retrieval by tenant, role, scope, and record permissions before sending context to an LLM.
- Prefer citations/links to source records for factual answers.
- Clearly label estimates and generated summaries.
- Start with read-only tools. Add write actions only behind explicit confirmation and, where needed, an approval workflow.
- Never expose hidden system prompts, secrets, other tenants' data, or unrestricted SQL access.
- Log tool name, actor, scope, confirmation, outcome, and correlation ID without unnecessarily duplicating sensitive prompt content.

### OCR document processing
- Virus-scan uploads and validate file type/size before processing.
- Keep original files immutable; store extracted fields separately with confidence and page/region references where available.
- Compare extracted values with existing records; flag mismatches and duplicates.
- Human reviewer confirms or rejects extracted data.
- Never automatically reject an admission, deny a benefit, or take another consequential action solely from OCR or AI confidence.

## 10. Definition of done

A feature is not complete until it includes:

- Tenant-aware data access and server-side authorization
- Validation, error states, and useful empty states
- Audit events for sensitive actions
- Unit tests for business rules
- Integration tests for important workflows
- Accessibility and responsive checks
- Loading, retry, and failure behaviour
- Observability and useful operator diagnostics
- Updated documentation and API contract

## 11. Repository conventions

Recommended monorepo layout:

```text
ckmos/
  apps/
    web/                 # Next.js web application
    mobile/              # Expo application
    desktop/             # Tauri desktop shell
    api/                 # NestJS modular monolith
    ai-service/          # FastAPI assistant and OCR service
  packages/
    ui/                  # shared web UI primitives
    design-tokens/       # tokens and themes
    api-client/          # generated/typed API client
    shared-types/        # cross-app contracts; no server secrets
    workflow-schema/     # workflow graph schemas and validators
    config/              # shared lint/tsconfig configuration
  infra/
    docker/
    terraform/           # optional infrastructure as code
    observability/
  docs/
    brain.md
    architecture.md
    design.md
    plan.md
  README.md
```

Use conventional commits or an equivalent consistent commit convention. Prefer small pull requests. Never commit secrets, real student data, production exports, or unmasked screenshots.

## 12. Naming and API conventions

- Use clear domain names: `student`, `courseOffering`, `attendanceSession`, `feeInvoice`, `workflowExecution`.
- Use UUIDs or other non-guessable opaque identifiers for public-facing resource IDs.
- Use plural REST resources and explicit action endpoints only when the operation is a business command, e.g. `POST /api/v1/results/{id}/publish`.
- Include request IDs/correlation IDs in logs and asynchronous jobs.
- Return a consistent error envelope with machine-readable `code`, safe `message`, optional `fieldErrors`, and `requestId`.
- Paginate large collections; do not return unrestricted tenant-wide lists.

## 13. Decisions that still require institutional discovery

Do not guess these during implementation. Keep them configurable and confirm with the first pilot institution:

- Academic regulations, grading scale, CGPA formula, attendance minimums, backlog rules, and result approval chain
- Fee heads, late fees, concessions, refunds, and finance approval limits
- Admission criteria, merit rules, document requirements, and reservation policies where applicable
- Department/campus hierarchy and parent/guardian access rules
- Notification providers, approved message templates, sender IDs, and consent requirements
- Data retention, archival, and deletion policies
- Identity/email provisioning integrations
- Payment gateway and accounting integrations
- Required accreditation/report formats
- Whether desktop requires offline access or merely an installed app shell

## 14. Working principle for AI coding agents

Before implementing a feature:
1. Identify the owning domain module and source-of-truth table.
2. Read the relevant architecture and design sections.
3. Identify tenant boundary, role/scope permissions, and audit implications.
4. Define event and workflow side effects before coding.
5. Add tests for allowed and denied access, including cross-tenant attempts.
6. Document any deliberate deviation from this brain file in an architecture decision record.

When uncertain, choose the safer, more explicit, more auditable behaviour. Do not silently weaken permissions or bypass approvals to make a demo pass.
