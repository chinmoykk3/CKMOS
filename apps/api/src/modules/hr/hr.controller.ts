import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { formatMinorUnits } from '@ckmos/design-tokens';
import type { Request } from 'express';
import { IsString } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import {
  canApprovePayrollRun,
  computeNetSalaryPaise,
  defaultBasicPaiseForDesignation,
  isValidPeriodMonth,
  sumPayrollNetPaise,
} from './hr.rules';

class CreatePayrollRunDto {
  @IsString()
  periodMonth!: string; // YYYY-MM
}

@ApiTags('hr')
@ApiBearerAuth()
@Controller('hr')
export class HrController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  private assertAdmin(actor: AuthActor | undefined) {
    if (actor && resolveAccessTier(actor) !== 'admin') {
      throw new ForbiddenException({
        code: 'HR_ADMIN_REQUIRED',
        message: 'Payroll administration is restricted to administrators.',
      });
    }
  }

  @Get('runs')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async listRuns(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          periodMonth: string;
          status: string;
          staffCount: number;
          totalNetPaise: bigint | string | number;
          approvedAt: Date | null;
          createdAt: Date;
        }>
      >(
        `SELECT "id","periodMonth","status","staffCount","totalNetPaise","approvedAt","createdAt"
         FROM "PayrollRun"
         WHERE "tenantId" = $1
         ORDER BY "periodMonth" DESC
         LIMIT 36`,
        tenant.id,
      );
      return {
        data: rows.map((r) => {
          const total = BigInt(r.totalNetPaise ?? 0);
          return {
            id: r.id,
            periodMonth: r.periodMonth,
            status: r.status,
            staffCount: Number(r.staffCount),
            totalNetPaise: total.toString(),
            displayTotalNet: formatMinorUnits(total, currency),
            approvedAt: r.approvedAt instanceof Date ? r.approvedAt.toISOString() : null,
            createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
          };
        }),
      };
    });
  }

  @Post('runs')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async createRun(
    @Body() dto: CreatePayrollRunDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const period = dto.periodMonth.trim();
    if (!isValidPeriodMonth(period)) {
      throw new BadRequestException({
        code: 'INVALID_PERIOD_MONTH',
        message: 'periodMonth must be formatted as YYYY-MM.',
      });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const dup = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT "id" FROM "PayrollRun" WHERE "tenantId" = $1 AND "periodMonth" = $2 LIMIT 1`,
        tenant.id,
        period,
      );
      if (dup.length > 0) {
        throw new ConflictException({
          code: 'PAYROLL_RUN_EXISTS',
          message: `Payroll run for ${period} already exists.`,
        });
      }

      const staffList = await tx.staffProfile.findMany({
        where: { tenantId: tenant.id, isActive: true },
        orderBy: { employeeCode: 'asc' },
      });
      if (staffList.length === 0) {
        throw new BadRequestException({
          code: 'NO_ACTIVE_STAFF',
          message: 'No active staff profiles found to generate payroll slips.',
        });
      }

      const computed = staffList.map((s) => {
        const basicPaise = defaultBasicPaiseForDesignation(s.designation);
        const allowancesPaise = (basicPaise * 20n) / 100n; // 20% HRA/DA baseline
        const deductionsPaise = (basicPaise * 12n) / 100n; // 12% PF/TDS baseline
        const netPaise = computeNetSalaryPaise(basicPaise, allowancesPaise, deductionsPaise);
        return { staff: s, basicPaise, allowancesPaise, deductionsPaise, netPaise };
      });
      const totalNetPaise = sumPayrollNetPaise(computed);

      const runRows = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO "PayrollRun" ("tenantId","periodMonth","status","staffCount","totalNetPaise","createdById")
         VALUES ($1,$2,'DRAFT',$3,$4::bigint,$5) RETURNING "id"`,
        tenant.id,
        period,
        computed.length,
        totalNetPaise.toString(),
        actor?.userId ?? null,
      );
      const runId = runRows[0].id;

      for (const item of computed) {
        await tx.$queryRawUnsafe(
          `INSERT INTO "PayrollSlip" (
            "tenantId","runId","staffId","employeeCode","employeeName","employeeEmail",
            "designation","periodMonth","basicPaise","allowancesPaise","deductionsPaise","netPaise","status"
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::bigint,$10::bigint,$11::bigint,$12::bigint,'DRAFT')`,
          tenant.id,
          runId,
          item.staff.id,
          item.staff.employeeCode,
          item.staff.fullName,
          item.staff.email.toLowerCase(),
          item.staff.designation,
          period,
          item.basicPaise.toString(),
          item.allowancesPaise.toString(),
          item.deductionsPaise.toString(),
          item.netPaise.toString(),
        );
      }

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'PAYROLL_RUN_CREATED',
        entityType: 'PayrollRun',
        entityId: runId,
        metadata: { periodMonth: period, staffCount: computed.length, totalNetPaise: totalNetPaise.toString() },
        requestId: req.requestId,
      });

      return {
        id: runId,
        periodMonth: period,
        status: 'DRAFT',
        staffCount: computed.length,
        totalNetPaise: totalNetPaise.toString(),
        displayTotalNet: formatMinorUnits(totalNetPaise, currency),
      };
    });
  }

  @Post('runs/:id/approve')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async approveRun(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<Array<{ id: string; periodMonth: string; status: string }>>(
        `SELECT "id","periodMonth","status" FROM "PayrollRun" WHERE "tenantId" = $1 AND "id" = $2 LIMIT 1`,
        tenant.id,
        id,
      );
      const run = rows[0];
      if (!run) throw new NotFoundException({ code: 'PAYROLL_RUN_NOT_FOUND', message: 'Payroll run not found.' });
      if (!canApprovePayrollRun(run.status)) {
        throw new BadRequestException({ code: 'RUN_ALREADY_APPROVED', message: `Payroll run is already ${run.status}.` });
      }
      await tx.$queryRawUnsafe(
        `UPDATE "PayrollRun" SET "status" = 'APPROVED', "approvedById" = $3, "approvedAt" = now() WHERE "tenantId" = $1 AND "id" = $2`,
        tenant.id,
        id,
        actor?.userId ?? null,
      );
      await tx.$queryRawUnsafe(
        `UPDATE "PayrollSlip" SET "status" = 'APPROVED' WHERE "tenantId" = $1 AND "runId" = $2`,
        tenant.id,
        id,
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'PAYROLL_RUN_APPROVED',
        entityType: 'PayrollRun',
        entityId: id,
        metadata: { periodMonth: run.periodMonth },
        requestId: req.requestId,
      });
      return { id, periodMonth: run.periodMonth, status: 'APPROVED' };
    });
  }

  @Get('slips')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'periodMonth', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  async listSlips(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('periodMonth') periodMonth?: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tier = resolveAccessTier(actor);
    if (actor && tier === 'student') {
      throw new ForbiddenException({
        code: 'PAYROLL_STAFF_ONLY',
        message: 'Payslips are restricted to staff and administrators.',
      });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses = ['"tenantId" = $1'];
      const params: unknown[] = [tenant.id];
      if (periodMonth?.trim()) {
        params.push(periodMonth.trim());
        clauses.push(`"periodMonth" = $${params.length}`);
      }
      if (actor && tier !== 'admin') {
        params.push(actor.email.toLowerCase());
        clauses.push(`lower("employeeEmail") = $${params.length}`);
      }
      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          runId: string;
          employeeCode: string;
          employeeName: string;
          employeeEmail: string;
          designation: string;
          periodMonth: string;
          basicPaise: bigint | string | number;
          allowancesPaise: bigint | string | number;
          deductionsPaise: bigint | string | number;
          netPaise: bigint | string | number;
          status: string;
        }>
      >(
        `SELECT "id","runId","employeeCode","employeeName","employeeEmail","designation",
                "periodMonth","basicPaise","allowancesPaise","deductionsPaise","netPaise","status"
         FROM "PayrollSlip"
         WHERE ${clauses.join(' AND ')}
         ORDER BY "periodMonth" DESC, "employeeCode" ASC
         LIMIT 200`,
        ...params,
      );
      return {
        data: rows.map((r) => {
          const basic = BigInt(r.basicPaise ?? 0);
          const allow = BigInt(r.allowancesPaise ?? 0);
          const ded = BigInt(r.deductionsPaise ?? 0);
          const net = BigInt(r.netPaise ?? 0);
          return {
            id: r.id,
            runId: r.runId,
            employeeCode: r.employeeCode,
            employeeName: r.employeeName,
            employeeEmail: r.employeeEmail,
            designation: r.designation,
            periodMonth: r.periodMonth,
            status: r.status,
            displayBasic: formatMinorUnits(basic, currency),
            displayAllowances: formatMinorUnits(allow, currency),
            displayDeductions: formatMinorUnits(ded, currency),
            displayNet: formatMinorUnits(net, currency),
          };
        }),
      };
    });
  }
}
