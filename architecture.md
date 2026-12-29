# CKMOS Architecture

## 1. Architecture objectives

CKMOS must support multiple institutional deployment models without forking the application. The architecture should be secure, auditable, maintainable by a small-to-medium engineering team, and capable of scaling module-by-module.

Primary objectives:

- Support one university on dedicated infrastructure and multi-university groups under a single owner.
- Provide web, mobile, and desktop clients over one governed API.
- Establish a reliable source of truth for student, staff, academic, finance, and examination records.
- Execute automations safely with durable state, retries, approvals, and audit history.
- Make AI useful without giving it unrestricted access or authority.
- Keep operational complexity low during the first release.

## 2. Architectural style

**Start with a modular monolith plus asynchronous workers.** Each domain has its own module, service layer, validation, events, and data ownership. Modules share one deployable backend initially, but do not reach into each other's internal implementation. Cross-module interaction happens through public application services and typed domain events.

Do not start with a microservice per ERP module. The early system needs strong transactions and fast iteration more than independent deployment. Extract a bounded context into a separate service only when there is a measurable reason, a clear data contract, and an operational owner.

## 3. High-level system diagram

```mermaid
flowchart TB
  subgraph Clients[Client applications]
    WEB[Next.js Web]
    MOB[Expo Mobile]
    DESK[Tauri Desktop]
  end

  subgraph Edge[Edge and identity]
    CDN[CDN / WAF / TLS]
    IDP[OIDC Identity Provider]
    API[API Gateway / NestJS API]
  end

  subgraph Core[Modular ERP backend]
    IAM[Identity and Access]
    TEN[Tenant and Institution]
    SIS[Student and Admissions]
    ACA[Academic and Timetable]
    ATT[Attendance]
    EXM[Examinations]
    FIN[Finance]
    DOC[Documents]
    COM[Communication]
    REP[Reporting]
  end

  subgraph Automation[Automation platform]
    STUDIO[Visual Workflow Studio]
    ENGINE[Workflow Engine]
    WORKERS[BullMQ Workers]
    APPROVAL[Approval Inbox]
    NOTIFY[Notification Dispatcher]
  end

  subgraph Intelligence[AI services]
    AI[FastAPI AI Gateway]
    RAG[Permission-filtered Retrieval]
    OCR[OCR and Extraction]
  end

  subgraph Data[Persistence and infrastructure]
    PG[(PostgreSQL)]
    REDIS[(Redis)]
    OBJ[(S3 Object Storage)]
    OBS[Logs / Metrics / Traces]
  end

  WEB --> CDN
  MOB --> CDN
  DESK --> CDN
  CDN --> API
  API <--> IDP
  API --> IAM
  API --> TEN
  API --> SIS
  API --> ACA
  API --> ATT
  API --> EXM
  API --> FIN
  API --> DOC
  API --> COM
  API --> REP
  API --> STUDIO
  STUDIO --> ENGINE
  Core --> PG
  ENGINE --> PG
  ENGINE --> REDIS
  REDIS --> WORKERS
  WORKERS --> Core
  WORKERS --> APPROVAL
  WORKERS --> NOTIFY
  DOC --> OBJ
  API --> AI
  AI --> RAG
  AI --> OCR
  RAG --> PG
  OCR --> OBJ
  OCR --> PG
  API --> OBS
  WORKERS --> OBS
  AI --> OBS
```

## 4. Deployment models and tenancy

### 4.1 Shared codebase, isolated customer deployment profiles

Maintain **one core codebase** configured via institution settings, branding, feature flags, and versioned workflows — **do not fork the codebase per college**. Two unrelated university customers are **never interconnected**.

**Dedicated single-university deployment (primary)**
- One institution per completely isolated deployment.
- Dedicated application, PostgreSQL, Redis, object storage, OIDC provider, domain, and backups.
- Tenant context is fixed by deployment configuration, while `tenant_id` checks remain in code.

