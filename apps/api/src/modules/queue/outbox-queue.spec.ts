import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildOutboxJobId,
  DEFAULT_QUEUE_JOB_OPTIONS,
  parseRedisConnectionParams,
} from './outbox-queue.util';

test('buildOutboxJobId returns deterministic prefixed IDs', () => {
  assert.equal(buildOutboxJobId('wf', 'evt-123'), 'wf-evt-123');
  assert.equal(buildOutboxJobId('wh', ' evt-123 '), 'wh-evt-123');
  assert.throws(() => buildOutboxJobId('wf', '   '), /non-empty/);
});

test('parseRedisConnectionParams parses redis:// and rediss:// URLs', () => {
  const local = parseRedisConnectionParams('redis://localhost:6379/2');
  assert.equal(local.host, 'localhost');
  assert.equal(local.port, 6379);
  assert.equal(local.db, 2);
  assert.equal(local.tls, undefined);
  assert.equal(local.maxRetriesPerRequest, null);

  const secure = parseRedisConnectionParams('rediss://user:p%40ss@cache.uni.edu:6380');
  assert.equal(secure.host, 'cache.uni.edu');
  assert.equal(secure.port, 6380);
  assert.equal(secure.username, 'user');
  assert.equal(secure.password, 'p@ss');
  assert.deepEqual(secure.tls, {});
});

test('parseRedisConnectionParams rejects invalid protocols and ports', () => {
  assert.throws(() => parseRedisConnectionParams('http://localhost:6379'), /Unsupported Redis protocol/);
  assert.throws(() => parseRedisConnectionParams('redis://localhost:99999'), /Invalid URL|Invalid Redis port/);
  assert.throws(() => parseRedisConnectionParams('redis://localhost:6379/not-a-db'), /Invalid Redis database index/);
});

test('DEFAULT_QUEUE_JOB_OPTIONS configures exponential backoff retries', () => {
  assert.equal(DEFAULT_QUEUE_JOB_OPTIONS.attempts, 5);
  assert.deepEqual(DEFAULT_QUEUE_JOB_OPTIONS.backoff, {
    type: 'exponential',
    delay: 2000,
  });
});
