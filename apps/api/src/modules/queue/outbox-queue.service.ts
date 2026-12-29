import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker, type Job } from 'bullmq';
import { PrismaService } from '../../prisma/prisma.service';
import { OutboxDispatcherService } from '../webhooks/outbox-dispatcher.service';
import { OutboxRouterService } from '../workflows/outbox-router.service';
import {
  buildOutboxJobId,
  DEFAULT_QUEUE_JOB_OPTIONS,
  type OutboxJobPayload,
  parseRedisConnectionParams,
  QUEUE_NAMES,
} from './outbox-queue.util';

const RELAY_BATCH_SIZE = 50;
const WORKER_CONCURRENCY = 5;

export interface QueueCounts {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

export interface QueueStatsResponse {
  enabled: boolean;
  redisConfigured: boolean;
  connected: boolean;
  queues: {
    workflowRouter: QueueCounts | null;
    webhookDispatch: QueueCounts | null;
  };
}

@Injectable()
export class OutboxQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxQueueService.name);
  private workflowQueue: Queue<OutboxJobPayload> | null = null;
  private webhookQueue: Queue<OutboxJobPayload> | null = null;
  private workflowWorker: Worker<OutboxJobPayload> | null = null;
  private webhookWorker: Worker<OutboxJobPayload> | null = null;
  private relayTimer: NodeJS.Timeout | null = null;
  private relaying = false;
  private enabled = false;
  private redisConfigured = false;
  private connected = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly outboxRouter: OutboxRouterService,
    private readonly outboxDispatcher: OutboxDispatcherService,
  ) {}

  async onModuleInit() {
    const redisUrl = this.config.get<string>('REDIS_URL');
    const flag = this.config.get<string>('QUEUE_ENABLED', 'true');
    this.redisConfigured = Boolean(redisUrl);
    if (!redisUrl || flag === 'false') {
      this.logger.log('BullMQ workers disabled (REDIS_URL unset or QUEUE_ENABLED=false).');
      return;
    }

    let connection;
    try {
      connection = parseRedisConnectionParams(redisUrl);
    } catch (err) {
      this.logger.error(`Invalid REDIS_URL; skipping BullMQ init: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }

    this.enabled = true;
    this.workflowQueue = new Queue<OutboxJobPayload>(QUEUE_NAMES.workflowRouter, {
      connection,
      defaultJobOptions: DEFAULT_QUEUE_JOB_OPTIONS,
    });
    this.webhookQueue = new Queue<OutboxJobPayload>(QUEUE_NAMES.webhookDispatch, {
      connection,
      defaultJobOptions: DEFAULT_QUEUE_JOB_OPTIONS,
    });

    this.workflowWorker = new Worker<OutboxJobPayload>(
      QUEUE_NAMES.workflowRouter,
      async (job) => this.handleWorkflowJob(job),
      { connection, concurrency: WORKER_CONCURRENCY },
    );

    this.webhookWorker = new Worker<OutboxJobPayload>(
      QUEUE_NAMES.webhookDispatch,
      async (job) => this.handleWebhookJob(job),
      { connection, concurrency: WORKER_CONCURRENCY },
    );

    const onError = (scope: string) => (err: Error) => {
      this.connected = false;
      this.logger.warn(`BullMQ ${scope} error: ${err.message}`);
    };
    this.workflowQueue.on('error', onError('workflowQueue'));
    this.webhookQueue.on('error', onError('webhookQueue'));
    this.workflowWorker.on('error', onError('workflowWorker'));
    this.webhookWorker.on('error', onError('webhookWorker'));

    this.workflowWorker.on('ready', () => {
      this.connected = true;
    });
    this.webhookWorker.on('ready', () => {
      this.connected = true;
    });

    this.webhookWorker.on('failed', (job, err) => {
      void this.handleWebhookFinalFailure(job, err);
    });

    const intervalMs = Math.max(
      2000,
      Number(this.config.get<string>('OUTBOX_RELAY_INTERVAL_MS', '5000')),
    );
    this.relayTimer = setInterval(() => {
      void this.relayPending();
    }, intervalMs);

    this.logger.log(
      `BullMQ workers initialized (${QUEUE_NAMES.workflowRouter}, ${QUEUE_NAMES.webhookDispatch}); relay every ${intervalMs}ms`,
    );
  }

  async onModuleDestroy() {
    if (this.relayTimer) {
      clearInterval(this.relayTimer);
      this.relayTimer = null;
    }
    await Promise.allSettled([
      this.workflowWorker?.close(),
      this.webhookWorker?.close(),
      this.workflowQueue?.close(),
      this.webhookQueue?.close(),
    ]);
    this.workflowWorker = null;
    this.webhookWorker = null;
    this.workflowQueue = null;
    this.webhookQueue = null;
    this.connected = false;
  }

  private async handleWorkflowJob(job: Job<OutboxJobPayload>) {
    if (!this.prisma.isConnected) {
      throw new Error('Database unavailable for workflow routing job');
    }
    return this.outboxRouter.processEventById(job.data.outboxEventId, job.data.tenantId);
  }

  private async handleWebhookJob(job: Job<OutboxJobPayload>) {
    if (!this.prisma.isConnected) {
      throw new Error('Database unavailable for webhook dispatch job');
    }
    const result = await this.outboxDispatcher.dispatchEventById(
      job.data.outboxEventId,
      job.data.tenantId,
    );
    if (!result.allSucceeded) {
      throw new Error(
        `Webhook delivery failed for ${result.deliveriesFailed} subscription(s); retrying via BullMQ`,
      );
    }
    return result;
  }

  private async handleWebhookFinalFailure(
    job: Job<OutboxJobPayload> | undefined,
    err: Error,
  ) {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? DEFAULT_QUEUE_JOB_OPTIONS.attempts ?? 5;
    if (job.attemptsMade < maxAttempts) return;

    this.logger.warn(
      `Webhook job ${job.id} exhausted ${job.attemptsMade} attempts: ${err.message}`,
    );
    if (!this.prisma.isConnected) return;
    await this.prisma.outboxEvent
      .update({
        where: { id: job.data.outboxEventId },
        data: { status: 'FAILED' },
      })
      .catch(() => undefined);
  }

  /**
   * Relays PENDING OutboxEvent rows into durable BullMQ queues using deterministic job IDs
   * and marks them QUEUED so subsequent ticks skip already-enqueued records.
   */
  async relayPending(): Promise<{ relayed: number; enabled: boolean }> {
    if (!this.enabled || !this.workflowQueue || !this.webhookQueue || !this.prisma.isConnected || this.relaying) {
      return { relayed: 0, enabled: this.enabled };
    }

    this.relaying = true;
    let relayed = 0;
    try {
      const pending = await this.prisma.outboxEvent.findMany({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'asc' },
        take: RELAY_BATCH_SIZE,
      });

      for (const event of pending) {
        const payload: OutboxJobPayload = {
          outboxEventId: event.id,
          tenantId: event.tenantId,
          eventType: event.eventType,
        };

        await Promise.all([
          this.workflowQueue.add('route-event', payload, {
            jobId: buildOutboxJobId('wf', event.id),
          }),
          this.webhookQueue.add('dispatch-event', payload, {
            jobId: buildOutboxJobId('wh', event.id),
          }),
        ]);

        await this.prisma.outboxEvent.update({
          where: { id: event.id },
          data: { status: 'QUEUED' },
        });
        relayed += 1;
      }
    } catch (err) {
      this.logger.warn(`Outbox relay pass failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.relaying = false;
    }

    return { relayed, enabled: true };
  }

  async getStats(): Promise<QueueStatsResponse> {
    if (!this.enabled || !this.workflowQueue || !this.webhookQueue) {
      return {
        enabled: false,
        redisConfigured: this.redisConfigured,
        connected: false,
        queues: { workflowRouter: null, webhookDispatch: null },
      };
    }

    try {
      const [wfCounts, whCounts] = await Promise.all([
        this.workflowQueue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed'),
        this.webhookQueue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed'),
      ]);
      this.connected = true;
      return {
        enabled: true,
        redisConfigured: this.redisConfigured,
        connected: true,
        queues: {
          workflowRouter: {
            waiting: wfCounts.waiting ?? 0,
            active: wfCounts.active ?? 0,
            completed: wfCounts.completed ?? 0,
            failed: wfCounts.failed ?? 0,
            delayed: wfCounts.delayed ?? 0,
          },
          webhookDispatch: {
            waiting: whCounts.waiting ?? 0,
            active: whCounts.active ?? 0,
            completed: whCounts.completed ?? 0,
            failed: whCounts.failed ?? 0,
            delayed: whCounts.delayed ?? 0,
          },
        },
      };
    } catch {
      this.connected = false;
      return {
        enabled: true,
        redisConfigured: this.redisConfigured,
        connected: false,
        queues: { workflowRouter: null, webhookDispatch: null },
      };
    }
  }
}
