export const CANCELLABLE_EXECUTION_STATUSES = [
  'QUEUED',
  'RUNNING',
  'WAITING_FOR_APPROVAL',
  'WAITING_FOR_SCHEDULE',
] as const;

export const REPLAYABLE_EXECUTION_STATUSES = [
  'FAILED',
  'CANCELLED',
  'NEEDS_ATTENTION',
] as const;

export function canCancelExecution(status: string): boolean {
  return (CANCELLABLE_EXECUTION_STATUSES as readonly string[]).includes(status.toUpperCase());
}

export function canReplayExecution(status: string): boolean {
  return (REPLAYABLE_EXECUTION_STATUSES as readonly string[]).includes(status.toUpperCase());
}

/**
 * Produces a bounded, unique correlation ID for a manual replay without stacking suffixes.
 */
export function buildReplayCorrelationId(originalCorrelationId: string, nowMs = Date.now()): string {
  const base = originalCorrelationId.split(':replay:')[0].slice(0, 80);
  return `${base}:replay:${nowMs}`;
}
