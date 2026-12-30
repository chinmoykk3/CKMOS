import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { IsDateString, IsNumberString, IsString, MaxLength, MinLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { TenantService } from '../tenancy/tenant.service';
import {
  buildDoubleEntryConcessionLines,
  buildDoubleEntryRefundLines,
  computeReconciliationSummary,
  validateConcessionAmount,
  validateRefundAmount,
} from './finance-lifecycle.calc';

class CreateConcessionDto {
  @IsString()
  invoiceId!: string;

  @ApiProperty({ example: '500000', description: 'Integer minor units (paise)' })
  @IsNumberString()
  amountPaise!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

class CreateRefundDto {
  @IsString()
  invoiceId!: string;

  @ApiProperty({ example: '250000', description: 'Integer minor units (paise)' })
  @IsNumberString()
  amountPaise!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

class CreateReconciliationDto {
  @IsString()
  @MinLength(3)
  @MaxLength(60)
  batchCode!: string;

  @IsDateString()
  windowStart!: string;

  @IsDateString()
  windowEnd!: string;

  @ApiProperty({ example: '10000000', description: 'Bank settlement total in integer paise' })
  @IsNumberString()
  settledPaise!: string;
}

@ApiTags('finance')
@ApiBearerAuth()
@Controller('finance')
export class FinanceLifecycleController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  @Get('concessions')
  @RequirePermissions('finance:invoice_generate')
  async listConcessions() {
    const tenant = await this.tenants.resolveActiveTenant();
    const rows = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.$queryRaw<Array<Record<string, unknown>>>`
        SELECT "id", "invoiceId", "studentId", "reason", "amountPaise"::text, "currency", "status", "createdAt"
        FROM "Concession"
        WHERE "tenantId" = ${tenant.id}
        ORDER BY "createdAt" DESC
        LIMIT 100
      `,
    );
    return rows;
  }

  @Post('concessions')
  @RequirePermissions('finance:invoice_generate')
  async createConcession(
    @Body() dto: CreateConcessionDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    const tenant = await this.tenants.resolveActiveTenant();
    const amountPaise = BigInt(dto.amountPaise);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const invoice = await tx.feeInvoice.findFirst({
        where: { id: dto.invoiceId, tenantId: tenant.id },
      });
      if (!invoice) {
        throw new NotFoundException({ code: 'INVOICE_NOT_FOUND', message: 'Fee invoice not found.' });
      }

      const agg = await tx.$queryRaw<Array<{ total: string | null }>>`
        SELECT COALESCE(SUM("amountPaise"), 0)::text AS "total"
        FROM "Concession"
        WHERE "tenantId" = ${tenant.id} AND "invoiceId" = ${invoice.id}
      `;
      const alreadyConceded = BigInt(agg[0]?.total ?? '0');

      const check = validateConcessionAmount(
        invoice.amountPaise,
        invoice.paidPaise,
        alreadyConceded,
        amountPaise,
      );
      if (!check.ok) {
        throw new BadRequestException({ code: check.code, message: check.message });
      }

      const inserted = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO "Concession"
          ("tenantId", "invoiceId", "studentId", "reason", "amountPaise", "currency", "status", "approvedById")
        VALUES
          (${tenant.id}, ${invoice.id}, ${invoice.studentId}, ${dto.reason.trim()}, ${amountPaise}, ${invoice.currency}, 'APPLIED', ${actor?.userId ?? null})
        RETURNING "id"
      `;
      const concId = inserted[0].id;

      const lines = buildDoubleEntryConcessionLines(
        concId,
        amountPaise,
        invoice.currency,
        `Fee concession (${invoice.invoiceNo}): ${dto.reason.trim()}`,
      );
      await tx.ledgerEntry.createMany({
        data: lines.map((l) => ({
          tenantId: tenant.id,
          entryType: l.entryType,
          accountCode: l.accountCode,
          referenceId: l.referenceId,
          amountPaise: l.amountPaise,
          currency: l.currency,
          description: l.description,
        })),
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'CONCESSION_APPLIED',
        entityType: 'Concession',
        entityId: concId,
        metadata: { invoiceId: invoice.id, amountPaise: amountPaise.toString(), reason: dto.reason.trim() },
        requestId: req.requestId,
      });

      return { id: concId, invoiceId: invoice.id, amountPaise: amountPaise.toString(), status: 'APPLIED' };
    });
  }

  @Get('refunds')
  @RequirePermissions('finance:refund')
  async listRefunds() {
    const tenant = await this.tenants.resolveActiveTenant();
    return this.prisma.withTenant(tenant.id, (tx) =>
      tx.$queryRaw<Array<Record<string, unknown>>>`
        SELECT "id", "invoiceId", "studentId", "reason", "amountPaise"::text, "currency", "status", "approvedAt", "createdAt"
        FROM "Refund"
        WHERE "tenantId" = ${tenant.id}
        ORDER BY "createdAt" DESC
        LIMIT 100
      `,
    );
  }

  @Post('refunds')
  @RequirePermissions('finance:refund')
  async requestRefund(
    @Body() dto: CreateRefundDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    const tenant = await this.tenants.resolveActiveTenant();
    const amountPaise = BigInt(dto.amountPaise);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const invoice = await tx.feeInvoice.findFirst({
        where: { id: dto.invoiceId, tenantId: tenant.id },
      });
      if (!invoice) {
        throw new NotFoundException({ code: 'INVOICE_NOT_FOUND', message: 'Fee invoice not found.' });
      }

      const agg = await tx.$queryRaw<Array<{ total: string | null }>>`
        SELECT COALESCE(SUM("amountPaise"), 0)::text AS "total"
        FROM "Refund"
        WHERE "tenantId" = ${tenant.id} AND "invoiceId" = ${invoice.id} AND "status" IN ('PENDING_APPROVAL', 'APPROVED')
      `;
      const alreadyRefunded = BigInt(agg[0]?.total ?? '0');

      const check = validateRefundAmount(invoice.paidPaise, alreadyRefunded, amountPaise);
      if (!check.ok) {
        throw new BadRequestException({ code: check.code, message: check.message });
      }

      const inserted = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO "Refund"
          ("tenantId", "invoiceId", "studentId", "reason", "amountPaise", "currency", "status", "requestedById")
        VALUES
          (${tenant.id}, ${invoice.id}, ${invoice.studentId}, ${dto.reason.trim()}, ${amountPaise}, ${invoice.currency}, 'PENDING_APPROVAL', ${actor?.userId ?? null})
        RETURNING "id"
      `;
      const refundId = inserted[0].id;

      await tx.approvalRequest.create({
        data: {
          tenantId: tenant.id,
          subject: `Approve refund ${amountPaise.toString()} ${invoice.currency} minor units for ${invoice.invoiceNo}`,
          approverRole: 'FINANCE_OFFICER',
          status: 'PENDING',
        },
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: tenant.id,
          eventType: 'finance.refund_requested',
          correlationId: req.requestId || refundId,
          payload: {
            refundId,
            invoiceId: invoice.id,
            invoiceNo: invoice.invoiceNo,
            amountPaise: amountPaise.toString(),
            currency: invoice.currency,
          },
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'REFUND_REQUESTED',
        entityType: 'Refund',
        entityId: refundId,
        metadata: { invoiceId: invoice.id, amountPaise: amountPaise.toString() },
        requestId: req.requestId,
      });

      return { id: refundId, invoiceId: invoice.id, amountPaise: amountPaise.toString(), status: 'PENDING_APPROVAL' };
    });
  }

  @Post('refunds/:id/approve')
  @RequirePermissions('finance:refund')
  async approveRefund(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    const tenant = await this.tenants.resolveActiveTenant();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.$queryRaw<
        Array<{ id: string; invoiceId: string; reason: string; amountPaise: bigint; currency: string; status: string }>
      >`
        SELECT "id", "invoiceId", "reason", "amountPaise", "currency", "status"
        FROM "Refund"
        WHERE "id" = ${id} AND "tenantId" = ${tenant.id}
        LIMIT 1
      `;
      const refund = existing[0];
      if (!refund) {
        throw new NotFoundException({ code: 'REFUND_NOT_FOUND', message: 'Refund request not found.' });
      }
      if (refund.status !== 'PENDING_APPROVAL') {
        throw new BadRequestException({
          code: 'REFUND_ALREADY_DECIDED',
          message: `Refund is already in status ${refund.status}.`,
        });
      }

      await tx.$executeRaw`
        UPDATE "Refund"
        SET "status" = 'APPROVED', "approvedById" = ${actor?.userId ?? null}, "approvedAt" = now(), "updatedAt" = now()
        WHERE "id" = ${refund.id} AND "tenantId" = ${tenant.id}
      `;

      const lines = buildDoubleEntryRefundLines(
        refund.id,
        refund.amountPaise,
        refund.currency,
        `Approved fee refund: ${refund.reason}`,
      );
      await tx.ledgerEntry.createMany({
        data: lines.map((l) => ({
          tenantId: tenant.id,
          entryType: l.entryType,
          accountCode: l.accountCode,
          referenceId: l.referenceId,
          amountPaise: l.amountPaise,
          currency: l.currency,
          description: l.description,
        })),
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'REFUND_APPROVED',
        entityType: 'Refund',
        entityId: refund.id,
        metadata: { amountPaise: refund.amountPaise.toString(), currency: refund.currency },
        requestId: req.requestId,
      });

      return { id: refund.id, status: 'APPROVED', amountPaise: refund.amountPaise.toString() };
    });
  }

  @Get('reconciliations')
  @RequirePermissions('finance:payment_verify')
  async listReconciliations() {
    const tenant = await this.tenants.resolveActiveTenant();
    return this.prisma.withTenant(tenant.id, (tx) =>
      tx.$queryRaw<Array<Record<string, unknown>>>`
        SELECT
          "id", "batchCode", "windowStart", "windowEnd",
          "expectedPaise"::text, "settledPaise"::text, "variancePaise"::text,
          "status", "paymentCount", "currency", "createdAt"
        FROM "ReconciliationBatch"
        WHERE "tenantId" = ${tenant.id}
        ORDER BY "createdAt" DESC
        LIMIT 50
      `,
    );
  }

  @Post('reconciliations')
  @RequirePermissions('finance:payment_verify')
  async createReconciliation(
    @Body() dto: CreateReconciliationDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    const tenant = await this.tenants.resolveActiveTenant();
    const start = new Date(dto.windowStart);
    const end = new Date(dto.windowEnd);
    const settledPaise = BigInt(dto.settledPaise);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const payments = await tx.payment.aggregate({
        where: {
          tenantId: tenant.id,
          receivedAt: { gte: start, lte: end },
        },
        _sum: { amountPaise: true },
        _count: { id: true },
      });

      const expectedPaise = payments._sum.amountPaise ?? 0n;
      const paymentCount = payments._count.id;
      const { variancePaise, status } = computeReconciliationSummary(expectedPaise, settledPaise);
      const currency = tenant.settings?.currency ?? 'INR';

      const inserted = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO "ReconciliationBatch"
          ("tenantId", "batchCode", "windowStart", "windowEnd", "expectedPaise", "settledPaise", "variancePaise", "status", "paymentCount", "currency", "createdById")
        VALUES
          (${tenant.id}, ${dto.batchCode.trim().toUpperCase()}, ${start}::date, ${end}::date, ${expectedPaise}, ${settledPaise}, ${variancePaise}, ${status}, ${paymentCount}, ${currency}, ${actor?.userId ?? null})
        RETURNING "id"
      `;

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'RECONCILIATION_RECORDED',
        entityType: 'ReconciliationBatch',
        entityId: inserted[0].id,
        metadata: {
          batchCode: dto.batchCode.trim().toUpperCase(),
          expectedPaise: expectedPaise.toString(),
          settledPaise: settledPaise.toString(),
          variancePaise: variancePaise.toString(),
          status,
        },
        requestId: req.requestId,
      });

      return {
        id: inserted[0].id,
        batchCode: dto.batchCode.trim().toUpperCase(),
        expectedPaise: expectedPaise.toString(),
        settledPaise: settledPaise.toString(),
        variancePaise: variancePaise.toString(),
        status,
        paymentCount,
        currency,
      };
    });
  }
}
