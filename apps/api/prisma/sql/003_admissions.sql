-- CKMOS Admissions Application Table (with Row-Level Security)
-- Apply directly to PostgreSQL 16 after 002_knowledge_rag.sql.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "AdmissionApplication" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"         TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "applicationNo"    TEXT NOT NULL,
  "applicantName"    TEXT NOT NULL,
  "applicantEmail"   TEXT NOT NULL,
  "departmentCode"   TEXT NOT NULL,
  "programmeCode"    TEXT NOT NULL,
  "status"           TEXT NOT NULL DEFAULT 'SUBMITTED',
  "submittedDocs"    TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "missingDocs"      TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "reviewerNote"     TEXT,
  "reviewedById"     TEXT,
  "reviewedAt"       TIMESTAMPTZ,
  "createdAt"        TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "applicationNo")
);

CREATE INDEX IF NOT EXISTS "AdmissionApplication_tenantId_status_idx"
  ON "AdmissionApplication" ("tenantId", "status", "createdAt" DESC);

ALTER TABLE "AdmissionApplication" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON "AdmissionApplication";
CREATE POLICY tenant_isolation_policy ON "AdmissionApplication"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
