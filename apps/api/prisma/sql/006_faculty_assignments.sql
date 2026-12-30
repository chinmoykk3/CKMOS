-- CKMOS Faculty Subject Assignments Table (with FORCE RLS)
-- Maps StaffProfile -> CourseOffering so faculty only view/manage assigned subjects & attendance,
-- while HODs view all faculty, subjects, and attendance within their own department.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "FacultyAssignment" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"         TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "staffId"          TEXT NOT NULL REFERENCES "StaffProfile"("id") ON DELETE CASCADE,
  "courseOfferingId" TEXT NOT NULL REFERENCES "CourseOffering"("id") ON DELETE CASCADE,
  "assignedById"     TEXT,
  "createdAt"        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "staffId", "courseOfferingId")
);

CREATE INDEX IF NOT EXISTS "FacultyAssignment_tenantId_staffId_idx"
  ON "FacultyAssignment" ("tenantId", "staffId");

CREATE INDEX IF NOT EXISTS "FacultyAssignment_tenantId_offeringId_idx"
  ON "FacultyAssignment" ("tenantId", "courseOfferingId");

-- Enforce FORCE RLS matching 005_force_rls_app_role.sql
ALTER TABLE "FacultyAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "FacultyAssignment" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON "FacultyAssignment";
CREATE POLICY tenant_isolation_policy ON "FacultyAssignment"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

-- Grant privileges to non-superuser runtime role if present
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."FacultyAssignment" TO ckmos_app_runtime;
  END IF;
END $$;

-- Seed initial realistic assignments from existing TimetableSlot facultyName matches (idempotent)
INSERT INTO "FacultyAssignment" ("tenantId", "staffId", "courseOfferingId")
SELECT DISTINCT ts."tenantId", sp."id", ts."courseOfferingId"
FROM "TimetableSlot" ts
JOIN "StaffProfile" sp
  ON sp."tenantId" = ts."tenantId"
 AND lower(sp."fullName") = lower(ts."facultyName")
ON CONFLICT ("tenantId", "staffId", "courseOfferingId") DO NOTHING;
