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

- **Backend (`apps/api`, NestJS modular monolith):** REST `/api/v1`, Swagger `/api/docs`, Prometheus `/api/v1/metrics` (+ `/metrics/json`), `X-Request-Id` propagation to FastAPI, RS256 OIDC JWT verifier + separate HMAC-signed dev portal sessions (`admin` / `faculty` / `student`) + password hashing helper + global `AuthGuard` + RBAC/scope policy, security headers + fixed-window rate limiter, `tenantId` + PostgreSQL RLS (`001_rls_and_pgvector.sql` through `004_finance_lifecycle.sql`), bounded cursor pagination, transactional `OutboxEvent` + append-only `AuditEvent`.
- **Core ERP modules:** `students` (+ dry-run CSV bulk import up to 5,000 rows + self-only student guard), `admissions` (intake, missing-doc checklist, strict state machine, `admission.submitted` event), `staff` (+ weekly timetable + HOD-routed leave requests), `academics` (departments, programmes, offerings), `attendance` (batch submit + rollups + 365-day heatmap query), `examinations` (grading bands + approval-gated result publish), `finance` (integer-paise `BigInt` bulk invoicing + balanced double-entry ledger + idempotent payment verify + concessions + approval-gated refunds + reconciliation batches), `notifications` (in-app notices & unread counts), `reports` (authenticated, formula-injection-sanitized CSV exports logged to `AuditEvent`).
- **Automation & queues:** `@ckmos/workflow-schema` (strict DAG validator + **all 6 starter templates**), safe DAG simulator, **BullMQ + Redis workers** (`ckmos-workflow-router` & `ckmos-webhook-dispatch` with deterministic job IDs & exponential backoff), `OutboxRouterService`, `ApprovalRequest` inbox, AES-256-GCM **HMAC-SHA256 signed outgoing webhooks** + SSRF guard (for optional standalone n8n).
- **AI, RAG & OCR (`apps/ai-service`, FastAPI):** private internal gateway (`X-CKMOS-Internal-Key`), `pgvector` knowledge ingestion (`KnowledgeSource` / `KnowledgeChunk`, `vector(64)` local offline embeddings) with **pre-LLM role filtering**, human-in-the-loop OCR review (`auto_rejected: false`), S3 SigV4 presigned document URLs.
- **Web (`apps/web`, Next.js 15 standalone, Editorial Tech Wrapped UI):** 23 routes including dedicated `/login`, `/login/admin`, `/login/faculty`, `/login/student`, `/auth/callback` (OIDC PKCE `S256`), `/`, `/faculty`, `/portal`, `/students`, `/students/[id]`, `/admissions`, `/attendance`, `/examinations`, `/finance` (incl. concessions/refunds/reconciliation panel), `/reports`, `/workflows`, `/approvals`, `/notifications`, `/assistant` (incl. admin `pgvector` KB panel), `/documents`, `/webhooks`, `/audit` — self-hosted `@fontsource` fonts + strict role-locked nav & route guards.
- **Desktop & Mobile Shells:** `apps/desktop` (Tauri v2 online-first, [ADR-006](docs/adr/006-desktop-online-first.md)), `apps/mobile` (Expo/React Native starter).
- **Docs, CI & Verified Containers:** `docs/adr/001..008`, [docs/deployment.md](docs/deployment.md), `.github/workflows/ci.yml`, `infra/docker/compose.prod.yml` (validated), `.env.prod.example`, production Dockerfiles built cleanly (`api` `622MB`, `web` standalone `354MB`, `ai-service` `234MB`).
- **Automated tests & checks:** **65 unit tests passing** (`55` API + `3` design-tokens + `4` workflow-schema + `3` Python AI policy), live RLS verification (`pnpm test:rls` PASS), live burst load benchmark (`pnpm test:load` — all 4 scenarios within p95 budgets).

### Still planned / production hardening

- Complete live Keycloak realm user provisioning & E2E PKCE browser test (switching `AUTH_MODE=oidc`)
- Real MinIO/S3 file upload UI + malware scanning + OCR extraction engine
- React Flow drag-and-drop workflow canvas & cron scheduler
- External payment gateway / email / SMS adapters & async PDF receipts/grade cards
- Non-superuser app DB role with `FORCE ROW LEVEL SECURITY`
- Swap local 64-dim RAG embedding adapter for managed embedding provider if desired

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
# apps/api/prisma/sql/001_rls_and_pgvector.sql
# apps/api/prisma/sql/002_knowledge_rag.sql
# apps/api/prisma/sql/003_admissions.sql
# apps/api/prisma/sql/004_finance_lifecycle.sql
pnpm db:seed

# 5. Start Web (:3000) and API (:4000/api/v1, Swagger /api/docs)
pnpm dev

# 6. Optional: start FastAPI AI/OCR service (:8000/docs)
cd apps/ai-service && python -m uvicorn app.main:app --reload --port 8000
```

Do not commit real credentials or real student/employee records. Use synthetic development data only.

## Environment configuration (example)

Use environment variables or a secret manager; never hard-code credentials.

```dotenv
NODE_ENV=development
APP_BASE_URL=http://localhost:3000
API_BASE_URL=http://localhost:4000
DATABASE_URL=postgresql://ckmos:ckmos@localhost:5432/ckmos
REDIS_URL=redis://localhost:6379
S3_ENDPOINT=http://localhost:9000
S3_BUCKET=ckmos-local
S3_ACCESS_KEY_ID=local-access-key
S3_SECRET_ACCESS_KEY=local-secret-key
OIDC_ISSUER_URL=http://localhost:8080/realms/ckmos
OIDC_CLIENT_ID=ckmos-web
AI_SERVICE_URL=http://localhost:8000
```

This is an example only. Production secrets, real provider keys, tenant identifiers, and signing keys must be provisioned securely per environment.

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
