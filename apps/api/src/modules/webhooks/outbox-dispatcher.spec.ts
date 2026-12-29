import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRetryBackoffMs,
  formatDeliveryError,
  MAX_BACKOFF_MS,
  MAX_OUTBOX_ATTEMPTS,
  resolveOutboxStatus,
} from './outbox-dispatcher.util';

describe('outbox webhook dispatcher helpers', () => {
  it('computes bounded exponential backoff with jitter', () => {
    assert.equal(computeRetryBackoffMs(1, 0), 1000);
    assert.equal(computeRetryBackoffMs(2, 0), 2000);
    assert.equal(computeRetryBackoffMs(3, 0), 4000);
    assert.equal(computeRetryBackoffMs(3, 1), 5000);
    assert.equal(computeRetryBackoffMs(50, 0), MAX_BACKOFF_MS);
  });

  it('transitions outbox status cleanly across retries and exhaustion', () => {
    assert.equal(resolveOutboxStatus(1, true), 'PUBLISHED');
    assert.equal(resolveOutboxStatus(1, false), 'PENDING');
    assert.equal(resolveOutboxStatus(MAX_OUTBOX_ATTEMPTS - 1, false), 'PENDING');
    assert.equal(resolveOutboxStatus(MAX_OUTBOX_ATTEMPTS, false), 'FAILED');
  });

  it('truncates excessively long provider error messages', () => {
    const long = new Error('x'.repeat(1000));
    assert.equal(formatDeliveryError(long).length, 500);
  });
});
