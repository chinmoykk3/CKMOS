# CKMOS Product and Delivery Plan

## 1. Executive summary

CKMOS is an automation-first university ERP platform delivered as **isolated, dedicated deployments per university** (zero interconnection across unrelated customers), with support for **multi-university group deployments under a single owner/trust** from one shared codebase. It will provide web, mobile, and desktop access with an Editorial Tech Wrapped dashboard experience.

The product's key differentiator is a governed visual workflow studio supported by an AI university assistant, automated approvals, scheduled reports, smart notifications, and OCR-assisted document verification.

The delivery strategy is to build a secure and reliable ERP foundation first, prove critical institutional workflows, then add automation and AI on top of trusted data and permissions. The initial backend should be a modular monolith with background workers, not a premature microservice network.

This plan is explicitly sized to support **1,000+ active students per institution** on day one (design envelope: **1,000–5,000 active students** per institution, with a clear path to 10,000+ across single-owner multi-university groups) — including burst events such as result publication, fee deadlines, morning attendance windows, and bulk admissions — without introducing unnecessary microservice complexity.

## 2. Product goals

### Primary goals
1. Create one source of truth for institutional, student, staff, academic, finance, and examination data.
2. Reduce repetitive administrative tasks with configurable and auditable workflows.
3. Give each role a focused workspace and clear task queue.
4. Support isolated dedicated deployments per university and multi-university group deployments under a single owner from one shared codebase.
5. Provide safe AI assistance grounded in approved university information and user permissions.
6. Ensure important actions are traceable, reversible where appropriate, and governed by institutional authority.

### Success measures
Set numeric targets with the pilot university after baseline measurement. Track:
- Time to complete common tasks (admission review, certificate request, attendance submission, fee reconciliation).
- Percentage of target workflows successfully automated.
- Workflow execution success rate and median completion time.
- Approval turnaround time and overdue approval rate.
- Notification delivery and failure rates.
- OCR extraction correction rate and reviewer time saved.
- AI answer helpfulness, source coverage, and permission-leakage test results.
- Support ticket volume, user adoption, and task completion rate.
- System reliability and latency during peak events (result publication, fee deadlines, attendance windows, bulk notification fan-outs).

Do not advertise percentage efficiency gains or measured throughput before a pilot and load tests have verified them.

## 3. Target users

- University leadership and Super Admin
- Registrar and central administration
- HOD and department administrators
- Faculty and academic advisors
- Examination office
- Finance and accounts office
- Admission office
- HR and staff administration
- Students
- Parents/guardians with explicitly granted access
- Auditors and read-only reviewers
- SaaS platform operators (restricted to platform operations)

## 4. Scale envelope and 1,000+ student readiness

CKMOS should be engineered for an initial operating envelope of **1,000–5,000 active students per institution**, without requiring microservices or complex orchestration. Average daily traffic at this scale is modest; the real engineering risk is **bursty university peak events** and **hot operational tables** growing over multiple academic years.

### 4.1 Estimated data volume (planning baseline)

| Entity / Workload | ~1,000 students (per year) | ~5,000 students (per year) | Notes |
|---|---:|---:|---|
| Active faculty & staff | 80–150 | 250–400 | Plus 20–50 admin/office accounts |
| Linked guardians (optional) | Up to 1,000–2,000 | Up to 5,000–10,000 | Read-mostly portal access |
| Course offerings | 150–400 / term | 500–1,200 / term | Assumes ~6 courses/student/term |
| Attendance records | ~480,000 | ~2.4M | 6 courses × 40 sessions × 2 terms; 4-yr retention ≈ 2M–10M rows |
| Marks / assessment entries | ~48,000 | ~240,000 | 6 courses × 4 components × 2 terms |
| Finance records (invoices, payments, allocations, ledger) | ~15,000–40,000 | ~75,000–200,000 | Append-only ledger grows cumulatively |
| Documents / OCR uploads | 5,000–15,000 files (~5–45 GB) | 25,000–75,000 files (~25–225 GB) | Assumes 5–15 files/student at 1–3 MB avg; plus generated PDFs |
| Bulk notifications / workflow fan-out | 1,000–5,000+ / event | 5,000–20,000+ / event | Exam notices, fee reminders, result alerts |
| Audit events | ~100,000–500,000 | ~500,000–2.5M | Retention/archival policy required |

