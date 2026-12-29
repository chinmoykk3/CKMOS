# CampusOS Product and Delivery Plan

## 1. Executive summary

CampusOS is an automation-first university ERP platform for both single-university deployments and multi-university SaaS. It will provide web, mobile, and desktop access with a premium enterprise dashboard experience.

The product's key differentiator is a governed visual workflow studio supported by an AI university assistant, automated approvals, scheduled reports, smart notifications, and OCR-assisted document verification.

The delivery strategy is to build a secure and reliable ERP foundation first, prove critical institutional workflows, then add automation and AI on top of trusted data and permissions. The initial backend should be a modular monolith with background workers, not a premature microservice network.

## 2. Product goals

### Primary goals
1. Create one source of truth for institutional, student, staff, academic, finance, and examination data.
2. Reduce repetitive administrative tasks with configurable and auditable workflows.
3. Give each role a focused workspace and clear task queue.
4. Support a dedicated single-university deployment and a shared multi-university SaaS deployment.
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

Do not advertise percentage efficiency gains before a pilot has measured them.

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

## 4. Scope and prioritization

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

## 5. Recommended MVP boundary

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

## 6. Delivery roadmap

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

## 7. Phase-by-phase work breakdown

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
- PostgreSQL migrations, backups, monitoring, error tracking.

Exit gate: security tests demonstrate that users cannot read or modify records outside their tenant or assigned scope.

### Phase 2 — Core ERP

Work:
- Student lifecycle and profiles.
- Faculty/staff records.
- Programme/course/term/section setup.
- Student enrollment and course offering assignment.
- Timetable baseline and conflict validation.
- Attendance sessions and records.
- Fee heads, fee structures, invoices, payment callbacks, receipts, and reconciliation.
- Exam schedules, eligibility, marks entry, grade rules, approval and publication.
- Notices and role-scoped announcements.

Exit gate: pilot users complete representative end-to-end student, attendance, fee, and examination journeys using migrated or synthetic data.

### Phase 3 — Automation platform

Work:
- Workflow JSON schema and node registry.
- Visual canvas and schema-aware configuration panels.
- Workflow validator and activation process.
- Event outbox and trigger router.
- Durable execution records and BullMQ workers.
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
- Permission-filtered retrieval and source references.
- Read-only assistant tools for user-specific attendance, timetable, released results, and fee status.
- Drafting flows for requests with explicit user review.
- Document malware scanning and OCR extraction.
- Confidence/mismatch review queue.
- AI/OCR quality, safety, and access-leakage evaluation.

Exit gate: test users cannot retrieve another tenant's information or another user's restricted records; OCR never directly makes consequential decisions.

### Phase 5 — Pilot, migration, and launch

Work:
- Data cleansing and import mapping.
- Dry-run migration with reconciliation reports.
- User acceptance testing by each role.
- Load, backup/restore, and security testing.
- Staff training, student guidance, and helpdesk process.
- Production monitoring and incident runbooks.
- Rollback and contingency procedure.

Exit gate: critical UAT scenarios pass, data owners sign off, backups restore successfully, high-severity security issues are closed, and support ownership is assigned.

## 8. User stories and acceptance criteria

### Student profile
- As an authorized administrator, I can create or update a student record.
- The system validates required fields and tenant-scoped registration number uniqueness.
- Every sensitive change records actor, timestamp, and changed fields (without leaking secrets).
- A user outside the student's permitted scope cannot view the record.

### Attendance
- As assigned faculty, I can record attendance for a course offering and session.
- The system prevents duplicate session records and validates enrolled students.
- Attendance summaries update through a consistent calculation service.
- The institution-configured threshold is displayed with clear meaning and is not hard-coded globally.

### Fee payment
- As a student, I can view my invoices and payment status.
- A verified payment callback is idempotent and linked to the correct invoice and tenant.
- The receipt is generated only after server-side payment verification.
- Refunds and corrections create auditable financial entries.

### Examination results
- As authorized faculty, I can submit marks for an assigned assessment.
- The system validates permissible marks and records submission history.
- A result cannot be published until required approvals and eligibility checks pass.
- Published results have a version/time and controlled correction process.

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

### OCR review
- As an admission reviewer, I can compare extracted fields with the original uploaded document.
- Confidence and mismatch information are visible.
- Confirmed fields are stored with reviewer identity and history.
- OCR alone never auto-rejects an application.

## 9. Testing strategy

### Test layers
- Unit tests: domain rules, calculations, validators, policy checks.
- Integration tests: database constraints, repositories, transaction boundaries, provider adapters.
- Contract tests: API schemas, event schemas, workflow node schemas.
- End-to-end tests: role-specific user journeys.
- Security tests: tenant isolation, horizontal/vertical privilege escalation, upload abuse, injection, session handling.
- Resilience tests: queue retries, duplicate event delivery, provider timeouts, webhook replay, partial failures.
- AI evaluation: factuality, source citation, refusal, permission leakage, prompt injection, tool authorization.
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

## 10. Release and deployment model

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

## 11. Risks and mitigations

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

## 12. Team and ownership suggestion

A practical delivery team may include:
- Product owner / university domain lead
- UX/UI designer
- Frontend engineer (web/mobile)
- Backend engineer (ERP domains and workflow engine)
- QA / automation engineer
- DevOps/security support
- AI/OCR engineer part-time during the AI phase

A smaller team can combine roles, but domain-policy discovery, security review, data migration, and UAT ownership must still be assigned.

## 13. Launch checklist

- [ ] Product scope and institution-specific policy rules approved
- [ ] Role and scope permission matrix signed off
- [ ] Tenant isolation and security tests pass
- [ ] Critical API and workflow contracts documented
- [ ] Data import reconciliation signed off
- [ ] Payment and notification provider callbacks verified
- [ ] Backup and restore tested
- [ ] Audit trail and monitoring active
- [ ] Workflow pause/retry/failure process documented
- [ ] AI retrieval and OCR reviewed for privacy and reliability
- [ ] User training and helpdesk ready
- [ ] Incident response and rollback runbooks available
- [ ] Pilot success metrics and review date agreed

## 14. Decisions required before implementation begins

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

## 15. Definition of a successful first pilot

The first pilot is successful when the institution can operate agreed student, academic, attendance, finance, and examination journeys with reliable access controls; staff can complete work through role-specific dashboards; selected workflows complete with measurable time savings and full execution history; users can receive timely notifications; and administrators can trace every sensitive state change. AI and OCR are enabled only after privacy, permission, and human-review controls pass the agreed evaluation.
