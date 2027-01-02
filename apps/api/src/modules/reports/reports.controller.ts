import { Controller, ForbiddenException, Get, Header, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { formatMinorUnits } from '@ckmos/design-tokens';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import { type AuthActor, hasPermission } from '../auth/rbac.policy';
import { getActorDepartmentIds, resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import {
  aggregateFeeDefaulters,
  computeCollectionPercent,
  computeGradeDistribution,
} from './reports.calc';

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

  @Get('analytics')
  @RequirePermissions('overview:read')
  @Header('Cache-Control', 'private, max-age=30')
  @ApiQuery({ name: 'tenant', required: false })
  async getAnalytics(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    if (actor && actor.roles.length === 1 && actor.roles[0] === 'STUDENT') {
      throw new ForbiddenException({
        code: 'REPORTS_RESTRICTED',
        message: 'Analytics reports are restricted to faculty and administrators.',
      });
    }

    const tier = resolveAccessTier(actor);
    const deptIds = getActorDepartmentIds(actor);
    const canSeeFinance = !actor || hasPermission(actor, 'finance:read');
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const threshold = tenant.settings?.attendanceThresholdPct ?? 75;
    const currency = tenant.settings?.currency ?? 'INR';
    const deptFilter =
      (tier === 'hod' || tier === 'faculty') && deptIds.length > 0
        ? { id: { in: deptIds } }
        : {};
    const studentDeptFilter =
      (tier === 'hod' || tier === 'faculty') && deptIds.length > 0
        ? { departmentId: { in: deptIds } }
        : {};

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [departments, shortageRows, marksRows, unpaidInvoices] = await Promise.all([
        tx.department.findMany({
          where: { tenantId: tenant.id, ...deptFilter },
          orderBy: { code: 'asc' },
          include: {
            students: {
              where: { status: 'ACTIVE' },
              select: {
                attendancePercent: true,
                invoices: canSeeFinance
                  ? { select: { amountPaise: true, paidPaise: true, status: true } }
                  : false,
              },
            },
          },
        }),
        tx.student.findMany({
          where: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            attendancePercent: { lt: threshold },
            ...studentDeptFilter,
          },
          include: {
            department: { select: { code: true } },
            programme: { select: { code: true } },
          },
          orderBy: [{ attendancePercent: 'asc' }, { registrationNumber: 'asc' }],
          take: 20,
        }),
        tx.marksEntry.findMany({
          where: {
            tenantId: tenant.id,
            ...(studentDeptFilter.departmentId
              ? { student: { departmentId: studentDeptFilter.departmentId } }
              : {}),
          },
          select: { letterGrade: true },
          take: 5000,
        }),
        canSeeFinance
          ? tx.feeInvoice.findMany({
              where: {
                tenantId: tenant.id,
                status: { in: ['OVERDUE', 'PARTIAL', 'ISSUED'] },
              },
              include: {
                student: {
                  select: {
                    id: true,
                    registrationNumber: true,
                    fullName: true,
                    department: { select: { code: true } },
                  },
                },
              },
              take: 5000,
            })
          : Promise.resolve([]),
      ]);

      let activeStudents = 0;
      let sumAtt = 0;
      let attCount = 0;
      let shortageCount = 0;
      let totalBilled = 0n;
      let totalCollected = 0n;
      let overdueInvoiceCount = 0;

      const departmentBars = departments.map((dept) => {
        let dSumAtt = 0;
        let dAttCount = 0;
        let dBelow = 0;
        let dBilled = 0n;
        let dPaid = 0n;
        for (const st of dept.students) {
          activeStudents += 1;
          if (st.attendancePercent !== null) {
            const pct = Number(st.attendancePercent);
            dSumAtt += pct;
            dAttCount += 1;
            sumAtt += pct;
            attCount += 1;
            if (pct < threshold) {
              dBelow += 1;
              shortageCount += 1;
            }
          }
          if (Array.isArray(st.invoices)) {
            for (const inv of st.invoices) {
              dBilled += inv.amountPaise;
              dPaid += inv.paidPaise;
              totalBilled += inv.amountPaise;
              totalCollected += inv.paidPaise;
              if (inv.status === 'OVERDUE') overdueInvoiceCount += 1;
            }
          }
        }
        return {
          code: dept.code,
          name: dept.name,
          studentCount: dept.students.length,
          avgAttendancePercent: dAttCount > 0 ? Number((dSumAtt / dAttCount).toFixed(1)) : 0,
          belowThresholdCount: dBelow,
          collectionPercent: canSeeFinance ? computeCollectionPercent(dBilled, dPaid) : null,
        };
      });

      const totalPending = totalBilled > totalCollected ? totalBilled - totalCollected : 0n;
      const feeDefaulters = canSeeFinance
        ? aggregateFeeDefaulters(
            unpaidInvoices.map((inv) => ({
              studentId: inv.student.id,
              registrationNumber: inv.student.registrationNumber,
              fullName: inv.student.fullName,
              departmentCode: inv.student.department.code,
              status: inv.status,
              amountPaise: inv.amountPaise,
              paidPaise: inv.paidPaise,
            })),
            20,
          ).map((row) => ({
            ...row,
            pendingPaise: row.pendingPaise.toString(),
            displayPending: formatMinorUnits(row.pendingPaise, currency),
          }))
        : [];

      return {
        currency,
        attendanceThresholdPct: threshold,
        canSeeFinance,
        generatedAt: new Date().toISOString(),
        totals: {
          activeStudents,
          shortageCount,
          avgAttendancePct: attCount > 0 ? Number((sumAtt / attCount).toFixed(1)) : 0,
          collectionPercent: canSeeFinance
            ? computeCollectionPercent(totalBilled, totalCollected)
            : null,
          displayCollected: canSeeFinance ? formatMinorUnits(totalCollected, currency) : '—',
          displayPending: canSeeFinance ? formatMinorUnits(totalPending, currency) : '—',
          overdueInvoiceCount: canSeeFinance ? overdueInvoiceCount : 0,
          marksAnalyzed: marksRows.length,
        },
        departmentBars,
        gradeDistribution: computeGradeDistribution(marksRows.map((m) => m.letterGrade)),
        shortageWatchlist: shortageRows.map((s) => ({
          id: s.id,
          registrationNumber: s.registrationNumber,
          fullName: s.fullName,
          departmentCode: s.department.code,
          programmeCode: s.programme.code,
          semester: s.semester,
          attendancePercent: s.attendancePercent !== null ? Number(s.attendancePercent) : 0,
        })),
        feeDefaulters,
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
