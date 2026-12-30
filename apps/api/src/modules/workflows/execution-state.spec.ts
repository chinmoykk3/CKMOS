import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildReplayCorrelationId,
  canCancelExecution,
  canReplayExecution,
} from './execution-state';

test('canCancelExecution allows only active or waiting execution states', () => {
  assert.equal(canCancelExecution('QUEUED'), true);
  assert.equal(canCancelExecution('RUNNING'), true);
  assert.equal(canCancelExecution('WAITING_FOR_APPROVAL'), true);
  assert.equal(canCancelExecution('WAITING_FOR_SCHEDULE'), true);

  assert.equal(canCancelExecution('SUCCEEDED'), false);
  assert.equal(canCancelExecution('FAILED'), false);
  assert.equal(canCancelExecution('CANCELLED'), false);
});

test('canReplayExecution allows only terminal failure or cancelled states', () => {
  assert.equal(canReplayExecution('FAILED'), true);
  assert.equal(canReplayExecution('CANCELLED'), true);
  assert.equal(canReplayExecution('NEEDS_ATTENTION'), true);

  assert.equal(canReplayExecution('QUEUED'), false);
  assert.equal(canReplayExecution('RUNNING'), false);
  assert.equal(canReplayExecution('WAITING_FOR_APPROVAL'), false);
  assert.equal(canReplayExecution('SUCCEEDED'), false);
});

test('buildReplayCorrelationId strips previous replay suffixes and stays bounded', () => {
  const first = buildReplayCorrelationId('evt-abc-123', 1700000000000);
  assert.equal(first, 'evt-abc-123:replay:1700000000000');

  const second = buildReplayCorrelationId(first, 1700000005000);
  assert.equal(second, 'evt-abc-123:replay:1700000005000');

  const long = buildReplayCorrelationId('x'.repeat(200), 123);
  assert.ok(long.length <= 92);
});
