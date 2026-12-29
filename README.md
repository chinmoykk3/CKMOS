# CKMOS — Automation-University ERP

CKMOS is a configurable university operations platform delivered as **isolated, dedicated deployments per university** (never interconnected across unrelated customers), with support for **multi-university group deployments under a single owner/trust** on one shared codebase. It connects academic administration, student services, finance, examinations, communications, workflow automation, and AI assistance in one governed system.

> This repository blueprint describes the planned product and architecture. It is not a claim that the application has already been implemented.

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

**Current status: planning / blueprint.** No application code, migrations, credentials, cloud resources, or integrations are included in this documentation bundle.

## Getting started (once the repository is scaffolded)

The commands below are the intended developer experience. They become usable after the matching app packages and scripts are created.

### Prerequisites

- Node.js LTS and a package manager (pnpm recommended)
- Python 3.11+ for the AI service
- Docker and Docker Compose
- PostgreSQL and Redis (local containers are acceptable)
- An S3-compatible local or hosted object store
- OIDC development identity provider

### Planned local startup

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Start infrastructure dependencies
 docker compose -f infra/docker/compose.dev.yml up -d

# 3. Copy example environment files and configure local values
cp .env.example .env

# 4. Apply database migrations
pnpm db:migrate

# 5. Seed development-only demo data
pnpm db:seed

# 6. Start web, API, and supporting services
pnpm dev
```

Do not commit real credentials or real student/employee records. Use synthetic development data only.

## Environment configuration (planned)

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
