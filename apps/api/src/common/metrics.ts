import type { NextFunction, Request, Response } from 'express';

const DURATION_BUCKETS_MS = [10, 50, 100, 250, 500, 1000, 5000] as const;
const MAX_ROUTE_LABELS = 200;

/**
 * Normalizes URL paths to bound metric label cardinality (UUIDs and numeric IDs -> :id).
 */
export function normalizeRoutePath(rawPath: string): string {
  const pathOnly = rawPath.split('?')[0] || '/';
  return pathOnly
    .replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
      ':id',
    )
    .replace(/\/\d+(?=\/|$)/g, '/:id');
}

export interface RouteSnapshot {
  method: string;
  route: string;
  statusClass: string;
  count: number;
  sumMs: number;
}

export class RequestMetricsRegistry {
  private readonly startedAtMs = Date.now();
  private readonly counters = new Map<string, { method: string; route: string; statusClass: string; count: number; sumMs: number }>();
  private readonly buckets = new Map<number, number>();
  private totalCount = 0;
  private totalErrors = 0;
  private totalSumMs = 0;

  constructor() {
    for (const b of DURATION_BUCKETS_MS) {
      this.buckets.set(b, 0);
    }
  }

  record(method: string, rawPath: string, statusCode: number, durationMs: number): void {
    const safeMs = Math.max(0, Number.isFinite(durationMs) ? durationMs : 0);
    const statusClass = `${Math.floor(statusCode / 100)}xx`;
    const normalized = normalizeRoutePath(rawPath);
    const key = `${method.toUpperCase()}|${normalized}|${statusClass}`;

    this.totalCount += 1;
    this.totalSumMs += safeMs;
    if (statusCode >= 400) this.totalErrors += 1;

    for (const b of DURATION_BUCKETS_MS) {
      if (safeMs <= b) {
        this.buckets.set(b, (this.buckets.get(b) ?? 0) + 1);
      }
    }

    const existing = this.counters.get(key);
    if (existing) {
      existing.count += 1;
      existing.sumMs += safeMs;
      return;
    }

    if (this.counters.size >= MAX_ROUTE_LABELS) {
      const overflowKey = `${method.toUpperCase()}|/other|${statusClass}`;
      const overflow = this.counters.get(overflowKey);
      if (overflow) {
        overflow.count += 1;
        overflow.sumMs += safeMs;
      } else {
        this.counters.set(overflowKey, {
          method: method.toUpperCase(),
          route: '/other',
          statusClass,
          count: 1,
          sumMs: safeMs,
        });
      }
      return;
    }

    this.counters.set(key, {
      method: method.toUpperCase(),
      route: normalized,
      statusClass,
      count: 1,
      sumMs: safeMs,
    });
  }

  getJsonSnapshot() {
    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAtMs) / 1000),
      totalRequests: this.totalCount,
      totalErrors: this.totalErrors,
      avgDurationMs: this.totalCount > 0 ? Number((this.totalSumMs / this.totalCount).toFixed(2)) : 0,
      routes: Array.from(this.counters.values())
        .map((r) => ({
          ...r,
          avgDurationMs: r.count > 0 ? Number((r.sumMs / r.count).toFixed(2)) : 0,
        }))
        .sort((a, b) => b.count - a.count),
    };
  }

  toPrometheusText(): string {
    const lines: string[] = [
      '# HELP ckmos_process_uptime_seconds Process uptime in seconds.',
      '# TYPE ckmos_process_uptime_seconds gauge',
      `ckmos_process_uptime_seconds ${Math.floor((Date.now() - this.startedAtMs) / 1000)}`,
      '# HELP ckmos_http_requests_total Total HTTP requests handled.',
      '# TYPE ckmos_http_requests_total counter',
    ];

    for (const entry of this.counters.values()) {
      lines.push(
        `ckmos_http_requests_total{method="${entry.method}",route="${entry.route}",status="${entry.statusClass}"} ${entry.count}`,
      );
    }

    lines.push(
      '# HELP ckmos_http_errors_total Total HTTP 4xx and 5xx responses.',
      '# TYPE ckmos_http_errors_total counter',
      `ckmos_http_errors_total ${this.totalErrors}`,
      '# HELP ckmos_http_request_duration_ms HTTP request latency histogram in milliseconds.',
      '# TYPE ckmos_http_request_duration_ms histogram',
    );

    for (const b of DURATION_BUCKETS_MS) {
      lines.push(`ckmos_http_request_duration_ms_bucket{le="${b}"} ${this.buckets.get(b) ?? 0}`);
    }
    lines.push(`ckmos_http_request_duration_ms_bucket{le="+Inf"} ${this.totalCount}`);
    lines.push(`ckmos_http_request_duration_ms_sum ${this.totalSumMs.toFixed(2)}`);
    lines.push(`ckmos_http_request_duration_ms_count ${this.totalCount}`);

    return `${lines.join('\n')}\n`;
  }
}

export const globalMetricsRegistry = new RequestMetricsRegistry();

export function createMetricsMiddleware(registry = globalMetricsRegistry) {
  return (req: Request, res: Response, next: NextFunction) => {
    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      registry.record(req.method, req.originalUrl || req.url, res.statusCode, elapsedMs);
    });
    next();
  };
}
