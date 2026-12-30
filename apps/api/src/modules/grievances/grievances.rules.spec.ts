import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildTicketNumber,
  canTransitionGrievanceStatus,
  defaultAssigneeRoleForCategory,
} from './grievances.rules';

test('canTransitionGrievanceStatus enforces ticket lifecycle and terminal CLOSED', () => {
  assert.equal(canTransitionGrievanceStatus('OPEN', 'IN_REVIEW'), true);
  assert.equal(canTransitionGrievanceStatus('OPEN', 'RESOLVED'), true);
  assert.equal(canTransitionGrievanceStatus('RESOLVED', 'IN_REVIEW'), true);
  assert.equal(canTransitionGrievanceStatus('RESOLVED', 'CLOSED'), true);
  assert.equal(canTransitionGrievanceStatus('CLOSED', 'OPEN'), false);
  assert.equal(canTransitionGrievanceStatus('CLOSED', 'IN_REVIEW'), false);
});

test('buildTicketNumber formats uppercase GRV identifiers cleanly', () => {
  assert.equal(buildTicketNumber(2026, 'academic', 'a1b2c3'), 'GRV2026-ACA-A1B2C3');
  assert.equal(buildTicketNumber(2026, 'it', '99zz11'), 'GRV2026-IT-99ZZ11');
});

test('defaultAssigneeRoleForCategory routes specialized tickets to responsible roles', () => {
  assert.equal(defaultAssigneeRoleForCategory('EXAM'), 'EXAM_CONTROLLER');
  assert.equal(defaultAssigneeRoleForCategory('FINANCE'), 'FINANCE_OFFICER');
  assert.equal(defaultAssigneeRoleForCategory('ACADEMIC'), 'HOD');
  assert.equal(defaultAssigneeRoleForCategory('HOSTEL'), 'REGISTRAR');
});
