import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FixedWindowRateLimiter } from './rate-limit.middleware';

describe('FixedWindowRateLimiter', () => {
  it('allows requests up to limit and blocks with retryAfterSec', () => {
    const limiter = new FixedWindowRateLimiter(2, 60_000);
    const t0 = 1_700_000_000_000;

    const r1 = limiter.check('ip-1', t0);
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);

    const r2 = limiter.check('ip-1', t0 + 1000);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);

    const r3 = limiter.check('ip-1', t0 + 2000);
    assert.equal(r3.allowed, false);
    assert.equal(r3.retryAfterSec, 58);
  });

  it('isolates clients and resets after window expires', () => {
    const limiter = new FixedWindowRateLimiter(1, 10_000);
    const t0 = 1_700_000_000_000;

    assert.equal(limiter.check('ip-a', t0).allowed, true);
    assert.equal(limiter.check('ip-a', t0 + 1000).allowed, false);
    assert.equal(limiter.check('ip-b', t0 + 1000).allowed, true);
    assert.equal(limiter.check('ip-a', t0 + 10_001).allowed, true);
  });
});
