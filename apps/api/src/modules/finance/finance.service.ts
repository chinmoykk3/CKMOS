import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { formatMinorUnits } from '@ckmos/design-tokens';
import type {
  BulkInvoiceResultDto,
  FeeInvoiceDto,
  InvoiceStatus,
  PaginatedResponse,
  VerifyPaymentResultDto,
} from '@ckmos/shared-types';
import { randomUUID } from 'node:crypto';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TenantService } from '../tenancy/tenant.service';
import {
  BulkGenerateInvoicesDto,
  ListInvoicesQueryDto,
  VerifyPaymentDto,
} from './dto/finance.dto';
import {
  allocatePaymentToInvoice,
  buildDoubleEntryPaymentLines,
} from './finance.calc';

const INVOICE_CHUNK_SIZE = 200;

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  async listInvoices(query: ListInvoicesQueryDto): Promise<PaginatedResponse<FeeInvoiceDto>> {
    const tenant = await this.tenants.resolveActiveTenant(query.tenant);
    const { limit, cursor } = parseCursorPagination(query.limit, query.cursor);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.feeInvoice.findMany({
        where: {
          tenantId: tenant.id,
          ...(query.studentId ? { studentId: query.studentId } : {}),
          ...(query.status ? { status: query.status.toUpperCase() } : {}),
        },
        include: {
          student: { select: { registrationNumber: true, fullName: true } },
          feeHead: { select: { code: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      const page = buildCursorPage(rows, limit);
      return {
        data: page.data.map((inv) => {
          const balance = inv.amountPaise > inv.paidPaise ? inv.amountPaise - inv.paidPaise : 0n;
          return {
            id: inv.id,
            invoiceNo: inv.invoiceNo,
            studentId: inv.studentId,
            registrationNumber: inv.student.registrationNumber,
            studentName: inv.student.fullName,
            feeHeadCode: inv.feeHead.code,
            amountPaise: inv.amountPaise.toString(),
            paidPaise: inv.paidPaise.toString(),
            balancePaise: balance.toString(),
            displayAmount: formatMinorUnits(inv.amountPaise, inv.currency),
            displayPaid: formatMinorUnits(inv.paidPaise, inv.currency),
            displayBalance: formatMinorUnits(balance, inv.currency),
            currency: inv.currency,
            dueDate: inv.dueDate.toISOString().slice(0, 10),
            status: inv.status as InvoiceStatus,
            createdAt: inv.createdAt.toISOString(),
          };
        }),
        pagination: page.pagination,
      };
    });
  }

  /**
   * Queues/generates invoices for matching active students in bounded chunks of 200.
   * Defaults to dryRun=true so finance officers verify totals before issuing.
   */
  async bulkGenerateInvoices(
    dto: BulkGenerateInvoicesDto,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<BulkInvoiceResultDto> {
    const dryRun = dto.dryRun ?? true;
    const amountPaise = BigInt(dto.amountPaise);
    if (amountPaise <= 0n) {
      throw new BadRequestException({
        code: 'INVALID_INVOICE_AMOUNT',
        message: 'amountPaise must be a positive integer.',
      });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    const dueDate = new Date(`${dto.dueDate.slice(0, 10)}T00:00:00.000Z`);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const feeHead = await tx.feeHead.findUnique({
        where: { tenantId_code: { tenantId: tenant.id, code: dto.feeHeadCode.toUpperCase() } },
      });
      if (!feeHead) {
        throw new NotFoundException({
          code: 'FEE_HEAD_NOT_FOUND',
          message: `Fee head "${dto.feeHeadCode.toUpperCase()}" was not found.`,
        });
      }

      const students = await tx.student.findMany({
        where: {
          tenantId: tenant.id,
          status: 'ACTIVE',
          ...(dto.departmentCode
            ? { department: { code: dto.departmentCode.toUpperCase() } }
            : {}),
          ...(dto.semester ? { semester: dto.semester } : {}),
        },
        select: { id: true, registrationNumber: true },
        orderBy: { registrationNumber: 'asc' },
      });

      const totalAmountPaise = amountPaise * BigInt(students.length);
      let createdCount = 0;

      if (!dryRun && students.length > 0) {
        const batchTag = Date.now().toString(36).toUpperCase();
        for (let offset = 0; offset < students.length; offset += INVOICE_CHUNK_SIZE) {
          const chunk = students.slice(offset, offset + INVOICE_CHUNK_SIZE);
          const inserted = await tx.feeInvoice.createMany({
            data: chunk.map((s, idx) => ({
              tenantId: tenant.id,
              invoiceNo: `INV-${feeHead.code}-${batchTag}-${String(offset + idx + 1).padStart(4, '0')}`,
              studentId: s.id,
              feeHeadId: feeHead.id,
              amountPaise,
              paidPaise: 0n,
              currency,
              dueDate,
              status: 'ISSUED',
            })),
            skipDuplicates: true,
          });
          createdCount += inserted.count;
        }

        await this.audit.record(tx, {
          tenantId: tenant.id,
          action: 'INVOICES_BULK_GENERATED',
          entityType: 'FeeInvoice',
          entityId: feeHead.id,
          metadata: {
            feeHeadCode: feeHead.code,
            createdCount,
            amountPaise: amountPaise.toString(),
            totalAmountPaise: totalAmountPaise.toString(),
          },
          requestId,
        });

        await tx.outboxEvent.create({
          data: {
            tenantId: tenant.id,
            eventType: 'invoice.issued',
            correlationId: requestId || randomUUID(),
            payload: {
              feeHeadCode: feeHead.code,
              createdCount,
              totalAmountPaise: totalAmountPaise.toString(),
              dueDate: dto.dueDate.slice(0, 10),
            },
          },
        });
      }

      return {
        dryRun,
        matchedStudents: students.length,
        createdCount,
        totalAmountPaise: totalAmountPaise.toString(),
        displayTotalAmount: formatMinorUnits(totalAmountPaise, currency),
      };
    });
  }

  /**
   * Idempotent server-side payment verification.
   * Replaying the same idempotencyKey returns the existing settlement without duplicating
   * PaymentAllocation or append-only LedgerEntry rows.
   */
  async verifyPayment(
    dto: VerifyPaymentDto,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<VerifyPaymentResultDto> {
    const paymentPaise = BigInt(dto.amountPaise);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const todayIso = new Date().toISOString().slice(0, 10);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      // Idempotency replay check first
      const existing = await tx.payment.findUnique({
        where: {
          tenantId_idempotencyKey: {
            tenantId: tenant.id,
            idempotencyKey: dto.idempotencyKey,
          },
        },
        include: {
          allocations: {
            include: { invoice: { select: { id: true, status: true } } },
          },
        },
      });

      if (existing) {
        const firstAlloc = existing.allocations[0];
        return {
          paymentId: existing.id,
          referenceNo: existing.referenceNo,
          invoiceId: firstAlloc?.invoiceId ?? dto.invoiceId,
          invoiceStatus: (firstAlloc?.invoice.status ?? 'PAID') as InvoiceStatus,
          appliedPaise: existing.amountPaise.toString(),
          displayApplied: formatMinorUnits(existing.amountPaise, existing.currency),
          duplicateReplay: true,
          verifiedAt: existing.receivedAt.toISOString(),
        };
      }

      const invoice = await tx.feeInvoice.findFirst({
        where: { id: dto.invoiceId, tenantId: tenant.id },
      });
      if (!invoice) {
        throw new NotFoundException({
          code: 'INVOICE_NOT_FOUND',
          message: 'Fee invoice was not found in this institution.',
        });
      }

      const allocation = allocatePaymentToInvoice(
        invoice.amountPaise,
        invoice.paidPaise,
        paymentPaise,
        invoice.dueDate.toISOString().slice(0, 10),
        todayIso,
      );
      if (!allocation.ok) {
        throw new BadRequestException({
          code: allocation.code,
          message: allocation.message,
        });
      }

      const payment = await tx.payment.create({
        data: {
          tenantId: tenant.id,
          referenceNo: dto.referenceNo,
          providerRef: dto.providerRef,
          amountPaise: allocation.appliedPaise,
          currency: invoice.currency,
          status: 'VERIFIED',
          idempotencyKey: dto.idempotencyKey,
        },
      });

      await tx.paymentAllocation.create({
        data: {
          tenantId: tenant.id,
          paymentId: payment.id,
          invoiceId: invoice.id,
          amountPaise: allocation.appliedPaise,
        },
      });

      await tx.feeInvoice.update({
        where: { id: invoice.id },
        data: {
          paidPaise: allocation.newPaidPaise,
          status: allocation.newStatus,
        },
      });

      // Balanced double-entry append-only ledger rows
      const ledgerLines = buildDoubleEntryPaymentLines(
        payment.id,
        allocation.appliedPaise,
        invoice.currency,
        `Verified payment ${payment.referenceNo} for invoice ${invoice.invoiceNo}`,
      );
      await tx.ledgerEntry.createMany({
        data: ledgerLines.map((line) => ({ ...line, tenantId: tenant.id })),
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        action: 'PAYMENT_VERIFIED',
        entityType: 'Payment',
        entityId: payment.id,
        metadata: {
          invoiceId: invoice.id,
          invoiceNo: invoice.invoiceNo,
          appliedPaise: allocation.appliedPaise.toString(),
          newStatus: allocation.newStatus,
          providerRef: dto.providerRef,
        },
        requestId,
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: tenant.id,
          eventType: 'payment.verified',
          correlationId: requestId || payment.id,
          payload: {
            paymentId: payment.id,
            invoiceId: invoice.id,
            amountPaise: allocation.appliedPaise.toString(),
            currency: invoice.currency,
            invoiceStatus: allocation.newStatus,
          },
        },
      });

      return {
        paymentId: payment.id,
        referenceNo: payment.referenceNo,
        invoiceId: invoice.id,
        invoiceStatus: allocation.newStatus,
        appliedPaise: allocation.appliedPaise.toString(),
        displayApplied: formatMinorUnits(allocation.appliedPaise, invoice.currency),
        duplicateReplay: false,
        verifiedAt: payment.receivedAt.toISOString(),
      };
    });
  }
}