### 4.2 Critical peak workload scenarios

Design and load-test specifically for these burst events rather than only steady-state traffic:

1. **Result publication day:** 500–1,000+ students refreshing portals simultaneously within minutes. Requires short-lived caching, precomputed result views, and CDN/signed downloads for PDF grade cards.
2. **Fee payment deadline:** Hundreds of concurrent payment initiations, gateway webhook retries, receipt PDF generations, and ledger writes. Requires idempotent callbacks, connection pooling, and async receipt generation.
3. **Morning attendance window (e.g., 9:00–10:30 AM):** 30–100 faculty submitting class attendance simultaneously (60–120 students per batch). Requires transactional batch endpoints rather than per-student API calls.
4. **Course enrollment / capacity checks (when enabled):** Concurrent requests competing for limited section/elective seats. Requires atomic database constraints or row-level locking to prevent oversubscription.
5. **Onboarding & bulk operations:** Importing 1,000+ students/staff via CSV/XLSX, generating 1,000+ semester invoices, or dispatching 1,000+ notifications/workflow runs. Must run in chunked, resumable background jobs with progress tracking and partial-failure reports.

### 4.3 Target engineering budgets (to validate via load testing)

These are **engineering targets**, not measured claims:

- **Concurrent sessions:** 200–500 normal peak; **1,000+ concurrent readers** during result/notice bursts.
- **API latency (p95):** `< 300 ms` standard reads; `< 500 ms` single-record writes and peak reads; `< 1.5 s` batch class attendance submission (up to 120 students).
- **Throughput:** ≥ 1,000 queued notifications/minute (subject to external provider rate caps), isolated so bulk jobs do not degrade interactive requests.
- **Availability (during academic peaks):** target 99.5%–99.9% (confirm SLA with pilot institution).
- **Recovery objectives (starting target):** RPO ≤ 15 minutes (automated backups + WAL/PITR), RTO ≤ 2 hours.

### 4.4 Required scale practices (within the modular monolith)

- **Query & indexing discipline:** Composite indexes leading with `(tenant_id, ...)` on hot tables (`attendance_record`, `marks_entry`, `fee_invoice`, `notification_delivery`, `workflow_execution`, `audit_event`). Enforce cursor/keyset pagination; disallow unbounded list endpoints.
- **Precomputed summaries / rollups:** Maintain or cache aggregated attendance percentages, fee balances, and dashboard KPIs instead of scanning raw multi-year rows on every request.
- **Connection pooling:** Place PgBouncer (or managed equivalent) in front of PostgreSQL to safely multiplex stateless API replicas and BullMQ workers using Prisma.
- **Isolated BullMQ queues:** Separate queues by priority and failure domain (`critical-payments`, `interactive-approvals`, `workflows`, `bulk-notifications`, `reports-pdf`, `imports`, `ocr-ai`) with per-queue concurrency and external provider rate limiters.
- **Caching & thundering-herd protection:** Use Redis caching with explicit invalidation/TTLs for published results, timetables, notices, institution settings, and permission scopes.
- **Batching & chunking:** Never issue 1,000 sequential client requests or wrap 1,000+ writes in one giant transaction. Process bulk imports, invoicing, and notification fan-out in bounded chunks (e.g., 100–250 records per job) with idempotency keys.
- **AI & OCR cost/rate guardrails:** Enforce per-user and per-tenant rate limits/token budgets so exam-week traffic spikes cannot exhaust provider quotas or inflate bills; queue OCR uploads during admission peaks.
- **Realistic seed data:** Maintain a synthetic **1,000-student** development/staging dataset (plus a **5,000-student** load-test profile) from Phase 1 onward so slow queries and UX pagination issues are caught early.

## 5. Scope and prioritization

