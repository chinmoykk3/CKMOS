export const MAX_OUTBOX_ATTEMPTS = 5;
export const BASE_BACKOFF_MS = 1000;
export const MAX_BACKOFF_MS = 5 * 60 * 1000;

/**
 * Exponential backoff delay with optional deterministic jitter factor (0..1).
 */
export function computeRetryBackoffMs(attempt: number, jitterFactor = 0): number {
  const safeAttempt = Math.max(1, Math.trunc(attempt));
  const raw = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** (safeAttempt - 1));
  const clampedJitter = Math.min(1, Math.max(0, jitterFactor));
  // Up to +25% jitter to avoid thundering herds during provider recovery
  return Math.round(raw * (1 + clampedJitter * 0.25));
}

export function resolveOutboxStatus(
  attemptsAfterRun: number,
  allSucceeded: boolean,
): 'PUBLISHED' | 'PENDING' | 'FAILED' {
  if (allSucceeded) return 'PUBLISHED';
  if (attemptsAfterRun >= MAX_OUTBOX_ATTEMPTS) return 'FAILED';
  return 'PENDING';
}

export function formatDeliveryError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw.slice(0, 500);
}
