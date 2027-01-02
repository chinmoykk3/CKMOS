import { Injectable, NotFoundException } from '@nestjs/common';
import type {
  NotificationCategory,
  NotificationsListResponse,
} from '@ckmos/shared-types';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import { CreateNotificationDto } from './dto/notification.dto';

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  private buildRecipientFilter(actor: AuthActor | undefined) {
    if (!actor || resolveAccessTier(actor) === 'admin') return {};
    const roles = Array.from(new Set(['ALL', ...actor.roles.map((r) => r.toUpperCase())]));
    return { recipientRole: { in: roles } };
  }

  async list(params: {
    unreadOnly?: boolean;
    category?: string;
    cursor?: string;
    limit?: string;
    tenant?: string;
    actor?: AuthActor;
  }): Promise<NotificationsListResponse> {
    const tenant = await this.tenants.resolveActiveTenant(params.tenant);
    const { limit, cursor } = parseCursorPagination(params.limit, params.cursor);
    const roleFilter = this.buildRecipientFilter(params.actor);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [rows, unreadCount] = await Promise.all([
        tx.notification.findMany({
          where: {
            tenantId: tenant.id,
            ...roleFilter,
            ...(params.unreadOnly ? { isRead: false } : {}),
            ...(params.category?.trim()
              ? { category: params.category.trim().toUpperCase() }
              : {}),
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: limit + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        }),
        tx.notification.count({
          where: { tenantId: tenant.id, isRead: false, ...roleFilter },
        }),
      ]);

      const page = buildCursorPage(rows, limit);
      return {
        data: page.data.map((n) => ({
          id: n.id,
          recipientRole: n.recipientRole,
          category: n.category as NotificationCategory,
          title: n.title,
          body: n.body,
          isRead: n.isRead,
          entityType: n.entityType,
          entityId: n.entityId,
          createdAt: n.createdAt.toISOString(),
        })),
        unreadCount,
        pagination: page.pagination,
      };
    });
  }

  async create(
    dto: CreateNotificationDto,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const created = await tx.notification.create({
        data: {
          tenantId: tenant.id,
          recipientRole: (dto.recipientRole || 'ALL').toUpperCase(),
          category: dto.category || 'NOTICE',
          title: dto.title.trim(),
          body: dto.body.trim(),
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'NOTIFICATION_PUBLISHED',
        entityType: 'Notification',
        entityId: created.id,
        metadata: { category: created.category, recipientRole: created.recipientRole },
        requestId,
      });

      return {
        id: created.id,
        recipientRole: created.recipientRole,
        category: created.category as NotificationCategory,
        title: created.title,
        body: created.body,
        isRead: created.isRead,
        entityType: created.entityType,
        entityId: created.entityId,
        createdAt: created.createdAt.toISOString(),
      };
    });
  }

  async markRead(id: string, tenantSlug?: string) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.notification.findFirst({
        where: { id, tenantId: tenant.id },
        select: { id: true },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'NOTIFICATION_NOT_FOUND',
          message: 'Notification was not found.',
        });
      }
      await tx.notification.update({ where: { id }, data: { isRead: true } });
      return { id, isRead: true };
    });
  }

  async markAllRead(tenantSlug?: string, actor?: AuthActor) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const roleFilter = this.buildRecipientFilter(actor);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const result = await tx.notification.updateMany({
        where: { tenantId: tenant.id, isRead: false, ...roleFilter },
        data: { isRead: true },
      });
      return { updatedCount: result.count };
    });
  }
}