**Single-owner multi-university group deployment**
- Multiple universities or campuses operated by **one owner/trust/group** share one isolated group deployment (still completely separated from every other customer).
- Every tenant-owned record contains `tenant_id`.
- PostgreSQL Row-Level Security (RLS) provides defense-in-depth alongside application authorization.
- Supports optional group-level executive switching and consolidated rollups for authorized owner/leadership accounts.

*(This same architecture can optionally support a multi-tenant SaaS fleet in the future if business requirements change, without rewriting domain APIs.)*

### 4.2 Tenant isolation requirements

- Resolve tenant from verified domain/subdomain mapping or a validated identity claim. Never trust a client-supplied tenant ID by itself.
- Establish tenant context at request entry and propagate it to transactions, queue jobs, file metadata, report jobs, and AI retrieval.
- Include tenant IDs in unique constraints where records are tenant-scoped.
- Apply tenant filters in every query and enforce RLS where practical.
- A background job must carry a signed/validated tenant context; it must not infer tenant from user input.
- Test cross-tenant reads, writes, file URLs, exports, notification recipients, and AI retrieval.
- For enterprise SaaS customers requiring stronger isolation, allow a dedicated database deployment profile later without changing domain APIs.

### 4.3 Data classification

Classify data at minimum as:
- Public institutional information
- Internal operational information
- Confidential student/staff information
- Restricted financial, identity, disciplinary, or other high-sensitivity information

Document retention and deletion rules per data class and jurisdiction. Avoid copying sensitive content into logs, analytics events, AI traces, or notification payloads.

## 5. Application components

### 5.1 Web application — Next.js

Responsibilities:
- Role-specific dashboards and application navigation.
- Administrative tables, forms, approval inbox, reports, workflow studio.
- Server-rendered public/informational pages where useful.
- Typed API client; no direct database access from client components.
- Route-level authorization for UX plus mandatory backend authorization.

### 5.2 Mobile application — Expo / React Native

Responsibilities:
- Student and faculty high-frequency experiences: timetable, attendance, notices, approvals, fee status, assignment/document status, push notifications.
- Secure token storage using platform secure storage.
- Deep links to records and approval tasks.
- Push notification registration and preference handling.
- Do not attempt to reproduce every admin console workflow on mobile in the first release.

### 5.3 Desktop application — Tauri

Initial scope:
- Secure desktop shell around the responsive web experience.
- Single sign-on through the same OIDC flow.
- Deep links, update channel, OS notification support if required.
- No privileged local file system or shell capabilities unless explicitly needed and reviewed.
- Online-first. Offline mode is a separate future capability requiring encrypted local storage, sync protocol, conflict resolution, and revocation handling.

### 5.4 Backend — NestJS modular monolith

Suggested modules:

```text
api/src/modules/
  tenancy/
  identity/
  authorization/
  institution/
  student/
  admissions/
  staff/
  academics/
  timetable/
  attendance/
  examinations/
  finance/
  documents/
  notifications/
  approvals/
  workflows/
  reporting/
  integrations/
  audit/
```

Each module should expose:
- DTOs and validation schemas
- Application services / commands / queries
- Domain rules and invariants
- Persistence repositories (Prisma behind module boundaries)
- Typed events emitted after successful transactions
- Authorization policy checks
- Unit and integration tests

### 5.5 AI service — FastAPI

Keep AI/OCR in a separate Python service because it has a distinct dependency and model ecosystem. The service is private/internal and called by the NestJS backend through authenticated service-to-service requests.

Responsibilities:
- Retrieval orchestration over approved content and metadata.
- LLM provider adapter and prompt/version registry.
- OCR and document extraction pipeline.
- Classification and summarization.
- Structured output validation.
- AI tool proposal generation; execution remains in the ERP backend.

The AI service must not connect directly to the production database using unrestricted credentials. Prefer narrowly scoped internal APIs or read-only views with tenant and permission filters.

