import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AuthActor } from './rbac.policy';
import {
  canAccessCourseOffering,
  getActorDepartmentIds,
  isSuperAdmin,
  resolveAccessTier,
} from './scope-filter';

const makeActor = (overrides: Partial<AuthActor>): AuthActor => ({
  userId: 'u-1',
  oidcSubject: 'sub-1',
  email: 'u1@uni.edu',
  displayName: 'User One',
  tenantId: 't-1',
  roles: ['FACULTY'],
  scopes: [],
  ...overrides,
});

test('resolveAccessTier classifies admin, hod, faculty, and student accurately', () => {
  assert.equal(resolveAccessTier(makeActor({ roles: ['SUPER_ADMIN'] })), 'admin');
  assert.equal(resolveAccessTier(makeActor({ roles: ['HOD', 'FACULTY'] })), 'hod');
  assert.equal(resolveAccessTier(makeActor({ roles: ['FACULTY'] })), 'faculty');
  assert.equal(resolveAccessTier(makeActor({ roles: ['STUDENT'] })), 'student');
});

test('canAccessCourseOffering restricts faculty to assigned subjects and HOD to own department', () => {
  const faculty = makeActor({ roles: ['FACULTY'], staffId: 's-1', scopes: [{ scopeType: 'DEPARTMENT', scopeId: 'dept-cse' }] });
  const assigned = new Set(['off-cs101']);

  assert.equal(
    canAccessCourseOffering({
      actor: faculty,
      offeringId: 'off-cs101',
      offeringDepartmentId: 'dept-cse',
      assignedOfferingIds: assigned,
    }),
    true,
  );
  assert.equal(
    canAccessCourseOffering({
      actor: faculty,
      offeringId: 'off-cs202',
      offeringDepartmentId: 'dept-cse',
      assignedOfferingIds: assigned,
    }),
    false,
  );

  const hod = makeActor({ roles: ['HOD'], staffId: 's-hod', scopes: [{ scopeType: 'DEPARTMENT', scopeId: 'dept-cse' }] });
  assert.deepEqual(getActorDepartmentIds(hod), ['dept-cse']);
  assert.equal(
    canAccessCourseOffering({
      actor: hod,
      offeringId: 'off-cs202',
      offeringDepartmentId: 'dept-cse',
      assignedOfferingIds: new Set(),
    }),
    true,
  );
  assert.equal(
    canAccessCourseOffering({
      actor: hod,
      offeringId: 'off-ece101',
      offeringDepartmentId: 'dept-ece',
      assignedOfferingIds: new Set(),
    }),
    false,
  );
});

test('isSuperAdmin allows strictly SUPER_ADMIN role only', () => {
  assert.equal(isSuperAdmin(makeActor({ roles: ['SUPER_ADMIN'] })), true);
  assert.equal(isSuperAdmin(makeActor({ roles: ['REGISTRAR'] })), false);
  assert.equal(isSuperAdmin(makeActor({ roles: ['FINANCE_OFFICER'] })), false);
  assert.equal(isSuperAdmin(makeActor({ roles: ['HOD', 'FACULTY'] })), false);
  assert.equal(isSuperAdmin(makeActor({ roles: ['FACULTY'] })), false);
  assert.equal(isSuperAdmin(makeActor({ roles: ['STUDENT'] })), false);
  assert.equal(isSuperAdmin(makeActor({ roles: ['PLATFORM_OPERATOR'] })), false);
  assert.equal(isSuperAdmin(undefined), false);
});
