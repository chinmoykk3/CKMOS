/**
 * Verifies live PostgreSQL Row-Level Security (RLS) tenant isolation on Student rows.
 * Runs inside a rolled-back transaction using a temporary non-superuser role, leaving zero test artifacts.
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
    // Check policies are installed on Student
    const policyRows = await tx.$queryRaw<Array<{ policyname: string }>>`
      SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'Student'
    `;
    if (policyRows.length === 0) {
      throw new Error('No RLS policy found on "Student". Apply prisma/sql/001_rls_and_pgvector.sql.');
    }

    // Create a temporary NOLOGIN non-superuser role to exercise RLS enforcement
    await tx.$executeRawUnsafe(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ckmos_rls_probe') THEN
          CREATE ROLE ckmos_rls_probe NOLOGIN NOBYPASSRLS;
        END IF;
      END $$;
    `);
    await tx.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ckmos_rls_probe`);
    await tx.$executeRawUnsafe(`GRANT SELECT ON public."Student" TO ckmos_rls_probe`);
    await tx.$executeRawUnsafe(`SET LOCAL ROLE ckmos_rls_probe`);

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
      policyCount: policyRows.length,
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

  console.log('PASS: PostgreSQL RLS enforces strict tenant isolation.');
}

main()
  .catch((err) => {
    console.error('FAIL:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
