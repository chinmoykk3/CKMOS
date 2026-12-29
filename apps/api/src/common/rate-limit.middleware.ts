import type { NextFunction, Request, Response } from 'express';

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSec: number;
}

interface WindowBucket {
  count: number;
  resetAtMs: number;
}

/**
 * Lightweight fixed-window rate limiter keyed per client IP/actor.
 * For multi-replica production deployments, swap backing store to Redis.
 */
export class FixedWindowRateLimiter {
  private readonly buckets = new Map<string, WindowBucket>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly maxKeys = 10_000,
  ) {}

  check(key: string, nowMs = Date.now()): RateLimitDecision {
    const existing = this.buckets.get(key);
    if (!existing || existing.resetAtMs <= nowMs) {
      if (this.buckets.size >= this.maxKeys) {
        this.prune(nowMs);
      }
      const resetAtMs = nowMs + this.windowMs;
      this.buckets.set(key, { count: 1, resetAtMs });
      return {
        allowed: true,
        limit: this.limit,
        remaining: Math.max(0, this.limit - 1),
        resetAtMs,
        retryAfterSec: 0,
      };
    }

    if (existing.count >= this.limit) {
      return {
        allowed: false,
        limit: this.limit,
        remaining: 0,
        resetAtMs: existing.resetAtMs,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      limit: this.limit,
      remaining: Math.max(0, this.limit - existing.count),
      resetAtMs: existing.resetAtMs,
      retryAfterSec: 0,
    };
  }

  private prune(nowMs: number) {
    for (const [k, bucket] of this.buckets.entries()) {
      if (bucket.resetAtMs <= nowMs) {
        this.buckets.delete(k);
      }
    }
    if (this.buckets.size >= this.maxKeys) {
      this.buckets.clear();
    }
  }
}

export function createRateLimitMiddleware(options?: {
  limit?: number;
  windowMs?: number;
}) {
  const limit = options?.limit ?? Number(process.env.API_RATE_LIMIT_MAX || '240');
  const windowMs = options?.windowMs ?? Number(process.env.API_RATE_LIMIT_WINDOW_MS || '60000');
  const limiter = new FixedWindowRateLimiter(limit, windowMs);

  return (req: Request & { requestId?: string }, res: Response, next: NextFunction) => {
    if (req.path === '/api/v1/health') {
      next();
      return;
    }
    const clientKey = req.ip || req.socket.remoteAddress || 'unknown';
    const decision = limiter.check(clientKey);

    res.setHeader('X-RateLimit-Limit', String(decision.limit));
    res.setHeader('X-RateLimit-Remaining', String(decision.remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(decision.resetAtMs / 1000)));

    if (!decision.allowed) {
      res.setHeader('Retry-After', String(decision.retryAfterSec));
      res.status(429).json({
        code: 'RATE_LIMIT_EXCEEDED',
        message: `Too many requests. Try again in ${decision.retryAfterSec}s.`,
        requestId: req.requestId || 'unknown',
      });
      return;
    }
    next();
  };
}
