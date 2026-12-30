import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service';
import { CurrentActor, Public, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { TenantService } from '../tenancy/tenant.service';
import { FinanceService } from './finance.service';
import {
  buildCheckoutOrderPreview,
  parseGatewaySettlement,
  type PaymentProvider,
  verifyRazorpaySignature,
  verifyStripeSignature,
} from './payment-gateway';

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
  requestId?: string;
}

@ApiTags('finance')
@Controller('finance/gateway')
export class PaymentGatewayController {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly finance: FinanceService,
  ) {}

  private resolveProvider(): PaymentProvider {
    const raw = (this.config.get<string>('PAYMENT_PROVIDER', 'mock') || 'mock').toLowerCase();
    if (raw === 'razorpay' || raw === 'stripe') return raw;
    return 'mock';
  }

  @Get('status')
  @ApiBearerAuth()
  @RequirePermissions('finance:read')
  getStatus() {
    const provider = this.resolveProvider();
    return {
      provider,
      supportedProviders: ['mock', 'razorpay', 'stripe'] as PaymentProvider[],
      webhookSecretConfigured: Boolean(this.config.get<string>('PAYMENT_WEBHOOK_SECRET')),
      apiKeyConfigured: Boolean(this.config.get<string>('PAYMENT_API_KEY')),
      signatureVerification: 'hmac-sha256-raw-body',
    };
  }

  @Post('orders')
  @ApiBearerAuth()
  @RequirePermissions('finance:read')
  @ApiQuery({ name: 'tenant', required: false })
  async createCheckoutOrder(
    @Body() body: { invoiceId?: string },
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    if (!body?.invoiceId || typeof body.invoiceId !== 'string') {
      throw new BadRequestException({
        code: 'INVOICE_ID_REQUIRED',
        message: 'invoiceId is required to initiate a checkout order.',
      });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const invoice = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.feeInvoice.findFirst({ where: { id: body.invoiceId, tenantId: tenant.id } }),
    );
    if (!invoice) {
      throw new NotFoundException({
        code: 'INVOICE_NOT_FOUND',
        message: 'Fee invoice was not found in this institution.',
      });
    }
    // Students can only initiate payment orders for their own invoices
    if (
      actor &&
      actor.roles.length === 1 &&
      actor.roles[0] === 'STUDENT' &&
      actor.studentId !== invoice.studentId
    ) {
      throw new ForbiddenException({
        code: 'INVOICE_SCOPE_MISMATCH',
        message: 'Students can only initiate payment orders for their own invoices.',
      });
    }

    const balancePaise =
      invoice.amountPaise > invoice.paidPaise ? invoice.amountPaise - invoice.paidPaise : 0n;
    if (balancePaise <= 0n) {
      throw new BadRequestException({
        code: 'INVOICE_ALREADY_PAID',
        message: 'This invoice has no remaining balance due.',
      });
    }

    return buildCheckoutOrderPreview({
      provider: this.resolveProvider(),
      invoiceId: invoice.id,
      invoiceNo: invoice.invoiceNo,
      amountPaise: balancePaise,
      currency: invoice.currency,
    });
  }

  @Public()
  @Post('webhooks/:provider')
  @ApiQuery({ name: 'tenant', required: false })
  async receiveWebhook(
    @Param('provider') providerRaw: string,
    @Body() body: Record<string, unknown>,
    @Req() req: RawBodyRequest,
    @Query('tenant') tenantSlug?: string,
  ) {
    const provider = providerRaw.toLowerCase();
    if (provider !== 'razorpay' && provider !== 'stripe' && provider !== 'mock') {
      throw new BadRequestException({
        code: 'UNSUPPORTED_PAYMENT_PROVIDER',
        message: 'Supported providers: razorpay, stripe, mock.',
      });
    }

    const webhookSecret = this.config.get<string>('PAYMENT_WEBHOOK_SECRET');
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(body ?? {});

    if (provider === 'razorpay') {
      const sig = req.header('x-razorpay-signature');
      if (!verifyRazorpaySignature(rawBody, sig, webhookSecret)) {
        throw new UnauthorizedException({
          code: 'INVALID_PAYMENT_SIGNATURE',
          message: 'Razorpay webhook signature verification failed.',
        });
      }
    } else if (provider === 'stripe') {
      const sig = req.header('stripe-signature');
      const check = verifyStripeSignature(rawBody, sig, webhookSecret);
      if (!check.ok) {
        throw new UnauthorizedException({
          code: 'INVALID_PAYMENT_SIGNATURE',
          message: check.reason || 'Stripe webhook signature verification failed.',
        });
      }
    } else if (process.env.NODE_ENV === 'production') {
      throw new ForbiddenException({
        code: 'MOCK_WEBHOOK_DISABLED',
        message: 'Mock payment webhooks are disabled in production.',
      });
    }

    const parsed = parseGatewaySettlement(provider, body ?? {});
    if (!parsed.ok) {
      throw new BadRequestException({
        code: 'INVALID_PAYMENT_PAYLOAD',
        message: parsed.reason,
      });
    }

    if (!parsed.data.invoiceNo) {
      return { accepted: true, reconciled: false, reason: 'No invoiceNo reference in payload.' };
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const invoice = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.feeInvoice.findFirst({
        where: { tenantId: tenant.id, invoiceNo: parsed.data.invoiceNo },
        select: { id: true },
      }),
    );
    if (!invoice) {
      throw new NotFoundException({
        code: 'INVOICE_NOT_FOUND',
        message: `Invoice ${parsed.data.invoiceNo} was not found.`,
      });
    }

    const verified = await this.finance.verifyPayment(
      {
        invoiceId: invoice.id,
        referenceNo: parsed.data.referenceNo,
        providerRef: parsed.data.providerRef,
        amountPaise: parsed.data.amountPaise.toString(),
        idempotencyKey: parsed.data.idempotencyKey,
      },
      req.requestId,
      tenantSlug,
    );

    return { accepted: true, reconciled: true, payment: verified };
  }
}
