-- CKMOS Production Hardening: Non-Superuser App Role + FORCE RLS + Immutable Audit/Ledger
-- Apply after 001..004 SQL supplements.
-- Operators set a strong rotated password via secret manager before enabling LOGIN in production:
--   ALTER ROLE ckmos_app_runtime WITH LOGIN PASSWORD '<from-secret-manager>';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') THEN
    CREATE ROLE ckmos_app_runtime NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO ckmos_app_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ckmos_app_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ckmos_app_runtime;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ckmos_app_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO ckmos_app_runtime;

-- ADR-007: Enforce append-only immutability on AuditEvent and LedgerEntry at the DB privilege layer.
DO $$
BEGIN
  IF to_regclass('public."AuditEvent"') IS NOT NULL THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON public."AuditEvent" FROM ckmos_app_runtime;
  END IF;
  IF to_regclass('public."LedgerEntry"') IS NOT NULL THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON public."LedgerEntry" FROM ckmos_app_runtime;
  END IF;
END $$;

-- Enforce FORCE ROW LEVEL SECURITY on every tenant-owned table (including RAG, Admissions, Finance Lifecycle).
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
    'Document',
    'KnowledgeSource',
    'KnowledgeChunk',
    'AdmissionApplication',
    'Concession',
    'Refund',
    'ReconciliationBatch'
  ];
BEGIN
  FOREACH tbl IN ARRAY tenant_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS tenant_isolation_policy ON public.%I', tbl);
      EXECUTE format(
        'CREATE POLICY tenant_isolation_policy ON public.%I USING ("tenantId" = current_setting(''app.tenant_id'', true)) WITH CHECK ("tenantId" = current_setting(''app.tenant_id'', true))',
        tbl
      );
    END IF;
  END LOOP;
END $$;
