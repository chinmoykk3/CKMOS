import { Controller, ForbiddenException, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { OutboxQueueService } from './outbox-queue.service';

@ApiTags('queue')
@ApiBearerAuth()
@RequirePermissions('workflow:manage')
@Controller('queue')
export class QueueController {
  constructor(private readonly outboxQueue: OutboxQueueService) {}

  private assertAdmin(actor: AuthActor | undefined) {
    if (actor && resolveAccessTier(actor) !== 'admin') {
      throw new ForbiddenException({
        code: 'QUEUE_ADMIN_REQUIRED',
        message: 'Queue operations are restricted to administrators.',
      });
    }
  }

  @Get('stats')
  getStats(@CurrentActor() actor: AuthActor | undefined) {
    this.assertAdmin(actor);
    return this.outboxQueue.getStats();
  }

  @Post('relay')
  triggerRelay(@CurrentActor() actor: AuthActor | undefined) {
    this.assertAdmin(actor);
    return this.outboxQueue.relayPending();
  }
}
