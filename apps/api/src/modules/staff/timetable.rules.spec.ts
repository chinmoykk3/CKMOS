import assert from 'node:assert/strict';
import { test } from 'node:test';
import { doTimeRangesOverlap, isValidTimeRange } from './timetable.rules';

test('isValidTimeRange validates HH:MM 24h format and positive duration', () => {
  assert.equal(isValidTimeRange('09:00', '10:00'), true);
  assert.equal(isValidTimeRange('10:00', '10:00'), false);
  assert.equal(isValidTimeRange('11:00', '10:00'), false);
  assert.equal(isValidTimeRange('25:00', '26:00'), false);
});

test('doTimeRangesOverlap detects overlapping slots and allows back-to-back classes', () => {
  assert.equal(doTimeRangesOverlap('09:00', '10:00', '09:30', '10:30'), true);
  assert.equal(doTimeRangesOverlap('09:00', '11:00', '09:30', '10:00'), true);
  assert.equal(doTimeRangesOverlap('09:00', '10:00', '10:00', '11:00'), false);
  assert.equal(doTimeRangesOverlap('14:00', '15:00', '09:00', '10:00'), false);
});
