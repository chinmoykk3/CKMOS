import { Controller, ForbiddenException, Get, Header, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { formatMinorUnits } from '@ckmos/design-tokens';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { TenantService } from '../tenancy/tenant.service';

function csvCell(value: unknown): string {
  const str = String(value ?? '');
  // Guard against spreadsheet formula injection (=, +, -, @)
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  @Get('summary')
  @RequirePermissions('overview:read')
  @Header('Cache-Control', 'private, max-age=30')
  @ApiQuery({ name: 'tenant', required: false })
  async getDepartmentSummary(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    if (actor && actor.roles.length === 1 && actor.roles[0] === 'STUDENT') {
      throw new ForbiddenException({
        code: 'REPORTS_RESTRICTED',
        message: 'Department reports are restricted to faculty and administrators.',
      });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const threshold = tenant.settings?.attendanceThresholdPct ?? 75;
    const currency = tenant.settings?.currency ?? 'INR';

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const departments = await tx.department.findMany({
        where: { tenantId: tenant.id },
        orderBy: { code: 'asc' },
        include: {
          students: {
            where: { status: 'ACTIVE' },
            select: {
              attendancePercent: true,
              invoices: { select: { amountPaise: true, paidPaise: true } },
            },
          },
        },
      });

      return {
        tenantSlug: tenant.slug,
        currency,
        attendanceThresholdPct: threshold,
        generatedAt: new Date().toISOString(),
        departments: departments.map((dept) => {
          const studentCount = dept.students.length;
          let sumAtt = 0;
          let attCount = 0;
          let belowThreshold = 0;
          let billedPaise = 0n;
          let paidPaise = 0n;

          for (const st of dept.students) {
            if (st.attendancePercent !== null) {
              const pct = Number(st.attendancePercent);
              sumAtt += pct;
              attCount += 1;
              if (pct < threshold) belowThreshold += 1;
            }
            for (const inv of st.invoices) {
              billedPaise += inv.amountPaise;
              paidPaise += inv.paidPaise;
            }
          }

          const pendingPaise = billedPaise > paidPaise ? billedPaise - paidPaise : 0n;
          return {
            code: dept.code,
            name: dept.name,
            studentCount,
            avgAttendancePercent: attCount > 0 ? Number((sumAtt / attCount).toFixed(1)) : 0,
            belowThresholdCount: belowThreshold,
            billedPaise: billedPaise.toString(),
            collectedPaise: paidPaise.toString(),
            pendingPaise: pendingPaise.toString(),
            displayCollected: formatMinorUnits(paidPaise, currency),
            displayPending: formatMinorUnits(pendingPaise, currency),
          };
        }),
      };
    });
  }

  @Get('attendance-shortage.csv')
  @RequirePermissions('student:read')
  @ApiQuery({ name: 'tenant', required: false })
  async exportAttendanceShortage(
    @Res() res: Response,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    if (actor && actor.roles.length === 1 && actor.roles[0] === 'STUDENT') {
      throw new ForbiddenException({
        code: 'REPORTS_RESTRICTED',
        message: 'Attendance shortage exports are restricted to faculty and administrators.',
      });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const threshold = tenant.settings?.attendanceThresholdPct ?? 75;

    const students = await this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.student.findMany({
        where: {
          tenantId: tenant.id,
          status: 'ACTIVE',
          attendancePercent: { lt: threshold },
        },
        include: {
          department: { select: { code: true } },
          programme: { select: { code: true } },
        },
        orderBy: [{ attendancePercent: 'asc' }, { registrationNumber: 'asc' }],
        take: 5000,
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'REPORT_EXPORTED',
        entityType: 'Report',
        entityId: 'attendance-shortage.csv',
        metadata: { rowCount: rows.length, thresholdPct: threshold },
        requestId: req.requestId,
      });

      return rows;
    });

    const lines = [
      'registrationNumber,fullName,email,departmentCode,programmeCode,semester,attendancePercent',
      ...students.map((s) =>
        [
          s.registrationNumber,
          s.fullName,
          s.email,
          s.department.code,
          s.programme.code,
          s.semester,
          s.attendancePercent !== null ? Number(s.attendancePercent).toFixed(2) : '',
        ]
          .map(csvCell)
          .join(','),
      ),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ckmos-attendance-shortage.csv"');
    res.status(200).send(lines.join('\n'));
  }

  @Get('fee-overdue.csv')
  @RequirePermissions('finance:read')
  @ApiQuery({ name: 'tenant', required: false })
  async exportOverdueFees(
    @Res() res: Response,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);

    const invoices = await this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.feeInvoice.findMany({
        where: {
          tenantId: tenant.id,
          status: { in: ['OVERDUE', 'PARTIAL', 'ISSUED'] },
        },
        include: {
          student: { select: { registrationNumber: true, fullName: true } },
          feeHead: { select: { code: true } },
        },
        orderBy: { dueDate: 'asc' },
        take: 5000,
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'REPORT_EXPORTED',
        entityType: 'Report',
        entityId: 'fee-overdue.csv',
        metadata: { rowCount: rows.length },
        requestId: req.requestId,
      });

      return rows;
    });

    const lines = [
      'invoiceNo,registrationNumber,studentName,feeHeadCode,dueDate,status,amountPaise,paidPaise,balancePaise,currency',
      ...invoices.map((inv) => {
        const balance = inv.amountPaise > inv.paidPaise ? inv.amountPaise - inv.paidPaise : 0n;
        return [
          inv.invoiceNo,
          inv.student.registrationNumber,
          inv.student.fullName,
          inv.feeHead.code,
          inv.dueDate.toISOString().slice(0, 10),
          inv.status,
          inv.amountPaise.toString(),
          inv.paidPaise.toString(),
          balance.toString(),
          inv.currency,
        ]
          .map(csvCell)
          .join(',');
      }),
    ];

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="ckmos-fee-overdue.csv"');
    res.status(200).send(lines.join('\n'));
  }
}