## 6. Data and persistence design

### 6.1 Primary database

PostgreSQL is the source of truth for operational data. Prisma is the initial ORM. Use migrations, explicit constraints, foreign keys, and transactions. Use database views/materialized views only for defined reporting needs.

### 6.2 Core entity map

The following is a logical starting point, not a final physical schema:

```mermaid
erDiagram
  TENANT ||--o{ CAMPUS : owns
  TENANT ||--o{ USER_MEMBERSHIP : contains
  USER ||--o{ USER_MEMBERSHIP : has
  ROLE ||--o{ USER_ROLE : assigned
  USER_MEMBERSHIP ||--o{ USER_ROLE : receives
  CAMPUS ||--o{ DEPARTMENT : contains
  DEPARTMENT ||--o{ PROGRAMME : offers
  PROGRAMME ||--o{ COURSE : includes
  STUDENT ||--o{ STUDENT_ENROLLMENT : has
  PROGRAMME ||--o{ STUDENT_ENROLLMENT : enrolls
  ACADEMIC_TERM ||--o{ COURSE_OFFERING : schedules
  COURSE ||--o{ COURSE_OFFERING : offered_as
  COURSE_OFFERING ||--o{ ATTENDANCE_SESSION : records
  ATTENDANCE_SESSION ||--o{ ATTENDANCE_RECORD : contains
  STUDENT ||--o{ ATTENDANCE_RECORD : attends
  STUDENT ||--o{ FEE_INVOICE : billed
  FEE_INVOICE ||--o{ PAYMENT_ALLOCATION : settled_by
  PAYMENT ||--o{ PAYMENT_ALLOCATION : allocates
  STUDENT ||--o{ EXAM_REGISTRATION : registers
  EXAM ||--o{ EXAM_REGISTRATION : includes
  WORKFLOW_DEFINITION ||--o{ WORKFLOW_VERSION : versions
  WORKFLOW_VERSION ||--o{ WORKFLOW_EXECUTION : runs
  WORKFLOW_EXECUTION ||--o{ WORKFLOW_STEP_EXECUTION : contains
```

### 6.3 Important entity groups

**Tenant and identity**
- `Tenant`, `TenantDomain`, `InstitutionSettings`, `Campus`
- `User`, `UserMembership`, `Role`, `Permission`, `UserRole`, `RolePermission`
- `ScopeGrant` or equivalent for department/programme/course/student scoping

**Institution and academics**
- `Department`, `Programme`, `Course`, `CoursePrerequisite`
- `AcademicYear`, `AcademicTerm`, `Section`, `Classroom`, `CourseOffering`
- `TimetableSlot`, `FacultyAssignment`, `StudentEnrollment`

**Student and staff**
- `Student`, `StudentGuardian`, `StudentDocument`, `StudentStatusHistory`
- `StaffProfile`, `FacultyProfile`, `LeaveRequest`, `WorkloadAssignment`

**Attendance and examinations**
- `AttendanceSession`, `AttendanceRecord`, `AttendancePolicy`
- `Exam`, `ExamSession`, `ExamRegistration`, `AssessmentComponent`, `MarksEntry`, `GradeRule`, `ResultPublication`

**Finance**
- `FeeHead`, `FeeStructure`, `FeeInvoice`, `Payment`, `PaymentAllocation`, `Concession`, `Refund`, `ReconciliationBatch`, `LedgerEntry`
- Payments and ledger entries should be append-only or correction-based. Do not silently overwrite settlement history.

**Automation**
- `WorkflowDefinition`, `WorkflowVersion`, `WorkflowTrigger`, `WorkflowExecution`, `WorkflowStepExecution`
- `ApprovalRequest`, `ApprovalDecision`, `Delegation`, `EscalationPolicy`
- `ScheduledJob`, `NotificationTemplate`, `NotificationPreference`, `NotificationDelivery`

