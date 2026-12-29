import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { AuditEventDto, PaginatedResponse } from '@ckmos/shared-types';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { RequirePermissions } from '../auth/auth.decorators';
import { TenantService } from '../tenancy/tenant.service';

@ApiTags('audit')
@ApiBearerAuth()
@RequirePermissions('audit:read')
@Controller('audit')
export class AuditController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
  ) {}

  @Get('events')
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'entityType', required: false })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  async listEvents(
    @Query('action') action?: string,
    @Query('entityType') entityType?: string,
    @Query('cursor') cursorRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('tenant') tenantSlug?: string,
  ): Promise<PaginatedResponse<AuditEventDto>> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const { limit, cursor } = parseCursorPagination(limitRaw, cursorRaw);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.auditEvent.findMany({
        where: {
          tenantId: tenant.id,
          ...(action?.trim() ? { action: action.trim().toUpperCase() } : {}),
          ...(entityType?.trim() ? { entityType: entityType.trim() } : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      const page = buildCursorPage(rows, limit);
      return {
        data: page.data.map((e) => ({
          id: e.id,
          actorId: e.actorId,
          action: e.action,
          entityType: e.entityType,
          entityId: e.entityId,
          metadata:
            e.metadata && typeof e.metadata === 'object' && !Array.isArray(e.metadata)
              ? (e.metadata as Record<string, unknown>)
              : null,
          requestId: e.requestId,
          createdAt: e.createdAt.toISOString(),
        })),
        pagination: page.pagination,
      };
    });
  }
}
