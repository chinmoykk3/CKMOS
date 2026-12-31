import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeSubmissionStatus, isValidMarksAwarded } from './assignments.rules';

test('computeSubmissionStatus marks on-time and late submissions accurately', () => {
  assert.equal(computeSubmissionStatus('2027-01-15', '2027-01-14'), 'SUBMITTED');
  assert.equal(computeSubmissionStatus('2027-01-15', '2027-01-15'), 'SUBMITTED');
  assert.equal(computeSubmissionStatus('2027-01-15', '2027-01-16'), 'LATE');
});

test('isValidMarksAwarded enforces integer bounds between 0 and maxMarks', () => {
  assert.equal(isValidMarksAwarded(0, 100), true);
  assert.equal(isValidMarksAwarded(85, 100), true);
  assert.equal(isValidMarksAwarded(100, 100), true);
  assert.equal(isValidMarksAwarded(-1, 100), false);
  assert.equal(isValidMarksAwarded(101, 100), false);
  assert.equal(isValidMarksAwarded(50.5, 100), false);
});