**AI and documents**
- `Document`, `DocumentVersion`, `DocumentScan`, `OcrExtraction`, `DocumentReview`
- `KnowledgeSource`, `KnowledgeChunk`, `AssistantConversation`, `AssistantMessage`, `AssistantToolCall`

**Governance**
- `AuditEvent`, `IntegrationConnection`, `WebhookSubscription`, `ExportJob`, `DataRetentionPolicy`

### 6.4 Database rules

- Include `tenant_id` on tenant-owned entities; use composite indexes beginning with tenant scope for common queries.
- Use explicit foreign keys and unique constraints. Example: student registration number unique per tenant (or per campus if policy requires).
- Model academic rules as versioned institution configuration. Never hard-code one university's grading or attendance rules globally.
- Use decimal types for money and defined precision for marks/credits; never use floating-point money.
- Use a status history or events for high-value lifecycle transitions.
- Use soft deletion only where policy permits; preserve audit history and financial records.
- Store files in object storage, not as database blobs. Keep file metadata, ownership, tenant, classification, checksum, and storage key in PostgreSQL.

## 7. API design

- REST API under `/api/v1` with OpenAPI-generated documentation.
- OIDC authentication; backend validates issuer, audience, signature, expiry, and tenant membership.
- Authorization policies run in application services, not only controllers.
- Use pagination and filtering for large lists.
- Return a consistent error structure.
- Use idempotency keys for payment callbacks and other retry-prone commands.
- Use signed, short-lived URLs for permitted file downloads.
- Publish versioned event contracts for asynchronous processes.

Example endpoint families:

```text
/api/v1/tenants
/api/v1/institution/campuses
/api/v1/identity/me
/api/v1/students
/api/v1/admissions/applications
/api/v1/academics/programmes
/api/v1/academics/course-offerings
/api/v1/attendance/sessions
/api/v1/examinations/exams
/api/v1/examinations/results/{id}/submit
/api/v1/examinations/results/{id}/publish
/api/v1/finance/invoices
/api/v1/finance/payments
/api/v1/approvals/inbox
/api/v1/workflows/definitions
/api/v1/workflows/executions
/api/v1/reports
/api/v1/assistant/conversations
/api/v1/documents/{id}/review
```

Use business-command endpoints for transitions such as `submit`, `approve`, `publish`, `cancel`, and `reconcile`. Do not let clients update protected status columns directly.

## 8. Authentication and authorization

### 8.1 Authentication

Use OIDC/OAuth 2.1-compatible flows. For browser apps use Authorization Code + PKCE. For mobile and desktop use system-browser sign-in with PKCE and carefully handled deep links. Use short-lived access tokens and rotating refresh tokens according to provider capabilities.

### 8.2 Authorization

Use a combination of:
- RBAC: what operations a role can perform.
- Scope/attribute checks: which campus, department, programme, cohort, course, or student records a user may access.
- Relationship checks: parent-to-student links, advisor-to-cohort assignments, faculty-to-course assignments.
- Workflow authority: who may request, approve, reject, delegate, or override a task.

### 8.3 Sensitive operations

Require step-up authentication or additional approval where risk warrants it, especially for privileged role changes, financial refunds, bulk exports, result publication, and tenant configuration changes.

## 9. Automation architecture

### 9.1 Components

1. **Visual editor:** React Flow canvas with a typed node palette and schema-aware forms.
2. **Workflow registry:** stores workflow definition and immutable versions.
3. **Validator:** validates graph shape, node types, event schema, permissions, cycles, limits, and required approvals before activation.
4. **Trigger router:** receives domain events, schedules, manual requests, or signed webhooks.
5. **Execution engine:** creates durable execution and step records, then enqueues work.
6. **Workers:** execute registered actions with retries, timeouts, idempotency, concurrency limits, and rate limits.
7. **Approval service:** pauses execution until a permitted reviewer makes a recorded decision.
8. **Observability UI:** status, step trace, retry, cancel, replay, and failure reason.

