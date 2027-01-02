# CKMOS — Automation-University ERP

CKMOS is a configurable university operations platform delivered as **isolated, dedicated deployments per university** (never interconnected across unrelated customers), with support for **multi-university group deployments under a single owner/trust** on one shared codebase. It connects academic administration, student services, finance, examinations, communications, workflow automation, and AI assistance in one governed system.

> This repository started as a blueprint and now includes the working Phase 1–4 foundation across Web, NestJS API, PostgreSQL + `pgvector` + RLS, FastAPI AI/OCR service, workflow DAG engine, desktop Tauri shell, ADRs, CI, and production Dockerfiles.

## Product vision

CKMOS should reduce repetitive administrative work while making university operations more transparent and auditable. Students, faculty, HODs, administrators, and leadership each receive a role-specific workspace backed by shared, permission-controlled institutional data.

### Product commitments

- One shared core codebase (configured per customer, never forked per college) deployed as isolated instances per university or per single-owner university group.
- Web, mobile, and desktop access.
- A premium enterprise interface with role-specific dashboards.
- A visual workflow studio for no-code operational automations.
- Governed approvals, scheduled reports, smart notifications, and workflow execution history.
- An AI university assistant grounded in approved institutional information and permission-filtered records.
- OCR-assisted document intake and verification, with human review for consequential decisions.

## Core capabilities

| Area | Capabilities |
| --- | --- |
| Platform | Tenants, campuses, departments, identity, RBAC, audit, configuration |
| Student lifecycle | Applications, admissions, profiles, enrollment, documents, academic history |
| Academics | Programmes, courses, terms, sections, timetable, attendance |
| Examinations | Exam schedules, eligibility checks, marks, grades, result approval and publication |
| Finance | Fee structures, invoices, payments, concessions, refunds, reconciliation |
| Communication | Notices, email/SMS/push adapters, preferences, templates |
| Automation | Visual builder, triggers, conditions, actions, approval checkpoints, retries |
| Reporting | Dashboards, report builder, scheduled report delivery |
| AI | University assistant, knowledge retrieval, safe tool calls, OCR extraction and review |
| Expansion | LMS, library, hostel, transport, HR/payroll, placement, events, grievance, accreditation |

## Confirmed product configuration

- **Deployment:** dedicated isolated deployment per university + multi-university group under a single owner (never interconnected across separate customers)
- **Clients:** web + mobile + desktop
- **Design:** Editorial Tech Wrapped (`Space Grotesk` + `IBM Plex Mono`, ivory micro-dot canvas, bento dashboards)
- **Priority automations:** visual workflow builder, AI university assistant, automated approvals, scheduled reports, smart notifications, OCR document verification

## Recommended technology stack

| Layer | Technology |
| --- | --- |
| Web | Next.js, React, TypeScript |
| Mobile | React Native, Expo, TypeScript |
| Desktop | Tauri shell around the web experience (initially online-first) |
| Backend | NestJS modular monolith, TypeScript |
| API | REST `/api/v1` + OpenAPI |
| Data | PostgreSQL, Prisma |
| Jobs | Redis + BullMQ |
| Automation UI | React Flow |
| AI/OCR | Python, FastAPI, provider adapters |
| Retrieval | PostgreSQL full-text search + pgvector |
| Files | S3-compatible object storage; MinIO for local development |
| Identity | OIDC provider; Keycloak for self-hosting or managed OIDC for SaaS |
| Observability | OpenTelemetry, structured logs, metrics, traces |

The workflow engine is a first-party product capability backed by persisted workflow state, React Flow, and BullMQ (MIT/Apache-friendly, zero embedding license constraints). An individual university may optionally run a **standalone, self-hosted n8n instance on its own infrastructure** for external integrations (Slack, Sheets, WhatsApp, legacy bridges) connected via signed webhooks and scoped API keys — n8n must not be embedded/white-labeled inside CKMOS or become the source of truth for university approvals or core ERP transactions.

## Documentation

| File | Purpose |
| --- | --- |
| [`brain.md`](brain.md) | Product context, fixed decisions, coding-agent rules, domain boundaries |
| [`architecture.md`](architecture.md) | System architecture, tenancy, services, data model, API, security, automation and AI design |
| [`design.md`](design.md) | UX principles, visual system, navigation, role dashboards, components and accessibility |
| [`plan.md`](plan.md) | Scope, milestones, implementation sequence, acceptance criteria, risks and launch plan |

## Proposed repository structure

```text
ckmos/
  apps/
    web/                 # Next.js
    mobile/              # Expo / React Native
    desktop/             # Tauri
    api/                 # NestJS modular monolith
    ai-service/          # FastAPI: RAG, OCR and AI orchestration
  packages/
    ui/
    design-tokens/
    api-client/
    shared-types/
    workflow-schema/
    config/
  infra/
    docker/
    observability/
  docs/
```