### P0 — Foundation (must exist before real institutional data)
- Tenant/institution configuration and deployment profiles
- OIDC authentication and session management
- RBAC plus scoped permissions
- Audit trail and administrative activity history
- Campus, departments, programmes, courses, academic years/terms
- Document storage foundation
- Notification service foundation
- API conventions, error handling, logging, backups, monitoring

### P1 — Core ERP release
- Student and staff profiles
- Admissions and enrollment lifecycle
- Academic structure and course offerings
- Timetable baseline
- Attendance recording and reports
- Fee structure, invoices, payment integration adapter, receipts, reconciliation workflow
- Examinations, marks entry, configurable grading rules, result approval and publication
- Notices and communication preferences

### P2 — Automation release
- Visual workflow editor
- Workflow validation and versioning
- Trigger, condition, schedule, action, and approval nodes
- Approval inbox, delegation, deadlines, escalation
- Smart notifications and templates
- Scheduled reports
- Execution history, retry, cancellation, and failure handling
- Starter workflow templates

### P3 — AI and document intelligence release
- Permission-filtered AI university assistant
- Policy/notice knowledge base and retrieval
- Read-only user-record assistant tools
- Drafting assistance for forms/requests
- OCR extraction pipeline
- Document comparison, confidence display, and reviewer queue
- AI evaluation and safety test suite

### P4 — Campus expansion
- LMS/assignments
- Library
- Hostel/mess
- Transport
- HR, leave, payroll
- Placement and career services
- Events, clubs, and bookings
- Grievance/helpdesk
- Alumni and accreditation/evidence management

### P5 — Enterprise maturity
- Advanced analytics and optional warehouse
- More identity/payment/accounting integrations
- Tenant-specific deployment options and migration tools
- Desktop distribution and update management
- Advanced mobile capabilities
- Data residency, retention, archival, and export controls
- Optional offline workflows only if a real institutional need is confirmed

## 6. Recommended MVP boundary

The first live pilot should not attempt to digitize every campus process. The recommended pilot boundary is:

- Identity, tenant, campus, department, programme, course, academic term
- Student and faculty records
- Admissions/enrollment (or import existing enrolled students if admissions are out of scope for the first pilot)
- Attendance
- Fees at least through invoice/status/receipt integration
- Examinations through marks entry, verification, approval, and controlled publication
- Notices and in-app/email notifications
- Audit and permission controls

Build workflow foundations in parallel, but activate only a small number of low-risk workflows initially (for example, attendance alerts, document follow-ups, and scheduled department reports). Introduce finance and result automation only after business rules are formally approved and tested.

## 7. Delivery roadmap

Planning estimate for a focused team; actual duration depends on team size, institutional discovery, integrations, migration complexity, and review cycles. The ranges are a planning aid, not a delivery promise.

| Phase | Indicative effort | Outcome |
|---|---:|---|
| 0. Discovery and validation | 2–3 weeks | Approved requirements, role matrix, process maps, data inventory |
| 1. Platform foundation | 3–5 weeks | Tenancy, identity, permissions, audit, institution master data, CI/CD |
| 2. Core ERP | 6–9 weeks | Student/staff, academics, attendance, fees baseline, examinations baseline |
| 3. Automation engine | 4–6 weeks | Workflow studio, engine, approvals, notifications, scheduled reports |
| 4. AI and OCR | 3–5 weeks | Assistant, retrieval, OCR review queue, safety evaluations |
| 5. Pilot and hardening | 3–5 weeks | Migration rehearsal, UAT, security testing, training, production readiness |
| 6. Expansion | Iterative | LMS, library, hostel, transport, HR, placement, accreditation |

These phases can overlap modestly once module contracts are stable. Do not compress security, data migration rehearsal, or user acceptance testing to meet a date.

## 8. Phase-by-phase work breakdown

### Phase 0 — Discovery and product definition

Deliverables:
- Interview representatives from administration, HODs, faculty, students, finance, examination, and IT.
- Current-state process maps and pain points.
- Role-permission-scope matrix.
- Institution hierarchy and academic calendar model.
- Academic rules catalogue: attendance, credits, grade scale, CGPA, backlog, result approval.
- Fee catalogue and finance workflow.
- Data inventory, import sources, duplicate rules, retention requirements.
- Integration inventory: identity, payment gateway, email/SMS, accounting, existing LMS.
- Pilot success metrics and acceptance owners.

