import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type {
  CreateWebhookSubscriptionResponse,
  WebhookSubscriptionDto,
} from '@ckmos/shared-types';
import { RequirePermissions } from '../auth/auth.decorators';
import {
  CreateWebhookSubscriptionDto,
  ListWebhookDeliveriesQueryDto,
} from './dto/webhook.dto';
import { OutboxDispatcherService, type DispatchSummary } from './outbox-dispatcher.service';
import { WebhooksService } from './webhooks.service';

@ApiTags('webhooks')
@ApiBearerAuth()
@RequirePermissions('webhook:manage')
@Controller('webhooks')
export class WebhooksController {
  constructor(
    private readonly webhooks: WebhooksService,
    private readonly dispatcher: OutboxDispatcherService,
  ) {}

  @Post('subscriptions')
  @ApiQuery({ name: 'tenant', required: false, description: 'Dev-only tenant slug override' })
  create(
    @Body() dto: CreateWebhookSubscriptionDto,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<CreateWebhookSubscriptionResponse> {
    return this.webhooks.create(dto, req.requestId, tenant);
  }

  @Get('subscriptions')
  @ApiQuery({ name: 'tenant', required: false, description: 'Dev-only tenant slug override' })
  list(@Query('tenant') tenant?: string): Promise<WebhookSubscriptionDto[]> {
    return this.webhooks.list(tenant);
  }

  @Post('subscriptions/:id/revoke')
  @ApiQuery({ name: 'tenant', required: false, description: 'Dev-only tenant slug override' })
  revoke(
    @Param('id') id: string,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<WebhookSubscriptionDto> {
    return this.webhooks.revoke(id, req.requestId, tenant);
  }

  @Get('deliveries')
  listDeliveries(@Query() query: ListWebhookDeliveriesQueryDto) {
    return this.webhooks.listDeliveries(query);
  }

  @Post('dispatch-pending')
  dispatchPending(): Promise<DispatchSummary> {
    return this.dispatcher.dispatchPending();
  }
}