## Development status

**Current status: live Phase 1–4 foundation verified end-to-end against Docker Compose (`postgres` + `pgvector`, `redis`, `minio`, `keycloak`) with 1,000 seeded students & 24 faculty.**

### Implemented & verified

- **Backend (`apps/api`, NestJS modular monolith):** REST `/api/v1`, Swagger `/api/docs`, Prometheus `/api/v1/metrics` (+ `/metrics/json`), `X-Request-Id` propagation to FastAPI, `{ rawBody: true }` for HMAC webhook verification, RS256 OIDC JWT verifier + separate HMAC-signed dev portal sessions (`admin` / `faculty` / `student`) + scrypt password hashing + global `AuthGuard` + RBAC/department/assigned-subject scoping, security headers + fixed-window rate limiter, `tenantId` + PostgreSQL **`FORCE ROW LEVEL SECURITY`** (`001_rls_and_pgvector.sql` through `014_lms_assignments.sql` via `pnpm db:sql`, **`59` forced RLS tables**), bounded cursor pagination, transactional `OutboxEvent` + immutable `AuditEvent` & `LedgerEntry`.
- **Core & Expansion ERP modules:**
  - `institution` & `id-cards` (**Departments, Degrees/Programmes w/ inline edit, Courses/Subjects w/ auto-offerings, & HOD creation/assignment**, atomic `IdSequence` **automatic ID allotment** for every new Student/Faculty/HOD, printable Digital ID Cards with deterministic SVG verification matrix, and public `@Public() GET /api/v1/id-cards/verify/:cardNumber`)
  - `students` (+ optional auto-ID enrollment form + dry-run CSV bulk import up to 5,000 rows + **admin-only bulk semester promotion w/ dry-run & auto-graduation** + **admin-only edit/status** + **strict `SUPER_ADMIN`-only delete** with `IdCard` revocation and immutable finance/academic guards)
  - `admissions` (intake, missing-doc checklist, strict state machine, `admission.submitted` event)
  - `staff` (+ optional auto-ID + `FacultyAssignment` subject scoping + **conflict-checked manual & automatic weekly timetable generator** `POST /api/v1/staff/timetable/generate` + **student programme-scoped timetable** + HOD-routed leave requests + **admin-only edit/deactivate** + **strict `SUPER_ADMIN`-only delete** with `IdCard` revocation and payroll guard)
  - `events` (**Campus Events & Academic Calendar** — holidays, exams, seminars, fests, deadlines, capacity-checked RSVPs)
  - `assignments` (**LMS Assignments & Submissions** — subject-scoped coursework, late tagging, grading & feedback)
  - `academics`, `attendance` (batch submit + rollups + 365-day heatmap query), `examinations` (grading bands + approval-gated result publish + student published-only `my-results`)
  - `finance` (integer-paise `BigInt` bulk invoicing + balanced double-entry ledger + idempotent payment verify + concessions + approval-gated refunds + reconciliation batches + **Razorpay/Stripe raw-body HMAC-SHA256 webhook verifier & checkout order preview**)
  - `grievances` (role/department-scoped helpdesk tickets & resolution lifecycle)
  - `library` (catalog search, 14-day loan issue/return, `BigInt` paise overdue fines)
  - `campus` (**Hostel & Transport** — rooms, bed allocate/vacate, bus routes, pass issue/cancel)
  - `hr` (**HR & Payroll** — monthly draft/approve runs + self-scoped staff payslips in `BigInt` paise)
  - `placements` (employer drives, department eligibility, student applications & offer accept/decline)
  - `notifications` (`log | resend | webhook` adapters, CRLF subject strip, SMS/push PII redaction)
  - `reports` (authenticated, formula-injection-sanitized CSV exports logged to `AuditEvent`)
