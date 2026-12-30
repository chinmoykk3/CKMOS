-- CKMOS Knowledge RAG Tables (pgvector + Row-Level Security)
-- Apply directly to PostgreSQL 16 (pgvector/pgvector:pg16) after 001_rls_and_pgvector.sql.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

CREATE TABLE IF NOT EXISTS "KnowledgeSource" (
  "id"              TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"        TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "title"           TEXT NOT NULL,
  "category"        TEXT NOT NULL DEFAULT 'POLICY',
  "confidentiality" TEXT NOT NULL DEFAULT 'internal',
  "allowedRoles"    TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "content"         TEXT NOT NULL,
  "createdById"     TEXT,
  "createdAt"       TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt"       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "KnowledgeSource_tenantId_createdAt_idx"
  ON "KnowledgeSource" ("tenantId", "createdAt" DESC);

CREATE TABLE IF NOT EXISTS "KnowledgeChunk" (
  "id"          TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "tenantId"    TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE,
  "sourceId"    TEXT NOT NULL REFERENCES "KnowledgeSource"("id") ON DELETE CASCADE,
  "chunkIndex"  INT NOT NULL,
  "content"     TEXT NOT NULL,
  "embedding"   vector(64) NOT NULL,
  "createdAt"   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "KnowledgeChunk_tenantId_sourceId_idx"
  ON "KnowledgeChunk" ("tenantId", "sourceId");

-- Enable Row-Level Security matching 001_rls_and_pgvector.sql
ALTER TABLE "KnowledgeSource" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "KnowledgeChunk" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_policy ON "KnowledgeSource";
CREATE POLICY tenant_isolation_policy ON "KnowledgeSource"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));

DROP POLICY IF EXISTS tenant_isolation_policy ON "KnowledgeChunk";
CREATE POLICY tenant_isolation_policy ON "KnowledgeChunk"
  USING ("tenantId" = current_setting('app.tenant_id', true))
  WITH CHECK ("tenantId" = current_setting('app.tenant_id', true));