Exit gate: institution signs off on key workflows, data ownership, and rule configuration. Unknown policy items remain configurable rather than guessed.

### Phase 1 — Platform foundation

Work:
- Monorepo and CI checks.
- Tenant resolution and deployment profiles.
- OIDC login, user provisioning, memberships.
- RBAC, scoped permissions, access-denied behaviour.
- Institution hierarchy and configurable settings.
- Audit events for sensitive changes.
- Document metadata/storage service.
- Notification preferences and in-app inbox foundation.
- PostgreSQL migrations, connection pooling (PgBouncer/managed equivalent), composite `(tenant_id, ...)` indexing standards, cursor pagination helpers, Redis cache baseline, and isolated BullMQ queue topology.
- Synthetic **1,000-student** seed generator (plus **5,000-student** load-test profile) to validate queries and UI tables at realistic scale.
- Backups/PITR, monitoring, error tracking.

Exit gate: security tests demonstrate that users cannot read or modify records outside their tenant or assigned scope, and CI blocks unbounded list queries.

### Phase 2 — Core ERP

Work:
- Student lifecycle, profiles, and chunked CSV/XLSX bulk import with dry-run validation, duplicate detection, and partial-failure reporting.
- Faculty/staff records and bulk import.
- Programme/course/term/section setup.
- Student enrollment and course offering assignment (with atomic capacity checks where seat limits apply).
- Timetable baseline and conflict validation.
- Attendance sessions and records with transactional **batch class submission** and aggregated attendance summary rollups.
- Fee heads, fee structures, **chunked bulk invoice generation**, payment callbacks (idempotent), async PDF receipts, and reconciliation.
- Exam schedules, eligibility, marks entry, grade rules, approval, controlled publication with **read-cached result views**, and async PDF grade cards.
- Notices and role-scoped announcements (cached for burst reads).

Exit gate: pilot users complete representative end-to-end student, attendance, fee, and examination journeys against the 1,000+ student synthetic dataset (or migrated data), and batch/bulk operations meet latency targets.

### Phase 3 — Automation platform

Work:
- Workflow JSON schema and node registry.
- Visual canvas and schema-aware configuration panels.
- Workflow validator and activation process.
- Event outbox and trigger router.
- Durable execution records and priority-isolated BullMQ workers with per-queue concurrency and provider rate limiters.
- Chunked fan-out for bulk workflows/notifications (1,000–5,000+ recipients) so broadcasts do not starve interactive approvals, payment callbacks, or API latency.
- Conditions, delays/schedules, approvals, notifications, report actions.
- Approval inbox, delegation and escalation.
- Retry, cancel, replay, and failure investigation.
- Template library and workflow simulation.

First workflows:
1. Attendance alert and advisor follow-up.
2. Admission/document missing-item follow-up.
3. Fee reminder after balance re-check.
4. Scheduled department attendance report.
5. Faculty leave approval and timetable notification.

Exit gate: duplicate event and retry tests prove that workflows do not create duplicate financial or academic side effects; approval authority is checked at decision time.

### Phase 4 — AI and OCR

Work:
- AI service boundary and model provider adapter.
- Approved knowledge source ingestion and versioning.
- Permission-filtered retrieval, caching of common public policy answers where safe, and source references.
- Per-user and per-tenant rate limits/token budgets for exam- and result-week traffic spikes.
- Read-only assistant tools for user-specific attendance, timetable, released results, and fee status.
- Drafting flows for requests with explicit user review.
- Document malware scanning and queued OCR extraction with admission-peak concurrency caps and backpressure.
- Confidence/mismatch review queue.
- AI/OCR quality, safety, and access-leakage evaluation.

Exit gate: test users cannot retrieve another tenant's information or another user's restricted records; OCR never directly makes consequential decisions.

### Phase 5 — Pilot, migration, and launch

