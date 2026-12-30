import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildCronCorrelationId,
  getLocalCronParts,
  matchesCronExpression,
} from './cron-match';

test('matchesCronExpression handles monthly, step, range, and list expressions', () => {
  // 2026-12-01T02:30:00Z == 2026-12-01 08:00 Asia/Kolkata (UTC+05:30, Tuesday=2)
  const dt = new Date('2026-12-01T02:30:00Z');
  assert.equal(matchesCronExpression('0 8 1 * *', dt, 'Asia/Kolkata'), true);
  assert.equal(matchesCronExpression('0 8 1 * *', dt, 'UTC'), false);
  assert.equal(matchesCronExpression('*/15 8 * * 1-5', dt, 'Asia/Kolkata'), true);
  assert.equal(matchesCronExpression('0,30 8 1,15 12 *', dt, 'Asia/Kolkata'), true);
  assert.equal(matchesCronExpression('0 9 1 * *', dt, 'Asia/Kolkata'), false);
  assert.equal(matchesCronExpression('invalid cron', dt, 'UTC'), false);
});

test('getLocalCronParts and buildCronCorrelationId create deterministic minute buckets', () => {
  const dt = new Date('2026-12-01T02:30:45Z');
  const parts = getLocalCronParts(dt, 'Asia/Kolkata');
  assert.equal(parts.bucketKey, '2026-12-01T08:00');
  assert.equal(
    buildCronCorrelationId('ver-1', parts.bucketKey),
    'cron:ver-1:2026-12-01T08:00',
  );
});
