# CKMOS Deployment Runbook (Dedicated & Single-Owner Group)

CKMOS uses **one shared core codebase** (never forked per college). Each customer receives a **completely isolated stack** — own API, Web, AI service, PostgreSQL, Redis, object storage, OIDC realm, domain, backups, and secrets.

## 1. Provision a new university (or single-owner group)

1. Copy `.env.prod.example` to a secure `.env.prod` outside Git.
2. Generate unique secrets per customer:
   - `POSTGRES_PASSWORD`
   - `WEBHOOK_SECRET_KEY` (AES-256-GCM key for stored webhook signing secrets)
   - `AI_INTERNAL_API_KEY` (shared strictly between `api` and internal `ai-service`)
3. Set `DEFAULT_TENANT_SLUG`, `APP_BASE_URL`, `NEXT_PUBLIC_API_BASE_URL`, and `OIDC_ISSUER_URL`.
4. Start the isolated stack:
   ```bash
   docker compose -f infra/docker/compose.prod.yml --env-file .env.prod up -d --build
   ```
5. Run schema migrations and apply all RLS + `pgvector` + module SQL supplements:
   ```bash
   docker compose -f infra/docker/compose.prod.yml --env-file .env.prod exec api \
     pnpm --filter @ckmos/api exec prisma db push
   # Apply in order against PostgreSQL:
   #   apps/api/prisma/sql/001_rls_and_pgvector.sql
   #   apps/api/prisma/sql/002_knowledge_rag.sql
   #   apps/api/prisma/sql/003_admissions.sql
   #   apps/api/prisma/sql/004_finance_lifecycle.sql
   #   apps/api/prisma/sql/005_force_rls_app_role.sql
   # Then enable LOGIN with a secret-manager password for ckmos_app_runtime
   # and point runtime API DATABASE_URL at ckmos_app_runtime (non-superuser).
   ```
6. Verify health & observability:
   - `GET https://api.university.edu/api/v1/health` → `{"status":"ok","database":"connected"}`
   - `GET https://api.university.edu/api/v1/metrics` (authenticated `audit:read`) returns Prometheus metrics
   - Confirm `ai-service` is **not** reachable from the public internet.
   - Confirm `AUTH_MODE=oidc` rejects unauthenticated requests (`401`).

## 2. Optional: single-owner multi-university group

When one owner/trust operates multiple universities inside a single isolated stack:
- Create one `Tenant` row per university sharing the same deployment.
- Assign group leadership accounts scoped memberships across only those owned tenants.
- Keep separate customer groups on **separate stacks and databases**.

## 3. Optional: standalone n8n companion (license-safe)

For external app integrations (Slack, Google Sheets, WhatsApp, legacy systems):
- Deploy **standalone n8n** on *that university's own server/account* (do not embed or white-label it inside CKMOS).
- Open CKMOS → **Webhooks** (`/webhooks`), create an HTTPS subscription pointing to that university's n8n webhook URL, and save the one-time `whsec_...` secret.
- Verify the `X-CKMOS-Signature` header (`t=<unix_sec>,v1=<hmac_sha256>`) inside n8n before processing any payload.

## 4. Upgrading all customers safely

1. Tag a release commit on `main` only after GitHub Actions CI passes.
2. Back up PostgreSQL (snapshot + WAL/PITR) before applying schema changes.
3. Roll out to one pilot/staging university first.
4. Upgrade remaining dedicated deployments using the **same container tag** and per-customer `.env.prod`.

## 5. Backups & restore drill (mandatory before go-live)

- Schedule encrypted daily PostgreSQL backups + WAL archiving (target **RPO ≤ 15 min**, **RTO ≤ 2 hr**).
- Rehearse a full restore into a clean database before onboarding real student data.
- Never load unmasked production student records into developer laptops.
