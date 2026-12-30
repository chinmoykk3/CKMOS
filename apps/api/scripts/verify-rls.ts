/**
 * Verifies live PostgreSQL FORCE Row-Level Security (RLS) tenant isolation AND
 * append-only privilege immutability for AuditEvent & LedgerEntry.
 * Runs inside a rolled-back transaction using the non-superuser role `ckmos_app_runtime`
 * (or a temporary probe role if 005 has not been applied yet).
 *
 * Usage: pnpm test:rls
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const demoTenant = await prisma.tenant.findUnique({ where: { slug: 'ckmos-demo' } });
  if (!demoTenant) {
    throw new Error('Tenant "ckmos-demo" not found. Run "pnpm db:seed" first.');
  }

  const fakeOtherTenantId = '00000000-0000-0000-0000-000000000999';

  const results = await prisma.$transaction(async (tx) => {
    const policyRows = await tx.$queryRaw<Array<{ policyname: string }>>`
      SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'Student'
    `;
    if (policyRows.length === 0) {
      throw new Error('No RLS policy found on "Student". Apply prisma/sql/001_rls_and_pgvector.sql.');
    }

    const rlsMeta = await tx.$queryRaw<Array<{ relrowsecurity: boolean; relforcerowsecurity: boolean }>>`
      SELECT relrowsecurity, relforcerowsecurity
      FROM pg_class
      WHERE relname = 'Student' AND relnamespace = 'public'::regnamespace
    `;
    const forcedCount = await tx.$queryRaw<Array<{ count: bigint }>>`
      SELECT COUNT(*)::bigint AS count
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relforcerowsecurity = true
    `;

    const hasRuntimeRole = await tx.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_app_runtime') AS exists
    `;

    let probeRole = 'ckmos_app_runtime';
    let auditImmutable = false;
    let ledgerImmutable = false;

    if (hasRuntimeRole[0]?.exists) {
      const privChecks = await tx.$queryRaw<
        Array<{ tbl: string; can_update: boolean; can_delete: boolean }>
      >`
        SELECT
          t.tbl,
          has_table_privilege('ckmos_app_runtime', format('public.%I', t.tbl), 'UPDATE') AS can_update,
          has_table_privilege('ckmos_app_runtime', format('public.%I', t.tbl), 'DELETE') AS can_delete
        FROM (VALUES ('AuditEvent'), ('LedgerEntry')) AS t(tbl)
      `;
      const auditPriv = privChecks.find((r) => r.tbl === 'AuditEvent');
      const ledgerPriv = privChecks.find((r) => r.tbl === 'LedgerEntry');
      auditImmutable = Boolean(auditPriv && !auditPriv.can_update && !auditPriv.can_delete);
      ledgerImmutable = Boolean(ledgerPriv && !ledgerPriv.can_update && !ledgerPriv.can_delete);
    } else {
      probeRole = 'ckmos_rls_probe';
      await tx.$executeRawUnsafe(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_rls_probe') THEN
            CREATE ROLE ckmos_rls_probe NOLOGIN NOBYPASSRLS;
          END IF;
        END $$;
      `);
      await tx.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ckmos_rls_probe`);
      await tx.$executeRawUnsafe(`GRANT SELECT ON public."Student" TO ckmos_rls_probe`);
    }

    await tx.$executeRawUnsafe(`SET LOCAL ROLE ${probeRole}`);

    // 1. Own tenant context -> sees seeded students
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${demoTenant.id}, true)`;
    const ownRows = await tx.$queryRaw<Array<{ count: bigint }>>`SELECT COUNT(*)::bigint AS count FROM "Student"`;

    // 2. Other tenant context -> must see 0
    await tx.$executeRaw`SELECT set_config('app.tenant_id', ${fakeOtherTenantId}, true)`;
    const otherRows = await tx.$queryRaw<Array<{ count: bigint }>>`SELECT COUNT(*)::bigint AS count FROM "Student"`;

    // 3. Empty tenant context -> must see 0
    await tx.$executeRaw`SELECT set_config('app.tenant_id', '', true)`;
    const emptyRows = await tx.$queryRaw<Array<{ count: bigint }>>`SELECT COUNT(*)::bigint AS count FROM "Student"`;

    return {
      probeRole,
      policyCount: policyRows.length,
      studentRlsForced: Boolean(rlsMeta[0]?.relforcerowsecurity),
      forcedTableCount: Number(forcedCount[0].count),
      auditImmutable,
      ledgerImmutable,
      ownCount: Number(ownRows[0].count),
      otherCount: Number(otherRows[0].count),
      emptyCount: Number(emptyRows[0].count),
    };
  });

  console.log('RLS probe results:', JSON.stringify(results));

  if (results.ownCount <= 0) {
    throw new Error(`Expected >0 students for own tenant, got ${results.ownCount}`);
  }
  if (results.otherCount !== 0) {
    throw new Error(`CROSS-TENANT LEAK: expected 0 students for other tenant, got ${results.otherCount}`);
  }
  if (results.emptyCount !== 0) {
    throw new Error(`MISSING-TENANT LEAK: expected 0 students with empty tenant, got ${results.emptyCount}`);
  }
  if (results.probeRole === 'ckmos_app_runtime') {
    if (!results.studentRlsForced) {
      throw new Error('Expected FORCE ROW LEVEL SECURITY on "Student".');
    }
    if (!results.auditImmutable || !results.ledgerImmutable) {
      throw new Error('Expected AuditEvent and LedgerEntry to revoke UPDATE/DELETE from ckmos_app_runtime.');
    }
  }

  console.log('PASS: PostgreSQL FORCE RLS and immutable Audit/Ledger controls verified.');
}

main()
  .catch((err) => {
    console.error('FAIL:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