Work:
- Data cleansing and import mapping.
- Dry-run migration with reconciliation reports.
- User acceptance testing by each role.
- Load testing against the **1,000+ student** (and 5,000-student headroom) dataset covering result publication day, fee deadline, morning attendance window, bulk student import, and bulk notification fan-out.
- Backup/PITR restore drill at realistic data size and security testing.
- Staff training, student guidance, and helpdesk process.
- Production monitoring and incident runbooks.
- Rollback and contingency procedure.

Exit gate: critical UAT scenarios pass, data owners sign off, backups restore successfully, high-severity security issues are closed, and support ownership is assigned.

## 9. User stories and acceptance criteria

### Student profile and bulk import
- As an authorized administrator, I can create or update a student record, or import 1,000+ students via CSV/XLSX.
- The system validates required fields and tenant-scoped registration number uniqueness.
- Bulk imports run asynchronously in chunks with a dry-run preview, duplicate flags, progress status, and downloadable error report without rolling back unrelated valid rows.
- Every sensitive change records actor, timestamp, and changed fields (without leaking secrets).
- A user outside the student's permitted scope cannot view the record.

### Attendance
- As assigned faculty, I can record attendance for a course offering and session in a single batch submission (up to 120 students).
- The system prevents duplicate session records and validates enrolled students.
- Attendance summaries update through a consistent calculation/rollup service without scanning multi-year raw records on every dashboard view.
- The institution-configured threshold is displayed with clear meaning and is not hard-coded globally.

### Fee payment and bulk invoicing
- As a finance officer, I can queue semester invoice generation for 1,000+ students in idempotent chunks without blocking interactive traffic.
- As a student, I can view my invoices and payment status.
- A verified payment callback is idempotent and linked to the correct invoice and tenant, even under deadline-day bursts.
- The PDF receipt is generated asynchronously only after server-side payment verification.
- Refunds and corrections create auditable financial entries.

### Examination results
- As authorized faculty, I can submit marks for an assigned assessment.
- The system validates permissible marks and records submission history.
- A result cannot be published until required approvals and eligibility checks pass.
- Published results have a version/time, controlled correction process, and cached read path capable of serving 1,000+ concurrent student views.

### Workflow builder
- As an authorized workflow designer, I can create a workflow from approved nodes.
- The system validates node schemas, graph structure, permissions, and required approval checkpoints.
- Activation creates an immutable version.
- Every execution records trigger, version, steps, status, errors, and correlation ID.
- Retrying a step is safe and does not duplicate idempotent side effects.

### Approval
- As an approver, I can see only approvals assigned to my authority scope.
- The system re-checks permission when I decide.
- A decision records actor, timestamp, comment, and previous state.
- Overdue requests follow a configured escalation policy.

### AI assistant
- As a student, I can ask for my own attendance and timetable.
- Retrieval returns only records the student may access.
- Policy answers link to approved current sources.
- Any action is displayed for confirmation before execution.
- Per-user and per-tenant rate/token limits prevent exam-week bursts from degrading core ERP services or exhausting provider quotas.

### OCR review
- As an admission reviewer, I can compare extracted fields with the original uploaded document.
- Confidence and mismatch information are visible.
- Confirmed fields are stored with reviewer identity and history.
- OCR alone never auto-rejects an application.

## 10. Testing strategy

### Test layers
- Unit tests: domain rules, calculations, validators, policy checks.
- Integration tests: database constraints, repositories, transaction boundaries, provider adapters.
- Contract tests: API schemas, event schemas, workflow node schemas.
- End-to-end tests: role-specific user journeys.
- Security tests: tenant isolation, horizontal/vertical privilege escalation, upload abuse, injection, session handling.
- Resilience tests: queue retries, duplicate event delivery, provider timeouts, webhook replay, partial failures.
- Load, performance & capacity tests (against **1,000-student** baseline and **5,000-student** headroom datasets):
  - Result publication burst (1,000+ concurrent reads + PDF downloads).
  - Fee deadline spike (concurrent payment initiations, webhook retries, receipt generation).
  - Morning attendance window (30–100 concurrent batch class submissions).
  - Bulk CSV/XLSX import of 1,000+ students and chunked bulk invoicing.
  - Bulk notification/workflow fan-out (1,000–5,000 recipients) running concurrently with interactive API calls to verify queue isolation.
  - Database query-plan checks (`EXPLAIN ANALYZE`) on hot tenant-scoped queries.
