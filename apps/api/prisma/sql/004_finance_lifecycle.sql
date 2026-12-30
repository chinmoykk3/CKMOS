-- CKMOS Finance Lifecycle Tables: Concession, Refund, ReconciliationBatch (with RLS)
-- Monetary values stored strictly as BIGINT minor units (paise). Never use floating-point money.
-- Apply after 003_admissions.sql.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS "Concession" (
  "id"            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"      TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "invoiceId"     TEXT NOT NULL REFERENCES "FeeInvoice"("id") ON DELETE RESTRICT,
  "studentId"     TEXT NOT NULL REFERENCES "Student"("id") ON DELETE RESTRICT,
  "reason"        TEXT NOT NULL,
  "amountPaise"   BIGINT NOT NULL CHECK ("amountPaise" > 0),
  "currency"      TEXT NOT NULL DEFAULT 'INR',
  "status"        TEXT NOT NULL DEFAULT 'APPLIED',
  "approvedById"  TEXT,
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "Concession_tenantId_invoiceId_idx"
  ON "Concession" ("tenantId", "invoiceId");

CREATE TABLE IF NOT EXISTS "Refund" (
  "id"            TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"      TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "invoiceId"     TEXT NOT NULL REFERENCES "FeeInvoice"("id") ON DELETE RESTRICT,
  "studentId"     TEXT NOT NULL REFERENCES "Student"("id") ON DELETE RESTRICT,
  "reason"        TEXT NOT NULL,
  "amountPaise"   BIGINT NOT NULL CHECK ("amountPaise" > 0),
  "currency"      TEXT NOT NULL DEFAULT 'INR',
  "status"        TEXT NOT NULL DEFAULT 'PENDING_APPROVAL',
  "requestedById" TEXT,
  "approvedById"  TEXT,
  "approvedAt"    TIMESTAMPTZ,
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "Refund_tenantId_status_idx"
  ON "Refund" ("tenantId", "status", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS "ReconciliationBatch" (
  "id"             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"       TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "batchCode"      TEXT NOT NULL,
  "windowStart"    DATE NOT NULL,
  "windowEnd"      DATE NOT NULL,
  "expectedPaise"  BIGINT NOT NULL CHECK ("expectedPaise" >= 0),
  "settledPaise"   BIGINT NOT NULL CHECK ("settledPaise" >= 0),
  "variancePaise"  BIGINT NOT NULL,
  "status"         TEXT NOT NULL,
  "paymentCount"   INT NOT NULL DEFAULT 0,
  "currency"       TEXT NOT NULL DEFAULT 'INR',
  "createdById"    TEXT,
  "createdAt"      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE ("tenantId", "batchCode")
);

CREATE INDEX IF NOT EXISTS "ReconciliationBatch_tenantId_createdAt_idx"
  ON "ReconciliationBatch" ("tenantId", "createdAt" DESC);

ALTER TABLE "Concession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Refund" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ReconciliationBatch" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON "Concession";
CREATE POLICY tenant_isolation_policy ON "Concession"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS tenant_isolation_policy ON "Refund";
CREATE POLICY tenant_isolation_policy ON "Refund"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS tenant_isolation_policy ON "ReconciliationBatch";
CREATE POLICY tenant_isolation_policy ON "ReconciliationBatch"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
