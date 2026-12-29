import { Injectable } from '@nestjs/common';
import { formatMinorUnits } from '@ckmos/design-tokens';
import type { OverviewSummaryDto, SegmentItem } from '@ckmos/shared-types';
import { PrismaService } from '../../prisma/prisma.service';
import { buildAttendanceHeatmap } from '../attendance/attendance.calc';
import { TenantService } from '../tenancy/tenant.service';

@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
  ) {}

  async getSummary(tenantSlug?: string): Promise<OverviewSummaryDto> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    const threshold = tenant.settings?.attendanceThresholdPct ?? 75;

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [
        enrolledStudents,
        activeFaculty,
        belowThresholdCount,
        attendanceAgg,
        invoiceTotals,
        programmes,
      ] = await Promise.all([
        tx.student.count({ where: { tenantId: tenant.id, status: 'ACTIVE' } }),
        tx.staffProfile.count({ where: { tenantId: tenant.id, isActive: true } }),
        tx.student.count({
          where: {
            tenantId: tenant.id,
            status: 'ACTIVE',
            attendancePercent: { lt: threshold },
          },
        }),
        tx.student.aggregate({
          where: { tenantId: tenant.id, status: 'ACTIVE' },
          _avg: { attendancePercent: true },
        }),
        tx.feeInvoice.aggregate({
          where: { tenantId: tenant.id },
          _sum: { amountPaise: true, paidPaise: true },
        }),
        tx.programme.findMany({
          where: { tenantId: tenant.id },
          take: 5,
          include: {
            students: {
              select: {
                invoices: {
                  select: { paidPaise: true },
                },
              },
            },
          },
        }),
      ]);

      const totalBilled = invoiceTotals._sum.amountPaise ?? 0n;
      const totalPaid = invoiceTotals._sum.paidPaise ?? 0n;
      const pending = totalBilled > totalPaid ? totalBilled - totalPaid : 0n;

      const feeByProgramme: SegmentItem[] = programmes.map((prog) => {
        let sum = 0n;
        for (const student of prog.students) {
          for (const inv of student.invoices) {
            sum += inv.paidPaise;
          }
        }
        return {
          id: prog.id,
          label: prog.code,
          valuePaise: sum.toString(),
          displayValue: formatMinorUnits(sum, currency),
        };
      });

      // Aggregated daily attendance heatmap (last 365 days max, single SQL query)
      const sinceDate = new Date();
      sinceDate.setUTCDate(sinceDate.getUTCDate() - 365);

      const dailyRows = await tx.$queryRaw<
        Array<{ session_date: Date; attended: bigint; total: bigint }>
      >`
        SELECT
          s."sessionDate" AS session_date,
          COUNT(*) FILTER (WHERE r."status" IN ('PRESENT', 'LATE', 'EXCUSED')) AS attended,
          COUNT(*) AS total
        FROM "AttendanceSession" s
        INNER JOIN "AttendanceRecord" r ON r."sessionId" = s."id"
        WHERE s."tenantId" = ${tenant.id}
          AND s."sessionDate" >= ${sinceDate}
        GROUP BY s."sessionDate"
        ORDER BY s."sessionDate" ASC
      `;

      const heatmap = buildAttendanceHeatmap(
        dailyRows.map((row) => ({
          date: row.session_date.toISOString().slice(0, 10),
          attended: Number(row.attended),
          total: Number(row.total),
        })),
      );

      return {
        tenantSlug: tenant.slug,
        institutionName: tenant.name,
        termLabel: tenant.settings?.academicYearLabel ?? '2026-27',
        year: new Date().getUTCFullYear(),
        currency,
        dataSource: 'live',
        feesCollectedPaise: totalPaid.toString(),
        feesPendingPaise: pending.toString(),
        enrolledStudents,
        activeFaculty,
        attendanceRatePercent: Number((attendanceAgg._avg.attendancePercent ?? 0).toFixed(1)),
        belowThresholdCount,
        pendingApprovals: 0,
        heatmap,
        feeByProgramme,
        generatedAt: new Date().toISOString(),
      };
    });
  }
}
