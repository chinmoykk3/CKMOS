import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';
import {
  formatDeliveryError,
  MAX_OUTBOX_ATTEMPTS,
  resolveOutboxStatus,
} from './outbox-dispatcher.util';
import {
  decryptSecret,
  signWebhookPayload,
  validateWebhookUrl,
} from './webhook-signing';

const DISPATCH_BATCH_SIZE = 50;
const REQUEST_TIMEOUT_MS = 10_000;

export interface DispatchSummary {
  eventsProcessed: number;
  deliveriesSucceeded: number;
  deliveriesFailed: number;
}

@Injectable()
export class OutboxDispatcherService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxDispatcherService.name);
  private timer: NodeJS.Timeout | null = null;
  private isRunning = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    const enabled = this.config.get<string>('OUTBOX_DISPATCH_ENABLED', 'false') === 'true';
    if (!enabled) return;

    const intervalMs = Math.max(
      5000,
      Number(this.config.get<string>('OUTBOX_DISPATCH_INTERVAL_MS', '15000')),
    );
    this.timer = setInterval(() => {
      void this.dispatchPending();
    }, intervalMs);
    this.logger.log(`Outbox dispatcher polling enabled every ${intervalMs}ms`);
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private getEncryptionKey(): string {
    const key = this.config.get<string>('WEBHOOK_SECRET_KEY');
    if (key && key.length >= 16) return key;
    if (process.env.NODE_ENV === 'production') {
      throw new Error('WEBHOOK_SECRET_KEY must be configured in production.');
    }
    return 'ckmos-dev-only-webhook-key-change-me';
  }

  /**
   * Dispatches up to 50 pending OutboxEvent rows to active matching WebhookSubscriptions.
   * Re-validates URLs against SSRF at delivery time and signs every payload with HMAC-SHA256.
   */
  async dispatchPending(tenantIdFilter?: string): Promise<DispatchSummary> {
    if (!this.prisma.isConnected || this.isRunning) {
      return { eventsProcessed: 0, deliveriesSucceeded: 0, deliveriesFailed: 0 };
    }

    this.isRunning = true;
    const summary: DispatchSummary = {
      eventsProcessed: 0,
      deliveriesSucceeded: 0,
      deliveriesFailed: 0,
    };

    try {
      const pendingEvents = await this.prisma.outboxEvent.findMany({
        where: {
          status: 'PENDING',
          attempts: { lt: MAX_OUTBOX_ATTEMPTS },
          ...(tenantIdFilter ? { tenantId: tenantIdFilter } : {}),
        },
        orderBy: { createdAt: 'asc' },
        take: DISPATCH_BATCH_SIZE,
      });

      const isDev = process.env.NODE_ENV !== 'production';
      const encryptionKey = this.getEncryptionKey();

      for (const event of pendingEvents) {
        summary.eventsProcessed += 1;
        const subscriptions = await this.prisma.webhookSubscription.findMany({
          where: {
            tenantId: event.tenantId,
            isActive: true,
            events: { has: event.eventType },
          },
        });

        let allSucceeded = true;

        for (const sub of subscriptions) {
          const urlCheck = validateWebhookUrl(sub.targetUrl, { allowHttpLocalhost: isDev });
          const rawBody = JSON.stringify({
            id: event.id,
            type: event.eventType,
            tenantId: event.tenantId,
            correlationId: event.correlationId,
            occurredAt: event.createdAt.toISOString(),
            data: event.payload,
          });

          if (!urlCheck.ok) {
            allSucceeded = false;
            summary.deliveriesFailed += 1;
            await this.prisma.webhookDelivery.create({
              data: {
                tenantId: event.tenantId,
                subscriptionId: sub.id,
                outboxEventId: event.id,
                eventType: event.eventType,
                status: 'FAILED',
                attempts: 1,
                lastError: `Blocked URL: ${urlCheck.reason}`,
              },
            });
            continue;
          }

          try {
            const secret = decryptSecret(sub.secretEnc, encryptionKey);
            const timestampSec = Math.floor(Date.now() / 1000);
            const signature = signWebhookPayload(secret, timestampSec, rawBody);

            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
            const response = await fetch(urlCheck.normalized, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-CKMOS-Event': event.eventType,
                'X-CKMOS-Delivery': event.id,
                'X-CKMOS-Signature': signature,
              },
              body: rawBody,
              signal: controller.signal,
            }).finally(() => clearTimeout(timeout));

            const ok = response.status >= 200 && response.status < 300;
            if (ok) {
              summary.deliveriesSucceeded += 1;
            } else {
              allSucceeded = false;
              summary.deliveriesFailed += 1;
            }

            await this.prisma.webhookDelivery.create({
              data: {
                tenantId: event.tenantId,
                subscriptionId: sub.id,
                outboxEventId: event.id,
                eventType: event.eventType,
                status: ok ? 'SUCCEEDED' : 'FAILED',
                attempts: 1,
                httpStatus: response.status,
                lastError: ok ? null : `HTTP ${response.status}`,
                deliveredAt: ok ? new Date() : null,
              },
            });
          } catch (err) {
            allSucceeded = false;
            summary.deliveriesFailed += 1;
            await this.prisma.webhookDelivery.create({
              data: {
                tenantId: event.tenantId,
                subscriptionId: sub.id,
                outboxEventId: event.id,
                eventType: event.eventType,
                status: 'FAILED',
                attempts: 1,
                lastError: formatDeliveryError(err),
              },
            });
          }
        }

        const nextAttempts = event.attempts + 1;
        const nextStatus = resolveOutboxStatus(nextAttempts, allSucceeded);
        await this.prisma.outboxEvent.update({
          where: { id: event.id },
          data: {
            attempts: nextAttempts,
            status: nextStatus,
            publishedAt: nextStatus === 'PUBLISHED' ? new Date() : null,
          },
        });
      }
    } finally {
      this.isRunning = false;
    }

    return summary;
  }
}
