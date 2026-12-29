import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  isPortalSessionToken,
  signPortalSessionToken,
  verifyPortalSessionToken,
} from './session-token';

const SECRET = 'unit-test-session-secret-key-at-least-32-chars';

test('signs and verifies portal session tokens round-trip', () => {
  const token = signPortalSessionToken(
    {
      sub: 'user-1',
      tenantId: 'tenant-1',
      portal: 'faculty',
      email: 'prof@uni.edu',
      displayName: 'Dr. Rao',
      roles: ['FACULTY'],
      scopes: [{ scopeType: 'DEPARTMENT', scopeId: 'dept-1' }],
    },
    SECRET,
    3600,
  );
  assert.equal(isPortalSessionToken(token), true);

  const verified = verifyPortalSessionToken(token, SECRET);
  assert.equal(verified.ok, true);
  if (verified.ok) {
    assert.equal(verified.claims.portal, 'faculty');
    assert.deepEqual(verified.claims.roles, ['FACULTY']);
    assert.equal(verified.claims.email, 'prof@uni.edu');
  }
});

test('rejects tampered, wrong-secret, and expired session tokens', () => {
  const token = signPortalSessionToken(
    {
      sub: 'stu-1',
      tenantId: 'tenant-1',
      portal: 'student',
      email: 's1@uni.edu',
      displayName: 'Student One',
      roles: ['STUDENT'],
      scopes: [{ scopeType: 'STUDENT', scopeId: 'stu-1' }],
      studentId: 'stu-1',
    },
    SECRET,
    60,
  );

  const wrongSecret = verifyPortalSessionToken(token, 'different-secret-key');
  assert.equal(wrongSecret.ok, false);

  const tampered = `${token.slice(0, -2)}aa`;
  assert.equal(verifyPortalSessionToken(tampered, SECRET).ok, false);

  const expired = verifyPortalSessionToken(token, SECRET, Math.floor(Date.now() / 1000) + 3600);
  assert.equal(expired.ok, false);
  if (!expired.ok) {
    assert.match(expired.reason, /expired/i);
  }
});
