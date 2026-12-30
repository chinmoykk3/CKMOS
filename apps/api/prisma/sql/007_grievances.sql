-- CKMOS Grievance & Helpdesk Tickets Table (with FORCE RLS)
-- Supports student, faculty, and staff issue tracking with strict role/department scoping.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "GrievanceTicket" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"       TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "ticketNo"       TEXT NOT NULL,
  "category"       TEXT NOT NULL, -- ACADEMIC | EXAM | FINANCE | HOSTEL | TRANSPORT | IT | GENERAL
  "priority"       TEXT NOT NULL DEFAULT 'NORMAL', -- LOW | NORMAL | HIGH | URGENT
  "subject"        TEXT NOT NULL,
  "description"    TEXT NOT NULL,
  "status"         TEXT NOT NULL DEFAULT 'OPEN', -- OPEN | IN_REVIEW | ESCALATED | RESOLVED | CLOSED
  "departmentCode" TEXT,
  "createdById"    TEXT,
  "createdByEmail" TEXT NOT NULL,
  "createdByName"  TEXT NOT NULL,
  "createdByRole"  TEXT NOT NULL,
  "assignedToRole" TEXT NOT NULL DEFAULT 'SUPER_ADMIN',
  "resolutionNote" TEXT,
  "resolvedAt"     TIMESTAMPTZ,
  "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "ticketNo")
);

CREATE INDEX IF NOT EXISTS "GrievanceTicket_tenantId_status_priority_idx"
  ON "GrievanceTicket" ("tenantId", "status", "priority", "createdAt" DESC);

CREATE INDEX IF NOT EXISTS "GrievanceTicket_tenantId_creator_idx"
  ON "GrievanceTicket" ("tenantId", "createdByEmail");

ALTER TABLE "GrievanceTicket" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "GrievanceTicket" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON "GrievanceTicket";
CREATE POLICY tenant_isolation_policy ON "GrievanceTicket"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."GrievanceTicket" TO ckmos_app_runtime;
  END IF;
END $$;
