import { Body, Controller, ForbiddenException, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { CreateNotificationDto } from './dto/notification.dto';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly dispatcher: NotificationDispatcherService,
  ) {}

  private assertAdmin(actor: AuthActor | undefined) {
    if (actor && resolveAccessTier(actor) !== 'admin') {
      throw new ForbiddenException({
        code: 'NOTIFICATION_ADMIN_REQUIRED',
        message: 'Global notification publishing and provider settings are restricted to administrators.',
      });
    }
  }

  @Get('providers')
  @RequirePermissions('workflow:manage')
  getProviders(@CurrentActor() actor: AuthActor | undefined) {
    this.assertAdmin(actor);
    return this.dispatcher.getProviderStatus();
  }

  @Get()
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'unreadOnly', required: false })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  list(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('unreadOnly') unreadOnly?: string,
    @Query('category') category?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('tenant') tenant?: string,
  ) {
    return this.notifications.list({
      unreadOnly: unreadOnly === 'true',
      category,
      cursor,
      limit,
      tenant,
      actor,
    });
  }

  @Post()
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  create(
    @Body() dto: CreateNotificationDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    this.assertAdmin(actor);
    return this.notifications.create(dto, actor?.userId, req.requestId, tenant);
  }

  @Post('read-all')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  markAllRead(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenant?: string,
  ) {
    return this.notifications.markAllRead(tenant, actor);
  }

  @Post(':id/read')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  markRead(@Param('id') id: string, @Query('tenant') tenant?: string) {
    return this.notifications.markRead(id, tenant);
  }
}
