import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildTransportPassNumber,
  hasAvailableCapacity,
  parsePositiveOrZeroPaise,
} from './campus.rules';

test('hasAvailableCapacity enforces room and bus seat limits strictly', () => {
  assert.equal(hasAvailableCapacity(2, 0), true);
  assert.equal(hasAvailableCapacity(2, 1), true);
  assert.equal(hasAvailableCapacity(2, 2), false);
  assert.equal(hasAvailableCapacity(2, 3), false);
  assert.equal(hasAvailableCapacity(0, 0), false);
});

test('buildTransportPassNumber formats uppercase BUS pass IDs', () => {
  assert.equal(buildTransportPassNumber(2026, 'r-01', 'ab12cd'), 'BUS2026-R01-AB12CD');
});

test('parsePositiveOrZeroPaise rejects floats and negative strings', () => {
  assert.equal(parsePositiveOrZeroPaise('850000'), 850000n);
  assert.equal(parsePositiveOrZeroPaise('0'), 0n);
  assert.equal(parsePositiveOrZeroPaise(undefined), 0n);
  assert.equal(parsePositiveOrZeroPaise('8500.50'), null);
  assert.equal(parsePositiveOrZeroPaise('-100'), null);
});
