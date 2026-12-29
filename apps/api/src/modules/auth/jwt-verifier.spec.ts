import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyRs256JwtWithJwks } from './jwt-verifier';

function base64Url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function makeSignedToken(
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'],
  payload: Record<string, unknown>,
  kid = 'k-1',
): string {
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid }));
  const body = base64Url(JSON.stringify(payload));
  const sig = sign('RSA-SHA256', Buffer.from(`${header}.${body}`, 'utf8'), privateKey);
  return `${header}.${body}.${base64Url(sig)}`;
}

describe('OIDC RS256 JWT verifier', () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k-1', use: 'sig', alg: 'RS256' };
  const issuer = 'https://auth.myuniversity.edu/realms/ckmos';
  const audience = 'ckmos-api';
  const now = 1767000000;

  it('verifies a valid RS256 token', () => {
    const token = makeSignedToken(privateKey, {
      sub: 'user-123',
      iss: issuer,
      aud: audience,
      exp: now + 300,
      email: 'admin@myuniversity.edu',
    });
    const res = verifyRs256JwtWithJwks(token, [jwk], { issuer, audience, nowSec: now });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.claims.sub, 'user-123');
    }
  });

  it('rejects expired, tampered, wrong-issuer, and wrong-audience tokens', () => {
    const expired = makeSignedToken(privateKey, {
      sub: 'user-123',
      iss: issuer,
      aud: audience,
      exp: now - 10,
    });
    assert.equal(verifyRs256JwtWithJwks(expired, [jwk], { issuer, audience, nowSec: now }).ok, false);

    const wrongIss = makeSignedToken(privateKey, {
      sub: 'user-123',
      iss: 'https://evil.example.com',
      aud: audience,
      exp: now + 300,
    });
    assert.equal(verifyRs256JwtWithJwks(wrongIss, [jwk], { issuer, audience, nowSec: now }).ok, false);

    const wrongAud = makeSignedToken(privateKey, {
      sub: 'user-123',
      iss: issuer,
      aud: 'other-api',
      exp: now + 300,
    });
    assert.equal(verifyRs256JwtWithJwks(wrongAud, [jwk], { issuer, audience, nowSec: now }).ok, false);

    const valid = makeSignedToken(privateKey, {
      sub: 'user-123',
      iss: issuer,
      aud: audience,
      exp: now + 300,
    });
    const tampered = `${valid.slice(0, -4)}AAAA`;
    assert.equal(verifyRs256JwtWithJwks(tampered, [jwk], { issuer, audience, nowSec: now }).ok, false);
  });
});
