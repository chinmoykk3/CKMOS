-- CKMOS LMS Assignments & Student Submissions Tables (with FORCE RLS)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "Assignment" (
  "id"               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"         TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "courseOfferingId" TEXT NOT NULL REFERENCES "CourseOffering"("id") ON DELETE RESTRICT,
  "title"            TEXT NOT NULL,
  "instructions"     TEXT NOT NULL,
  "dueDate"          DATE NOT NULL,
  "maxMarks"         INTEGER NOT NULL DEFAULT 100 CHECK ("maxMarks" >= 1 AND "maxMarks" <= 1000),
  "createdByEmail"   TEXT NOT NULL,
  "createdByName"    TEXT NOT NULL,
  "createdAt"        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "Assignment_tenantId_dueDate_idx"
  ON "Assignment" ("tenantId", "dueDate" ASC);

CREATE TABLE IF NOT EXISTS "AssignmentSubmission" (
  "id"            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"      TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "assignmentId"  TEXT NOT NULL REFERENCES "Assignment"("id") ON DELETE CASCADE,
  "studentEmail"  TEXT NOT NULL,
  "studentName"   TEXT NOT NULL,
  "content"       TEXT NOT NULL,
  "attachmentUrl" TEXT,
  "status"        TEXT NOT NULL DEFAULT 'SUBMITTED', -- SUBMITTED | LATE | GRADED
  "marksAwarded"  INTEGER CHECK ("marksAwarded" IS NULL OR "marksAwarded" >= 0),
  "feedback"      TEXT,
  "submittedAt"   TIMESTAMPTZ NOT NULL DEFAULT now(),
  "gradedAt"      TIMESTAMPTZ,
  UNIQUE ("tenantId", "assignmentId", "studentEmail")
);

CREATE INDEX IF NOT EXISTS "AssignmentSubmission_tenantId_email_idx"
  ON "AssignmentSubmission" ("tenantId", "studentEmail");

ALTER TABLE "Assignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Assignment" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "Assignment";
CREATE POLICY tenant_isolation_policy ON "Assignment"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "AssignmentSubmission" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AssignmentSubmission" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "AssignmentSubmission";
CREATE POLICY tenant_isolation_policy ON "AssignmentSubmission"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."Assignment" TO ckmos_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."AssignmentSubmission" TO ckmos_app_runtime;
  END IF;
END $$;
