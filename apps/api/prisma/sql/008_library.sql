-- CKMOS Library Module Tables (with FORCE RLS)
-- Catalog books and circulation loans with integer-paise overdue fines (no floating-point money).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "LibraryBook" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"        TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "isbn"            TEXT NOT NULL,
  "title"           TEXT NOT NULL,
  "author"          TEXT NOT NULL,
  "category"        TEXT NOT NULL DEFAULT 'GENERAL',
  "shelfCode"       TEXT,
  "totalCopies"     INTEGER NOT NULL DEFAULT 1 CHECK ("totalCopies" >= 1),
  "availableCopies" INTEGER NOT NULL DEFAULT 1 CHECK ("availableCopies" >= 0),
  "createdAt"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "isbn")
);

CREATE INDEX IF NOT EXISTS "LibraryBook_tenantId_title_idx"
  ON "LibraryBook" ("tenantId", "category", "title");

CREATE TABLE IF NOT EXISTS "LibraryLoan" (
  "id"            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"      TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "bookId"        TEXT NOT NULL REFERENCES "LibraryBook"("id") ON DELETE RESTRICT,
  "borrowerEmail" TEXT NOT NULL,
  "borrowerName"  TEXT NOT NULL,
  "borrowerRef"   TEXT,
  "status"        TEXT NOT NULL DEFAULT 'ISSUED', -- ISSUED | RETURNED
  "issuedAt"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  "dueDate"       DATE NOT NULL,
  "returnedAt"    TIMESTAMPTZ,
  "finePaise"     BIGINT NOT NULL DEFAULT 0 CHECK ("finePaise" >= 0),
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "LibraryLoan_tenantId_status_dueDate_idx"
  ON "LibraryLoan" ("tenantId", "status", "dueDate");

CREATE INDEX IF NOT EXISTS "LibraryLoan_tenantId_borrower_idx"
  ON "LibraryLoan" ("tenantId", "borrowerEmail");

ALTER TABLE "LibraryBook" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LibraryBook" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "LibraryBook";
CREATE POLICY tenant_isolation_policy ON "LibraryBook"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

ALTER TABLE "LibraryLoan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LibraryLoan" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation_policy ON "LibraryLoan";
CREATE POLICY tenant_isolation_policy ON "LibraryLoan"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."LibraryBook" TO ckmos_app_runtime;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public."LibraryLoan" TO ckmos_app_runtime;
  END IF;
END $$;