### 9.2 Workflow definition

Represent workflows as versioned JSON graphs with:
- `trigger` node
- `condition` node
- `branch` node
- `delay` / `schedule` node
- `approval` node
- `action` node
- `end` node

Each node type has a strict JSON Schema. Only registered node types can execute. Disallow user-authored executable code in the first release.

### 9.3 First-release trigger catalogue

- Domain event: attendance updated, admission submitted, invoice due, payment confirmed, leave requested, result approved, document uploaded.
- Schedule: one-time or recurring cron-like schedule interpreted in institution timezone.
- Manual: authorized operator starts a workflow with validated inputs.
- Webhook: allow-listed, signed integration webhook with replay protection.

### 9.4 First-release action catalogue

- Send email / push notification (SMS adapter can be enabled when provider and policy are approved).
- Create an in-app task.
- Request approval.
- Generate or queue a report.
- Add a document to a review queue.
- Update an explicitly allow-listed workflow status.
- Call an approved integration connector.

### 9.5 Reliability and security

- At-least-once delivery; idempotent side effects.
- Persist an execution before enqueuing the next step.
- Use an outbox for domain-event publication.
- Retry transient failures with exponential backoff and jitter.
- Send exhausted jobs to a failed-execution queue.
- Bind executions to a workflow version.
- Enforce tenant scope and actor permissions at execution time, not just when a workflow is designed.
- Re-check approval authority when an approval task is opened and when the decision is submitted.
- Limit graph depth, node count, loop behaviour, execution duration, API calls, and outbound messages.
- Never let a workflow change protected academic/financial state without its required domain command and approval.

### 9.6 Required starter templates

1. Attendance warning: updated attendance below institution-configured threshold → notify student → create advisor follow-up task.
2. Admission document follow-up: application submitted with missing required document → create review task → notify applicant.
3. Fee reminder: invoice approaching/overdue → check current balance → send reminder using approved template.
4. Faculty leave: request submitted → route to appropriate approver → update calendar after approval → notify affected class if needed.
5. Result publication: marks submitted → verification/approval → publish through examination service → notify eligible recipients.
6. Scheduled department report: on configured date → calculate report → send to authorized recipients.

## 10. Notification architecture

Use a notification service with provider adapters:
- In-app inbox
- Email
- Mobile push
- SMS (optional and provider-dependent)

Store notification intent, template version, recipient, channel, delivery state, provider reference, retries, and timestamps. Respect per-user preferences and institutional policy. Keep sensitive details out of push previews and SMS bodies; link the user to the authenticated portal for protected information.

## 11. AI assistant and retrieval architecture

### 11.1 Retrieval pipeline

1. Identify authenticated user and tenant.
2. Determine allowed data scopes and approved knowledge sources.
3. Retrieve only matching content/records.
4. Re-rank and assemble limited context.
5. Call an approved model provider.
6. Return a concise answer with source references where applicable.
7. Record minimal audit metadata and usage metrics.

Retrieval filters must be applied before content reaches the LLM. Do not rely on prompt instructions to isolate tenants or roles.

### 11.2 Assistant capability levels

**Level 1 — Read-only:** answer questions about calendar, notices, policy documents, user's own attendance, fee status, timetable, and released results.

**Level 2 — Drafting:** prepare a certificate request, leave application, grievance, report, or message for user review.

**Level 3 — Confirmed actions:** execute a specific allowed action only after the user sees a clear confirmation summary. Consequential actions may still require institutional approval.

Never enable unrestricted SQL, arbitrary API calls, role escalation, or AI-only publication/approval decisions.

### 11.3 RAG data lifecycle

- Only index approved policy and academic content.
- Track source owner, tenant, confidentiality, version, and effective dates.
- Re-index when sources change and remove retired chunks according to retention policy.
- Apply tenant and access-control filters at retrieval time.
- Provide citations/links to source documents where possible.
- Evaluate answer quality, hallucination, access leakage, and refusal behaviour before release.

