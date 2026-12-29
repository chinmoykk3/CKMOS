-- CKMOS Raw SQL Supplement: pgvector + PostgreSQL Row-Level Security (RLS)
-- Apply after the initial Prisma schema migration in PostgreSQL 16 (pgvector/pgvector:pg16).
-- Note: Application queries executed via PrismaService.withTenant(tenantId, fn) run:
--   SET LOCAL app.tenant_id = '<tenant-uuid>';

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- Enable RLS on core tenant-owned tables as defense-in-depth alongside application authorization.
-- Use FORCE ROW LEVEL SECURITY only after configuring a non-superuser application role.

DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'Campus',
    'Department',
    'Programme',
    'Course',
    'AcademicYear',
    'AcademicTerm',
    'Section',
    'CourseOffering',
    'Student',
    'StudentEnrollment',
    'StaffProfile',
    'AttendanceSession',
    'AttendanceRecord',
    'FeeHead',
    'FeeInvoice',
    'Payment',
    'PaymentAllocation',
    'LedgerEntry',
    'WorkflowDefinition',
    'WorkflowVersion',
    'WorkflowExecution',
    'WorkflowStepExecution',
    'ApprovalRequest',
    'AuditEvent',
    'OutboxEvent',
    'IdempotencyKey',
    'WebhookSubscription',
    'WebhookDelivery',
    'Exam',
    'MarksEntry',
    'ResultPublication',
    'Notification',
    'TimetableSlot',
    'LeaveRequest',
    'Document'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation_policy ON public.%I USING ("tenantId" = current_setting(''app.tenant_id'', true)) WITH CHECK ("tenantId" = current_setting(''app.tenant_id'', true))',
        tbl
      );
    END IF;
  END LOOP;
END $$;
