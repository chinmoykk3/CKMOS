import type { JobsOptions } from 'bullmq';

export const QUEUE_NAMES = {
  workflowRouter: 'ckmos-workflow-router',
  webhookDispatch: 'ckmos-webhook-dispatch',
} as const;

export type QueueKind = 'wf' | 'wh';

export interface OutboxJobPayload {
  outboxEventId: string;
  tenantId: string;
  eventType: string;
}

export interface RedisConnectionParams {
  host: string;
  port: number;
  password?: string;
  username?: string;
  db?: number;
  tls?: Record<string, never>;
  maxRetriesPerRequest: null;
  enableReadyCheck: false;
}

export const DEFAULT_QUEUE_JOB_OPTIONS: JobsOptions = {
  attempts: 5,
  backoff: {
    type: 'exponential',
    delay: 2000,
  },
  removeOnComplete: 500,
  removeOnFail: 200,
};

/**
 * Deterministic BullMQ job ID so re-relaying an OutboxEvent is strictly idempotent.
 */
export function buildOutboxJobId(kind: QueueKind, outboxEventId: string): string {
  const cleanId = outboxEventId.trim();
  if (!cleanId) {
    throw new Error('outboxEventId must be non-empty');
  }
  return `${kind}-${cleanId}`;
}

/**
 * Parses a Redis URL (`redis://` or `rediss://`) into BullMQ/ioredis connection params.
 */
export function parseRedisConnectionParams(redisUrl: string): RedisConnectionParams {
  const parsed = new URL(redisUrl);
  if (parsed.protocol !== 'redis:' && parsed.protocol !== 'rediss:') {
    throw new Error(`Unsupported Redis protocol "${parsed.protocol}" (expected redis: or rediss:)`);
  }

  const port = parsed.port ? Number(parsed.port) : 6379;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid Redis port "${parsed.port}"`);
  }

  const dbPath = parsed.pathname.replace(/^\/+/, '');
  const db = dbPath ? Number(dbPath) : undefined;
  if (db !== undefined && (!Number.isInteger(db) || db < 0)) {
    throw new Error(`Invalid Redis database index "${dbPath}"`);
  }

  return {
    host: parsed.hostname || '127.0.0.1',
    port,
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(db !== undefined ? { db } : {}),
    ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  };
}
