import {
  BadRequestException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  CreateWebhookSubscriptionResponse,
  WebhookSubscriptionDto,
} from '@ckmos/shared-types';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TenantService } from '../tenancy/tenant.service';
import {
  CreateWebhookSubscriptionDto,
  ListWebhookDeliveriesQueryDto,
} from './dto/webhook.dto';
import {
  encryptSecret,
  generateWebhookSecret,
  validateWebhookUrl,
} from './webhook-signing';

@Injectable()
export class WebhooksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
    private readonly config: ConfigService,
  ) {}

  private getEncryptionKey(): string {
    const key = this.config.get<string>('WEBHOOK_SECRET_KEY');
    if (key && key.length >= 16) return key;
    if (process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException({
        code: 'WEBHOOK_KEY_NOT_CONFIGURED',
        message: 'WEBHOOK_SECRET_KEY must be configured (min 16 chars) in production.',
      });
    }
    return 'ckmos-dev-only-webhook-key-change-me';
  }

  async create(
    dto: CreateWebhookSubscriptionDto,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<CreateWebhookSubscriptionResponse> {
    const isDev = process.env.NODE_ENV !== 'production';
    const urlCheck = validateWebhookUrl(dto.targetUrl, { allowHttpLocalhost: isDev });
    if (!urlCheck.ok) {
      throw new BadRequestException({
        code: 'INVALID_WEBHOOK_URL',
        message: urlCheck.reason,
      });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const signingSecret = generateWebhookSecret();
    const secretEnc = encryptSecret(signingSecret, this.getEncryptionKey());
    const uniqueEvents = Array.from(new Set(dto.events));

    const subscription = await this.prisma.withTenant(tenant.id, async (tx) => {
      const created = await tx.webhookSubscription.create({
        data: {
          tenantId: tenant.id,
          name: dto.name.trim(),
          targetUrl: urlCheck.normalized,
          events: uniqueEvents,
          secretEnc,
          isActive: true,
        },
        select: {
          id: true,
          name: true,
          targetUrl: true,
          events: true,
          isActive: true,
          createdAt: true,
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        action: 'WEBHOOK_SUBSCRIPTION_CREATED',
        entityType: 'WebhookSubscription',
        entityId: created.id,
        metadata: { name: created.name, events: uniqueEvents },
        requestId,
      });

      return created;
    });

    return {
      subscription: {
        ...subscription,
        createdAt: subscription.createdAt.toISOString(),
      },
      signingSecret,
    };
  }

  async list(tenantSlug?: string): Promise<WebhookSubscriptionDto[]> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.webhookSubscription.findMany({
        where: { tenantId: tenant.id },
        select: {
          id: true,
          name: true,
          targetUrl: true,
          events: true,
          isActive: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      });
      return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
    });
  }

  async revoke(
    id: string,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<WebhookSubscriptionDto> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.webhookSubscription.findFirst({
        where: { id, tenantId: tenant.id },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'WEBHOOK_SUBSCRIPTION_NOT_FOUND',
          message: 'Webhook subscription was not found in this institution.',
        });
      }

      const updated = await tx.webhookSubscription.update({
        where: { id },
        data: { isActive: false },
        select: {
          id: true,
          name: true,
          targetUrl: true,
          events: true,
          isActive: true,
          createdAt: true,
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        action: 'WEBHOOK_SUBSCRIPTION_REVOKED',
        entityType: 'WebhookSubscription',
        entityId: updated.id,
        requestId,
      });

      return { ...updated, createdAt: updated.createdAt.toISOString() };
    });
  }

  async listDeliveries(query: ListWebhookDeliveriesQueryDto) {
    const tenant = await this.tenants.resolveActiveTenant(query.tenant);
    const { limit, cursor } = parseCursorPagination(query.limit, query.cursor);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.webhookDelivery.findMany({
        where: {
          tenantId: tenant.id,
          ...(query.subscriptionId ? { subscriptionId: query.subscriptionId } : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      const page = buildCursorPage(rows, limit);
      return {
        data: page.data.map((d) => ({
          id: d.id,
          subscriptionId: d.subscriptionId,
          eventType: d.eventType,
          status: d.status,
          attempts: d.attempts,
          httpStatus: d.httpStatus,
          lastError: d.lastError,
          deliveredAt: d.deliveredAt ? d.deliveredAt.toISOString() : null,
          createdAt: d.createdAt.toISOString(),
        })),
        pagination: page.pagination,
      };
    });
  }
}
