# CKMOS PostgreSQL SQL Supplements

Apply these scripts **in numeric order** after `prisma db push` (or Prisma schema migration) on every isolated university PostgreSQL 16 (`pgvector/pgvector:pg16`) database:

| File | Purpose |
| --- | --- |
| `001_rls_and_pgvector.sql` | Enables `pgcrypto` + `vector` extensions and `tenant_isolation_policy` RLS on core ERP tables. |
| `002_knowledge_rag.sql` | Creates `KnowledgeSource` and `KnowledgeChunk` (`embedding vector(64)`) with tenant RLS. |
| `003_admissions.sql` | Creates `AdmissionApplication` with unique `(tenantId, applicationNo)` and tenant RLS. |
| `004_finance_lifecycle.sql` | Creates `Concession`, `Refund`, and `ReconciliationBatch` (`BIGINT` paise) with tenant RLS. |
| `005_force_rls_app_role.sql` | Creates non-superuser role `ckmos_app_runtime`, revokes `UPDATE`/`DELETE`/`TRUNCATE` on `AuditEvent` & `LedgerEntry`, and applies `FORCE ROW LEVEL SECURITY` to all 41 tenant-owned tables. |
| `006_faculty_assignments.sql` | Creates `FacultyAssignment` junction table (`staffId` ↔ `courseOfferingId`) with `FORCE ROW LEVEL SECURITY` and initial timetable matches. |
| `007_grievances.sql` | Creates `GrievanceTicket` table for student/faculty/staff helpdesk tickets with `FORCE ROW LEVEL SECURITY` and role/department scoping. |
| `008_library.sql` | Creates `LibraryBook` and `LibraryLoan` tables (`BIGINT` paise overdue fines) with `FORCE ROW LEVEL SECURITY`. |
| `009_hostel_transport.sql` | Creates `HostelRoom`, `HostelAllocation`, `TransportRoute`, and `TransportPass` tables (`BIGINT` paise fees/fares) with `FORCE ROW LEVEL SECURITY`. |
| `010_hr_payroll.sql` | Creates `PayrollRun` and `PayrollSlip` tables (`BIGINT` paise salaries) with `FORCE ROW LEVEL SECURITY`. |
| `011_id_cards_and_sequences.sql` | Creates `IdSequence` (atomic sequential ID allotment) and `IdCard` (digital/printable ID cards) with `FORCE ROW LEVEL SECURITY`. |
| `012_placements.sql` | Creates `PlacementDrive` and `PlacementApplication` (`BIGINT` paise annual CTC/offers) with `FORCE ROW LEVEL SECURITY`. |
| `013_events.sql` | Creates `CampusEvent` and `EventRsvp` tables for academic calendar & event RSVPs with `FORCE ROW LEVEL SECURITY`. |
| `014_lms_assignments.sql` | Creates `Assignment` and `AssignmentSubmission` tables for LMS coursework & grading with `FORCE ROW LEVEL SECURITY`. |

## Apply all supplements in order

**Windows (PowerShell):**
```powershell
pnpm db:sql
# Preview without executing:
powershell -ExecutionPolicy Bypass -File infra/scripts/apply-sql.ps1 -DryRun
```

**Linux / macOS / CI:**
```bash
bash infra/scripts/apply-sql.sh
# Or against a managed PostgreSQL DATABASE_URL:
DATABASE_URL="postgresql://..." bash infra/scripts/apply-sql.sh
```

## Verification

```bash
pnpm test:rls
```

Must report `probeRole: "ckmos_app_runtime"`, `studentRlsForced: true`, `auditImmutable: true`, `ledgerImmutable: true`, `otherCount: 0`, and `emptyCount: 0`.