- **Automation & queues:** `@ckmos/workflow-schema` (strict DAG validator + **all 6 starter templates**), **React Flow drag-and-drop editor**, safe DAG simulator, **live execution step trace viewer with admin cancel & replay**, **cron scheduler**, **BullMQ + Redis workers** (`ckmos-workflow-router` & `ckmos-webhook-dispatch` with deterministic job IDs & exponential backoff), `OutboxRouterService`, department-scoped `ApprovalRequest` inbox, AES-256-GCM **HMAC-SHA256 signed outgoing webhooks** + SSRF guard (for optional standalone n8n).
- **AI, RAG & OCR (`apps/ai-service`, FastAPI):** private internal gateway (`X-CKMOS-Internal-Key`), `pgvector` knowledge ingestion (`KnowledgeSource` / `KnowledgeChunk`, `vector(64)` local offline embeddings) with **pre-LLM role filtering**, **magic-byte signature inspection & structured OCR field extraction** (`POST /internal/v1/ocr/inspect-file` + `POST /api/v1/documents/:id/verify-signature`), human-in-the-loop OCR review (`auto_rejected: false`), direct browser S3 SigV4 presigned document upload & download.
- **Web (`apps/web`, Next.js 15 standalone, Editorial Tech Wrapped UI):** **34 routes** including `/login`, `/login/admin`, `/login/faculty`, `/login/student`, `/auth/callback` (OIDC PKCE `S256`), `/`, `/departments`, `/id-cards`, `/id-cards/verify`, `/faculty`, `/timetable` (**printable Mon–Sat grid matrix + filters + CSV/PDF export**), `/portal`, `/students`, `/students/[id]`, `/admissions`, `/attendance`, `/examinations`, `/finance`, `/grievances`, `/library`, `/campus`, `/payroll`, `/placements`, `/calendar`, `/assignments`, `/reports`, `/workflows`, `/approvals`, `/notifications`, `/assistant`, `/documents`, `/webhooks`, `/ops`, `/audit` — plus global **theme-based toast popups & confirmation modals** (`FeedbackProvider`, zero native browser dialogs).
- **Mobile & Desktop:** `apps/mobile` (Expo SDK 58 / React Native student, faculty & HOD app wired to `/api/v1` with `expo-secure-store` fallback, LAN IP auto-detection `src/host.ts`, and upgraded `TimetableScreen` with day tabs, room chips, and search), `apps/desktop` (Tauri v2 online-first launcher & explicit CSP, [ADR-006](docs/adr/006-desktop-online-first.md)).
- **Docs, CI & Containers:** `docs/adr/001..008`, [docs/deployment.md](docs/deployment.md), `.github/workflows/ci.yml`, `infra/docker/compose.prod.yml`, `.env.prod.example`, `pnpm tenant:provision` university onboarding CLI, and cross-platform `pnpm db:sql` SQL runner.
- **Automated tests & checks:** **132 unit tests passing** (`106` API + `4` workflow-schema + `3` design-tokens + `5` web + `4` mobile + `3` desktop + `7` Python AI policy/OCR), `pnpm test:rls` (`59` `FORCE RLS` tables), `pnpm test:s3`, `pnpm test:oidc`, `pnpm test:rbac`, and `pnpm test:load`.

### Still planned / production hardening

- Live Keycloak realm user provisioning & E2E PKCE browser test (`AUTH_MODE=oidc`)
- Malware scanning & OCR extraction engine beyond presigned uploads / review queue
- Live provider API keys for Razorpay/Stripe checkout settlement & Resend email delivery
- Swap local 64-dim RAG embedding adapter for managed embedding provider if desired
- Run EAS/device release builds for `apps/mobile` and finish WiX MSI bundler download for `apps/desktop`
- Rebuild `ckmos-api:check` Docker image when Docker registry connection is fast

## Getting started (local development)

### Prerequisites

- Node.js LTS and `pnpm@10`
- Python 3.11+ (with `fastapi` and `uvicorn` for `apps/ai-service`)
- Docker Desktop (for PostgreSQL + `pgvector`, Redis, optional MinIO & Keycloak)

### Local startup

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Copy example env files
cp .env.example .env
cp .env.example apps/api/.env

# 3. Start PostgreSQL and Redis (or run pnpm infra:up for all 4 services)
docker compose -f infra/docker/compose.dev.yml up -d postgres redis

# 4. Push schema, apply RLS + pgvector, and seed 1,000 students + 24 faculty
pnpm db:generate
pnpm db:push
# Apply SQL supplements (RLS + pgvector + RAG + Admissions + Finance Lifecycle) to PostgreSQL
# apps/api/prisma/sql/001_rls_and_pgvector.sql .. 005_force_rls_app_role.sql (see sql/README.md)
pnpm db:seed

# 5. Start Web (:3000) and API (:4000/api/v1, Swagger /api/docs)
pnpm dev

# 6. Optional: start FastAPI AI/OCR service (:8000/docs)
cd apps/ai-service && python -m uvicorn app.main:app --reload --port 8000
```



## Engineering principles

1. Modular monolith before microservices.
2. Server-side authorization for every operation.
3. Tenant isolation at database and application layers.
4. Persisted, versioned, idempotent and auditable workflow execution.
5. Human approval for consequential institutional actions.
6. Permission-filtered AI retrieval and explicit confirmation for write actions.
7. OCR assists reviewers; it does not decide authenticity by itself.
8. Automated tests for tenant isolation, access control, finance, academic calculations, and workflow recovery.

## Initial release recommendation

Build the platform foundation, identity and permissions, student/staff records, academic master data, attendance, fees and examinations before enabling broad automation. Then ship the workflow studio and its first safe templates. Add AI assistant and OCR after authorization, audit, and document handling are stable.

See [`plan.md`](plan.md) for release sequencing and acceptance criteria.

## License

To be selected before public distribution. Do not assume this blueprint is open source or apply a license without the product owner's decision.
