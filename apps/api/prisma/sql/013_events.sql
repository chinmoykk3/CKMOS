-- CKMOS Campus Events & Academic Calendar Tables (with FORCE RLS)
-- Supports holidays, exam dates, seminars, fests, deadlines, and student/staff RSVPs.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "CampusEvent" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"       TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "title"          TEXT NOT NULL,
  "description"    TEXT,
  "eventType"      TEXT NOT NULL DEFAULT 'SEMINAR', -- HOLIDAY | EXAM | SEMINAR | FEST | DEADLINE | MEETING
  "departmentCode" TEXT, -- NULL means campus-wide
  "location"       TEXT NOT NULL DEFAULT 'Campus Auditorium',
  "startDate"      DATE NOT NULL,
  "endDate"        DATE NOT NULL,
  "capacity"       INTEGER CHECK ("capacity" IS NULL OR "capacity" >= 1),
  "status"         TEXT NOT NULL DEFAULT 'SCHEDULED', -- SCHEDULED | CANCELLED
  "createdByEmail" TEXT NOT NULL,
  "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "CampusEvent_tenantId_startDate_idx"
  ON "CampusEvent" ("tenantId", "startDate" ASC);

CREATE TABLE IF NOT EXISTS "EventRsvp" (
  "id"        TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"  TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "eventId"   TEXT NOT NULL REFERENCES "CampusEvent"("id") ON DELETE CASCADE,
  "userEmail" TEXT NOT NULL,
  "userName"  TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "eventId", "userEmail")
);

ALTER TABLE "CampusEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CampusEvent" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "CampusEvent";
CREATE POLICY tenant_isolation_policy ON "CampusEvent"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "EventRsvp" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EventRsvp" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "EventRsvp";
CREATE POLICY tenant_isolation_policy ON "EventRsvp"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."CampusEvent" TO ckmos_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."EventRsvp" TO ckmos_app_runtime;
  END IF;
END $$;
