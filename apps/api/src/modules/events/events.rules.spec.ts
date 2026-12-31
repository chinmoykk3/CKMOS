import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canRsvpEvent, isValidEventDateRange } from './events.rules';

test('isValidEventDateRange accepts single-day and multi-day ranges and rejects inverted dates', () => {
  assert.equal(isValidEventDateRange('2027-01-10', '2027-01-10'), true);
  assert.equal(isValidEventDateRange('2027-01-10', '2027-01-12'), true);
  assert.equal(isValidEventDateRange('2027-01-12', '2027-01-10'), false);
  assert.equal(isValidEventDateRange('invalid', '2027-01-10'), false);
});

test('canRsvpEvent enforces SCHEDULED status and optional capacity limit', () => {
  assert.equal(canRsvpEvent('SCHEDULED', null, 500), true);
  assert.equal(canRsvpEvent('SCHEDULED', 50, 49), true);
  assert.equal(canRsvpEvent('SCHEDULED', 50, 50), false);
  assert.equal(canRsvpEvent('CANCELLED', 50, 0), false);
});
