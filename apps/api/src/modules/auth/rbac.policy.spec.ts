import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  type AuthActor,
  hasAllPermissions,
  hasPermission,
  hasScopeAccess,
} from './rbac.policy';

const baseActor = (overrides: Partial<AuthActor>): AuthActor => ({
  userId: 'u-1',
  oidcSubject: 'sub-1',
  email: 'user@college.edu',
  displayName: 'Test User',
  tenantId: 't-1',
  roles: [],
  scopes: [],
  ...overrides,
});

describe('RBAC and contextual scope policy', () => {
  it('blocks PLATFORM_OPERATOR from reading tenant student or finance data', () => {
    const operator = baseActor({ roles: ['PLATFORM_OPERATOR'] });
    assert.equal(hasPermission(operator, 'tenant:manage'), true);
    assert.equal(hasPermission(operator, 'student:read'), false);
    assert.equal(hasPermission(operator, 'finance:read'), false);
  });

  it('restricts result publication and refunds to authorized roles', () => {
    const faculty = baseActor({ roles: ['FACULTY'] });
    const examCtrl = baseActor({ roles: ['EXAM_CONTROLLER'] });
    const finance = baseActor({ roles: ['FINANCE_OFFICER'] });

    assert.equal(hasPermission(faculty, 'exam:marks_write'), true);
    assert.equal(hasPermission(faculty, 'exam:result_publish'), false);
    assert.equal(hasPermission(examCtrl, 'exam:result_publish'), true);
    assert.equal(hasPermission(finance, 'finance:refund'), true);
    assert.equal(hasAllPermissions(finance, ['finance:read', 'exam:result_publish']), false);
  });

  it('denies cross-tenant access even for SUPER_ADMIN', () => {
    const admin = baseActor({
      tenantId: 't-1',
      roles: ['SUPER_ADMIN'],
      scopes: [{ scopeType: 'TENANT', scopeId: 't-1' }],
    });
    assert.equal(hasScopeAccess(admin, { tenantId: 't-1', departmentId: 'd-cse' }), true);
    assert.equal(hasScopeAccess(admin, { tenantId: 't-2', departmentId: 'd-cse' }), false);
  });

  it('restricts HOD to assigned department and STUDENT to own record', () => {
    const hod = baseActor({
      tenantId: 't-1',
      roles: ['HOD'],
      scopes: [{ scopeType: 'DEPARTMENT', scopeId: 'd-cse' }],
    });
    assert.equal(hasScopeAccess(hod, { tenantId: 't-1', departmentId: 'd-cse' }), true);
    assert.equal(hasScopeAccess(hod, { tenantId: 't-1', departmentId: 'd-ece' }), false);

    const student = baseActor({
      tenantId: 't-1',
      roles: ['STUDENT'],
      studentId: 's-100',
    });
    assert.equal(hasScopeAccess(student, { tenantId: 't-1', studentId: 's-100' }), true);
    assert.equal(hasScopeAccess(student, { tenantId: 't-1', studentId: 's-200' }), false);
  });
});
