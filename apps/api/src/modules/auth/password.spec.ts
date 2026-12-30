import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hashPassword, verifyPassword } from './password';

test('hashes and verifies passwords with unique random salts', () => {
  const hashA = hashPassword('Admin@12345');
  const hashB = hashPassword('Admin@12345');

  assert.notEqual(hashA, hashB);
  assert.match(hashA, /^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/);
  assert.equal(verifyPassword('Admin@12345', hashA), true);
  assert.equal(verifyPassword('Admin@12345', hashB), true);
  assert.equal(verifyPassword('Wrong@12345', hashA), false);
});

test('rejects empty, null, or malformed stored hashes', () => {
  const hash = hashPassword('Teacher@12345');
  assert.equal(verifyPassword('', hash), false);
  assert.equal(verifyPassword('Teacher@12345', null), false);
  assert.equal(verifyPassword('Teacher@12345', 'plain:abc:def'), false);
  assert.equal(verifyPassword('Teacher@12345', 'scrypt:bad'), false);
});