## 12. OCR document workflow

1. Upload through authenticated document service.
2. Validate extension, MIME, size, checksum, and ownership.
3. Malware scan and store immutable original in object storage.
4. Queue OCR/extraction job.
5. Save extracted values, confidence, page references, and model/version metadata.
6. Compare with form input and existing records.
7. Route low-confidence, duplicate, or conflicting values to authorized reviewer.
8. Reviewer confirms/corrects/rejects extracted fields.
9. Only confirmed values update authoritative records.
10. Preserve reviewer identity and change history.

## 13. Reporting and analytics

- Operational dashboards should query tenant-scoped, permission-aware APIs.
- Heavy reports should run asynchronously and return an export link with expiry.
- Scheduled reports must have an owner, recipient scope, report definition version, schedule timezone, and delivery log.
- Avoid sending sensitive student-level reports to broad email lists.
- Start with PostgreSQL aggregates/materialized views. Introduce a warehouse only when volume and query patterns justify it.

## 14. Integration architecture

Create provider adapters for:
- Email delivery
- SMS delivery
- Push notification delivery
- Payment gateways
- Institutional SSO / identity
- Accounting systems
- Learning content systems
- Video meeting platforms
- Government or accreditation systems where an official integration exists

Each integration must have credential storage, scopes, health status, rate limits, webhook signature validation, replay protection, and audit logging. Never expose integration secrets to the browser or workflow editor.

## 15. Security, privacy, and compliance controls

- TLS for all network connections; encryption at rest for managed databases and object storage.
- Secret manager or encrypted deployment secrets.
- Least-privilege service identities.
- MFA for privileged users.
- CSRF, XSS, SSRF, injection, file-upload, and rate-limit protections.
- Secure session lifecycle and device/token revocation.
- Tenant isolation tests in CI.
- Audit logs protected from normal application-user modification.
- Backup encryption, restore drills, recovery objectives, and incident response playbooks.
- Data minimization and retention configuration.
- Privacy review before adding biometrics, facial recognition, location tracking, or sensitive profiling.
- Legal review of applicable data-protection and education-sector requirements in each deployment jurisdiction.

## 16. Observability and operations

Measure:
- API latency, error rate, throughput, and saturation.
- Database query latency, connection pool, lock contention, and storage growth.
- Queue depth, retry count, oldest job age, and failed jobs.
- Workflow success rate, median duration, approval wait time, and failure categories.
- Notification delivery rates by provider/channel.
- AI response latency, token/cost usage, retrieval coverage, safety incidents, and user feedback.
- OCR job latency, confidence distribution, and manual correction rate.

Use correlation IDs from web request to event, workflow execution, provider call, and notification. Alert on service health and backlogs, not on every individual business failure.

## 17. Scaling path

**Stage 1:** Modular monolith, PostgreSQL, Redis/BullMQ, one AI service, one object store.

**Stage 2:** Read replicas, better report aggregates, worker pools by queue, CDN, dedicated tenant deployment option.

**Stage 3:** Extract AI/OCR, notification delivery, or reporting only where independent scaling/ownership is justified. Introduce a message broker only when outbox + queue patterns are no longer sufficient.

**Stage 4:** Optional data warehouse, dedicated tenant databases, regional deployment, advanced integration marketplace.

## 18. Architecture decision records to create

Create an ADR before changing any major baseline:
- ADR-001: Modular monolith and module boundaries
- ADR-002: Shared-schema tenant isolation and RLS
- ADR-003: OIDC identity provider and token model
- ADR-004: Workflow definition schema and execution guarantees
- ADR-005: AI provider, retrieval, and data boundary
- ADR-006: Desktop online-first strategy
- ADR-007: Audit and financial ledger immutability
- ADR-008: Storage retention and data residency
