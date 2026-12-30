-- CKMOS HR & Payroll Module Tables (with FORCE RLS)
-- Strictly integer-paise BIGINT salary components; no floating-point currency.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "PayrollRun" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"       TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "periodMonth"    TEXT NOT NULL, -- YYYY-MM
  "status"         TEXT NOT NULL DEFAULT 'DRAFT', -- DRAFT | APPROVED | DISBURSED
  "staffCount"     INTEGER NOT NULL DEFAULT 0 CHECK ("staffCount" >= 0),
  "totalNetPaise"  BIGINT NOT NULL DEFAULT 0 CHECK ("totalNetPaise" >= 0),
  "createdById"    TEXT,
  "approvedById"   TEXT,
  "approvedAt"     TIMESTAMPTZ,
  "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "periodMonth")
);

CREATE TABLE IF NOT EXISTS "PayrollSlip" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"        TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "runId"           TEXT NOT NULL REFERENCES "PayrollRun"("id") ON DELETE CASCADE,
  "staffId"         TEXT NOT NULL REFERENCES "StaffProfile"("id") ON DELETE RESTRICT,
  "employeeCode"    TEXT NOT NULL,
  "employeeName"    TEXT NOT NULL,
  "employeeEmail"   TEXT NOT NULL,
  "designation"     TEXT NOT NULL,
  "periodMonth"     TEXT NOT NULL,
  "basicPaise"      BIGINT NOT NULL CHECK ("basicPaise" >= 0),
  "allowancesPaise" BIGINT NOT NULL DEFAULT 0 CHECK ("allowancesPaise" >= 0),
  "deductionsPaise" BIGINT NOT NULL DEFAULT 0 CHECK ("deductionsPaise" >= 0),
  "netPaise"        BIGINT NOT NULL CHECK ("netPaise" >= 0),
  "status"          TEXT NOT NULL DEFAULT 'DRAFT', -- DRAFT | APPROVED | DISBURSED
  "createdAt"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "runId", "staffId")
);

CREATE INDEX IF NOT EXISTS "PayrollSlip_tenantId_email_idx"
  ON "PayrollSlip" ("tenantId", "employeeEmail", "periodMonth" DESC);

ALTER TABLE "PayrollRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PayrollRun" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "PayrollRun";
CREATE POLICY tenant_isolation_policy ON "PayrollRun"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "PayrollSlip" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PayrollSlip" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "PayrollSlip";
CREATE POLICY tenant_isolation_policy ON "PayrollSlip"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."PayrollRun" TO ckmos_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."PayrollSlip" TO ckmos_app_runtime;
  END IF;
END $$;
