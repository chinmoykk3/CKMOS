import { Controller, Get, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../auth/auth.decorators';
import { OutboxQueueService } from './outbox-queue.service';

@ApiTags('queue')
@ApiBearerAuth()
@RequirePermissions('workflow:manage')
@Controller('queue')
export class QueueController {
  constructor(private readonly outboxQueue: OutboxQueueService) {}

  @Get('stats')
  getStats() {
    return this.outboxQueue.getStats();
  }

  @Post('relay')
  triggerRelay() {
    return this.outboxQueue.relayPending();
  }
}
