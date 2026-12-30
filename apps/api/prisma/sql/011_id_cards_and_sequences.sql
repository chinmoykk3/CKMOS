-- CKMOS Automatic ID Allotment Sequences & Digital ID Cards (with FORCE RLS)
-- Guarantees collision-free sequential IDs for Students, Faculty, HODs, and ID Cards per tenant.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "IdSequence" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"  TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "scopeKey"  TEXT NOT NULL, -- e.g. STU:26:CSE | FAC:26:CSE | HOD:26:CSE | IDC:26:STUDENT
  "lastValue" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "scopeKey")
);

CREATE TABLE IF NOT EXISTS "IdCard" (
  "id"                     TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"               TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "cardNumber"             TEXT NOT NULL,
  "holderType"             TEXT NOT NULL, -- STUDENT | FACULTY | HOD | ADMIN
  "holderId"               TEXT NOT NULL,
  "holderCode"             TEXT NOT NULL, -- registrationNumber or employeeCode
  "holderName"             TEXT NOT NULL,
  "holderEmail"            TEXT NOT NULL,
  "departmentCode"         TEXT NOT NULL,
  "designationOrProgramme" TEXT NOT NULL,
  "status"                 TEXT NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | REPLACED | REVOKED
  "issuedAt"               TIMESTAMPTZ NOT NULL DEFAULT now(),
  "validUntil"             DATE NOT NULL,
  "issuedById"             TEXT,
  UNIQUE ("tenantId", "cardNumber")
);

CREATE INDEX IF NOT EXISTS "IdCard_tenantId_holder_idx"
  ON "IdCard" ("tenantId", "holderType", "holderId", "status");

CREATE INDEX IF NOT EXISTS "IdCard_tenantId_email_idx"
  ON "IdCard" ("tenantId", "holderEmail");

ALTER TABLE "IdSequence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IdSequence" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "IdSequence";
CREATE POLICY tenant_isolation_policy ON "IdSequence"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "IdCard" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "IdCard" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "IdCard";
CREATE POLICY tenant_isolation_policy ON "IdCard"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."IdSequence" TO ckmos_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."IdCard" TO ckmos_app_runtime;
  END IF;
END $$;
