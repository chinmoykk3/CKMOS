-- CKMOS Hostel & Transport Module Tables (with FORCE RLS)
-- Integer-paise hostel monthly fees and transport pass fares; strict tenant isolation.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "HostelRoom" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"       TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "blockName"      TEXT NOT NULL,
  "roomNumber"     TEXT NOT NULL,
  "roomType"       TEXT NOT NULL DEFAULT 'DOUBLE', -- SINGLE | DOUBLE | TRIPLE | DORM
  "capacity"       INTEGER NOT NULL DEFAULT 2 CHECK ("capacity" >= 1),
  "occupiedCount"  INTEGER NOT NULL DEFAULT 0 CHECK ("occupiedCount" >= 0),
  "monthlyFeePaise" BIGINT NOT NULL DEFAULT 0 CHECK ("monthlyFeePaise" >= 0),
  "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "blockName", "roomNumber")
);

CREATE TABLE IF NOT EXISTS "HostelAllocation" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"     TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "roomId"       TEXT NOT NULL REFERENCES "HostelRoom"("id") ON DELETE RESTRICT,
  "studentEmail" TEXT NOT NULL,
  "studentName"  TEXT NOT NULL,
  "status"       TEXT NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | VACATED
  "allocatedAt"  TIMESTAMPTZ NOT NULL DEFAULT now(),
  "vacatedAt"    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS "HostelAllocation_tenantId_email_idx"
  ON "HostelAllocation" ("tenantId", "studentEmail");

CREATE TABLE IF NOT EXISTS "TransportRoute" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"       TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "routeCode"      TEXT NOT NULL,
  "name"           TEXT NOT NULL,
  "vehicleNo"      TEXT,
  "driverName"     TEXT,
  "stops"          TEXT[] NOT NULL DEFAULT '{}',
  "capacity"       INTEGER NOT NULL DEFAULT 40 CHECK ("capacity" >= 1),
  "passCount"      INTEGER NOT NULL DEFAULT 0 CHECK ("passCount" >= 0),
  "termFarePaise"  BIGINT NOT NULL DEFAULT 0 CHECK ("termFarePaise" >= 0),
  "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "routeCode")
);

CREATE TABLE IF NOT EXISTS "TransportPass" (
  "id"           TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"     TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "routeId"      TEXT NOT NULL REFERENCES "TransportRoute"("id") ON DELETE RESTRICT,
  "passNo"       TEXT NOT NULL,
  "studentEmail" TEXT NOT NULL,
  "studentName"  TEXT NOT NULL,
  "boardingStop" TEXT NOT NULL,
  "status"       TEXT NOT NULL DEFAULT 'ACTIVE', -- ACTIVE | CANCELLED
  "issuedAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "passNo")
);

CREATE INDEX IF NOT EXISTS "TransportPass_tenantId_email_idx"
  ON "TransportPass" ("tenantId", "studentEmail");

ALTER TABLE "HostelRoom" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HostelRoom" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "HostelRoom";
CREATE POLICY tenant_isolation_policy ON "HostelRoom"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "HostelAllocation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "HostelAllocation" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "HostelAllocation";
CREATE POLICY tenant_isolation_policy ON "HostelAllocation"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "TransportRoute" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TransportRoute" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "TransportRoute";
CREATE POLICY tenant_isolation_policy ON "TransportRoute"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "TransportPass" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TransportPass" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "TransportPass";
CREATE POLICY tenant_isolation_policy ON "TransportPass"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."HostelRoom" TO ckmos_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."HostelAllocation" TO ckmos_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."TransportRoute" TO ckmos_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."TransportPass" TO ckmos_app_runtime;
  END IF;
END $$;