- AI evaluation: factuality, source citation, refusal, permission leakage, prompt injection, tool authorization, rate-limit enforcement.
- Accessibility tests: keyboard, screen reader semantics, contrast, zoom, responsive reflow.

### Mandatory regression suites
- Cross-tenant student access denied.
- Cross-department record access denied when scope does not permit it.
- Unauthorized result publication denied.
- Duplicate payment callback does not duplicate settlement.
- Workflow replay does not duplicate protected side effects.
- Approval from revoked/delegated authority is denied.
- AI cannot retrieve unauthorized record/document chunks.
- OCR confidence does not bypass human verification.
- Bulk notification or PDF jobs cannot starve payment webhooks or approval decisions.
- Concurrent seat-limit enrollment (when enabled) cannot oversubscribe capacity.
- Unbounded list endpoints without pagination are rejected or capped.

## 11. Release and deployment model

### Environments
- Local development with synthetic data.
- Shared development environment.
- Staging/UAT with masked or approved test data.
- Production per agreed deployment model.

### Release practices
- Database migrations are reviewed and tested against representative data volume.
- Feature flags for new modules and workflow actions.
- Backward-compatible API changes where practical.
- Canary or staged rollout for high-impact workflow changes.
- Defined rollback strategy for app and migration changes.
- Tenant-specific configuration is versioned and backed up.

### Deployment profiles

**Dedicated:** separate deployment stack and database per institution. Configuration values identify the fixed institution.

**SaaS:** shared app and database infrastructure with tenant-aware data model, RLS, domain mapping, and tenant configuration. Optional dedicated database for high-isolation customers later.

### Indicative starting infrastructure (1,000–5,000 active students, single institution)

Right-size to validate with load testing before pilot; avoid premature Kubernetes or microservices at this scale:

| Component | Indicative baseline | Scaling trigger / next step |
|---|---|---|
| NestJS API | 2 stateless instances (2 vCPU, 4 GB RAM each) behind load balancer | Autoscale horizontally if CPU > 65% or p95 latency approaches target |
| BullMQ workers | 1–2 instances (2 vCPU, 4 GB RAM each), isolated queues | Split into dedicated worker pools (`notifications`, `pdf-reports`, `ocr-ai`) |
| PostgreSQL + pgvector | Managed primary (2–4 vCPU, 8–16 GB RAM, SSD, PITR) + PgBouncer | Add read replica for reporting & result-day bursts; partition large history tables if > 20M–50M rows |
| Redis | Managed instance (1–2 GB RAM, persistence enabled for queues) | Separate cache vs. queue instances if eviction/memory pressure appears |
| Object storage | S3-compatible bucket + CDN/signed URLs | Lifecycle rules for archival of old academic years |
| FastAPI AI/OCR (Phase 4) | 1–2 containers (2 vCPU, 4 GB RAM); external LLM/OCR APIs | Scale independently from core ERP with request/token caps |

For **multi-university SaaS** hosting multiple 1,000+ student institutions, scale API and worker pools horizontally, vertically scale/replicate PostgreSQL, enforce per-tenant queue fairness and rate limits, and offer dedicated databases for large enterprise tenants.

