-- CKMOS Alumni & Placements Module Tables (with FORCE RLS)
-- Employer recruitment drives and student applications/offers using integer-paise annual CTC.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "PlacementDrive" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"        TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "driveCode"       TEXT NOT NULL,
  "companyName"     TEXT NOT NULL,
  "roleTitle"       TEXT NOT NULL,
  "location"        TEXT NOT NULL DEFAULT 'On-site',
  "packagePaise"    BIGINT NOT NULL DEFAULT 0 CHECK ("packagePaise" >= 0),
  "eligibleDepts"   TEXT[] NOT NULL DEFAULT '{}',
  "driveDate"       DATE NOT NULL,
  "status"          TEXT NOT NULL DEFAULT 'OPEN', -- OPEN | CLOSED | COMPLETED
  "createdAt"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "driveCode")
);

CREATE INDEX IF NOT EXISTS "PlacementDrive_tenantId_status_date_idx"
  ON "PlacementDrive" ("tenantId", "status", "driveDate");

CREATE TABLE IF NOT EXISTS "PlacementApplication" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"     TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "driveId"      TEXT NOT NULL REFERENCES "PlacementDrive"("id") ON DELETE CASCADE,
  "studentEmail" TEXT NOT NULL,
  "studentName"  TEXT NOT NULL,
  "department"   TEXT,
  "status"       TEXT NOT NULL DEFAULT 'APPLIED', -- APPLIED | SHORTLISTED | OFFERED | REJECTED | ACCEPTED
  "offerPaise"   BIGINT CHECK ("offerPaise" IS NULL OR "offerPaise" >= 0),
  "appliedAt"    TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "driveId", "studentEmail")
);

CREATE INDEX IF NOT EXISTS "PlacementApplication_tenantId_email_idx"
  ON "PlacementApplication" ("tenantId", "studentEmail");

ALTER TABLE "PlacementDrive" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlacementDrive" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "PlacementDrive";
CREATE POLICY tenant_isolation_policy ON "PlacementDrive"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "PlacementApplication" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlacementApplication" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "PlacementApplication";
CREATE POLICY tenant_isolation_policy ON "PlacementApplication"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."PlacementDrive" TO ckmos_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."PlacementApplication" TO ckmos_app_runtime;
  END IF;
END $$;
