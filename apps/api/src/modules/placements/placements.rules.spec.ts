import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildDriveCode,
  canTransitionApplicationStatus,
  isDepartmentEligible,
} from './placements.rules';

test('canTransitionApplicationStatus enforces placement pipeline and terminal states', () => {
  assert.equal(canTransitionApplicationStatus('APPLIED', 'SHORTLISTED'), true);
  assert.equal(canTransitionApplicationStatus('SHORTLISTED', 'OFFERED'), true);
  assert.equal(canTransitionApplicationStatus('OFFERED', 'ACCEPTED'), true);
  assert.equal(canTransitionApplicationStatus('APPLIED', 'ACCEPTED'), false);
  assert.equal(canTransitionApplicationStatus('ACCEPTED', 'REJECTED'), false);
  assert.equal(canTransitionApplicationStatus('REJECTED', 'OFFERED'), false);
});

test('isDepartmentEligible allows open drives and filters restricted departments', () => {
  assert.equal(isDepartmentEligible([], 'ME'), true);
  assert.equal(isDepartmentEligible(['CSE', 'ECE'], 'cse'), true);
  assert.equal(isDepartmentEligible(['CSE', 'ECE'], 'ME'), false);
  assert.equal(isDepartmentEligible(['CSE'], null), false);
});

test('buildDriveCode formats uppercase PLC drive identifiers', () => {
  assert.equal(buildDriveCode(2026, 'Acme Corp', 'ab12'), 'PLC2026-ACMEC-AB12');
});
