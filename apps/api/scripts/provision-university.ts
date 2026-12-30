/**
 * Idempotent university / campus tenant provisioning CLI (dry-run by default).
 * Supports both dedicated single-university deployments and single-owner multi-university groups.
 *
 * Example (dry-run):
 *   pnpm tenant:provision -- --slug st-xaviers --name "St. Xaviers University" --domain erp.stxaviers.edu
 * Example (apply):
 *   pnpm tenant:provision -- --slug st-xaviers --name "St. Xaviers University" --domain erp.stxaviers.edu --currency INR --timezone Asia/Kolkata --attendance-threshold 75 --departments "CSE:Computer Science,ECE:Electronics,MBA:Management" --apply
 */
import { PrismaClient } from '@prisma/client';

const STANDARD_ROLES = [
  'PLATFORM_OPERATOR',
  'SUPER_ADMIN',
  'REGISTRAR',
  'HOD',
  'FACULTY',
  'EXAM_CONTROLLER',
  'FINANCE_OFFICER',
  'ADMISSION_OFFICER',
  'STUDENT',
  'GUARDIAN',
  'AUDITOR',
] as const;

function parseArgs(argv: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      out[key] = true;
    } else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

function parseDepartments(raw: string): Array<{ code: string; name: string }> {
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const [code, ...nameParts] = item.split(':');
      const cleanCode = code.trim().toUpperCase();
      const cleanName = nameParts.join(':').trim() || cleanCode;
      return { code: cleanCode, name: cleanName };
    })
    .filter((d) => /^[A-Z0-9_-]{2,16}$/.test(d.code));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const slug = String(args.slug || '').trim().toLowerCase();
  const name = String(args.name || '').trim();
  const domain = String(args.domain || `${slug || 'campus'}.localhost`).trim().toLowerCase();
  const currency = String(args.currency || 'INR').trim().toUpperCase();
  const timezone = String(args.timezone || 'Asia/Kolkata').trim();
  const threshold = Number(args['attendance-threshold'] || '75');
  const departments = parseDepartments(String(args.departments || 'CSE:Computer Science,ECE:Electronics,ME:Mechanical'));
  const apply = Boolean(args.apply);

  if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(slug) || !name) {
    console.error('Usage: pnpm tenant:provision -- --slug <slug> --name "<University Name>" [--domain host] [--currency INR] [--timezone Asia/Kolkata] [--attendance-threshold 75] [--departments "CSE:Computer Science"] [--apply]');
    process.exit(1);
  }
  if (!Number.isInteger(threshold) || threshold < 50 || threshold > 95) {
    throw new Error(`Invalid attendance threshold "${threshold}" (expected integer 50..95).`);
  }

  const plan = {
    mode: apply ? 'APPLY' : 'DRY_RUN',
    tenant: { slug, name, domain },
    settings: { currency, timezone, attendanceThresholdPct: threshold },
    campus: { code: 'MAIN', name: `${name} Main Campus` },
    departments,
    roles: [...STANDARD_ROLES],
  };

  if (!apply) {
    console.log(JSON.stringify(plan, null, 2));
    console.log('\nDry-run only. Pass --apply to write this university tenant to PostgreSQL.');
    return;
  }

  const prisma = new PrismaClient();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const tenant = await tx.tenant.upsert({
        where: { slug },
        update: { name, isActive: true },
        create: { slug, name, isActive: true },
      });

      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${tenant.id}, true)`;

      await tx.tenantDomain.upsert({
        where: { hostname: domain },
        update: { tenantId: tenant.id, isPrimary: true },
        create: { tenantId: tenant.id, hostname: domain, isPrimary: true, isVerified: false },
      });

      await tx.institutionSettings.upsert({
        where: { tenantId: tenant.id },
        update: { currency, timezone, attendanceThresholdPct: threshold },
        create: { tenantId: tenant.id, currency, timezone, attendanceThresholdPct: threshold },
      });

      const campus = await tx.campus.upsert({
        where: { tenantId_code: { tenantId: tenant.id, code: 'MAIN' } },
        update: { name: `${name} Main Campus` },
        create: { tenantId: tenant.id, code: 'MAIN', name: `${name} Main Campus` },
      });

      for (const roleCode of STANDARD_ROLES) {
        await tx.role.upsert({
          where: { tenantId_code: { tenantId: tenant.id, code: roleCode } },
          update: {},
          create: {
            tenantId: tenant.id,
            code: roleCode,
            name: roleCode.replace(/_/g, ' '),
            isSystem: true,
          },
        });
      }

      for (const dept of departments) {
        await tx.department.upsert({
          where: { tenantId_code: { tenantId: tenant.id, code: dept.code } },
          update: { name: dept.name },
          create: { tenantId: tenant.id, campusId: campus.id, code: dept.code, name: dept.name },
        });
      }

      await tx.auditEvent.create({
        data: {
          tenantId: tenant.id,
          action: 'TENANT_PROVISIONED',
          entityType: 'Tenant',
          entityId: tenant.id,
          metadata: { slug, domain, currency, timezone, threshold, departmentCount: departments.length },
        },
      });

      return { tenantId: tenant.id, slug: tenant.slug, domain, departmentsCreated: departments.length };
    });

    console.log(JSON.stringify({ status: 'PROVISIONED', ...result }, null, 2));
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
