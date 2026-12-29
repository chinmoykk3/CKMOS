# ADR-002: Dedicated & Single-Owner Group Tenancy with RLS

- **Status:** Accepted
- **Date:** 2026-12-29

## Context
CKMOS is sold as **isolated, dedicated deployments per university** (zero interconnection across unrelated customers), while also supporting **multiple universities under a single owner/trust**. Forking the codebase per college would make bug fixes and security upgrades unmaintainable.

## Decision
- Maintain **one shared core codebase** configured via institution settings, branding, feature flags, and versioned workflows — **never fork per college**.
- Deploy a completely isolated stack (API, Web, PostgreSQL, Redis, object storage, OIDC, backups) per university or per single-owner university group.
- Keep `tenantId` on every tenant-owned model with composite indexes leading with `tenantId`.
- Enforce **PostgreSQL Row-Level Security (RLS)** via raw SQL migration (`prisma/sql/001_rls_and_pgvector.sql`) and `PrismaService.withTenant()` (`SELECT set_config('app.tenant_id', ..., true)`).

## Consequences
- Zero cross-customer blast radius.
- Single-owner groups can switch institutions and roll up metrics cleanly within one isolated stack.
- Prisma does not natively generate RLS policies or `pgvector` indexes, so those remain managed in explicit raw SQL files.