## 12. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Scope becomes too large | Lock MVP; phase expansion modules after pilot |
| University rules vary | Configure and version policies per institution; discovery sign-off |
| Cross-tenant data exposure | Tenant context, RLS, authorization tests, security review |
| Automation causes unintended actions | Allow-listed nodes, dry-run, approvals, rate limits, audit, pause/rollback controls |
| Duplicate payment or workflow actions | Idempotency keys, outbox, immutable ledger, retry tests |
| AI invents policy or exposes records | Permission-filtered retrieval, citations, evaluation, read-only default |
| OCR errors | Human review, confidence display, original document retention |
| Bad legacy data | Data profiling, mapping, duplicate resolution, dry-run reconciliation |
| Provider outage | Adapter pattern, retries, dead-letter handling, manual fallback |
| Desktop scope expands into offline sync | Explicit online-first release; offline only after separate design |
| Sensitive data in logs | Redaction policy, structured metadata, retention controls |
| Peak-burst saturation (result day, fee deadline) | Redis read caching, async PDFs, load tests, horizontal API scaling |
| Hot-table query slowdown (attendance, audit, ledger) | Composite `(tenant_id, ...)` indexes, summary rollups, cursor pagination, `EXPLAIN ANALYZE` |
| Bulk job / queue starvation | Isolated BullMQ queues, chunked fan-out, provider rate limits, per-tenant fairness |
| PostgreSQL connection exhaustion (Prisma + workers) | PgBouncer/managed pooling, bounded worker concurrency, timeouts |
| Bulk import failure during onboarding | Chunked async jobs, dry-run validation, idempotent keys, partial-failure reports |
| AI/OCR cost or quota spikes during exam/admission peaks | Per-user/tenant rate limits, token budgets, queued OCR backpressure |

## 13. Team and ownership suggestion

A practical delivery team may include:
- Product owner / university domain lead
- UX/UI designer
- Frontend engineer (web/mobile)
- Backend engineer (ERP domains and workflow engine)
- QA / automation engineer
- DevOps/security support
- AI/OCR engineer part-time during the AI phase

A smaller team can combine roles, but domain-policy discovery, security review, data migration, and UAT ownership must still be assigned.

## 14. Launch checklist

- [ ] Product scope and institution-specific policy rules approved
- [ ] Role and scope permission matrix signed off
- [ ] Tenant isolation and security tests pass
- [ ] Critical API and workflow contracts documented
- [ ] Data import reconciliation signed off (including 1,000+ student dry run)
- [ ] Payment and notification provider callbacks verified (including throughput/rate limits)
- [ ] Peak-burst load tests pass on 1,000+ student dataset (result day, fee deadline, attendance window, bulk fan-out)
- [ ] PgBouncer/connection pooling, composite indexes, and isolated BullMQ queues configured
- [ ] AI/OCR rate limits, token budgets, and queue backpressure verified
- [ ] Backup and PITR restore tested at realistic data size
- [ ] Audit trail and monitoring active
- [ ] Workflow pause/retry/failure process documented
- [ ] AI retrieval and OCR reviewed for privacy and reliability
- [ ] User training and helpdesk ready
- [ ] Incident response and rollback runbooks available
- [ ] Pilot success metrics and review date agreed

## 15. Decisions required before implementation begins

The following must be confirmed with the pilot institution:

1. Institution hierarchy, campuses, departments, programmes, and academic calendar.
2. Academic rules: attendance threshold, grading, CGPA, credits, backlog, re-evaluation, publication authority.
3. Admission process and document checklist.
4. Fee heads, penalties, concessions, refund rules, and payment gateway.
5. Approval matrix for admissions, leave, finance, examination, certificates, and grievances.
6. Identity provider, email domain, SMS/push provider, and notification policy.
7. Existing records, source systems, data quality, and migration owner.
8. Required reports and accreditation formats.
9. Hosting, data residency, backup, and retention requirements.
10. Whether desktop needs any capability beyond a secure installed web client.
11. Expected student, staff, and guardian growth over the next 3–5 years (single campus vs. multi-campus/SaaS) and peak academic calendar dates (results, fee deadlines, admissions, registration).
12. External email/SMS/push provider throughput limits and acceptable delivery SLAs for 1,000+ recipient broadcasts.
13. Target availability SLA, RPO, and RTO requirements during examination and fee periods.

## 16. Definition of a successful first pilot

The first pilot is successful when the institution can operate agreed student, academic, attendance, finance, and examination journeys for **1,000+ students** with reliable access controls and verified performance during peak bursts; staff can complete work through role-specific dashboards and bulk workflows; selected automations complete with measurable time savings, queue isolation, and full execution history; users receive timely notifications; and administrators can trace every sensitive state change. AI and OCR are enabled only after privacy, permission, rate-limit, and human-review controls pass the agreed evaluation.
