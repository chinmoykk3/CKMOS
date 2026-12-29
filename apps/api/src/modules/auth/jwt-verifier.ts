import { createPublicKey, verify, type JsonWebKey } from 'node:crypto';

export interface VerifiedJwtClaims {
  sub: string;
  iss: string;
  aud: string | string[];
  exp: number;
  nbf?: number;
  email?: string;
  name?: string;
  preferred_username?: string;
  [key: string]: unknown;
}

interface JwksKey extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

/**
 * Verifies an RS256 OIDC JWT against a JWK set using Node native crypto (zero external deps).
 */
export function verifyRs256JwtWithJwks(
  token: string,
  jwks: JwksKey[],
  expected: { issuer: string; audience: string; nowSec?: number },
): { ok: true; claims: VerifiedJwtClaims } | { ok: false; reason: string } {
  const segments = token.split('.');
  if (segments.length !== 3) {
    return { ok: false, reason: 'Malformed JWT.' };
  }

  let header: { alg?: string; kid?: string };
  let claims: VerifiedJwtClaims;
  try {
    header = JSON.parse(base64UrlDecode(segments[0]).toString('utf8'));
    claims = JSON.parse(base64UrlDecode(segments[1]).toString('utf8'));
  } catch {
    return { ok: false, reason: 'JWT header or payload is not valid JSON.' };
  }

  if (header.alg !== 'RS256') {
    return { ok: false, reason: 'Unsupported JWT signing algorithm.' };
  }

  const key = jwks.find((k) => (!header.kid || k.kid === header.kid) && k.kty === 'RSA');
  if (!key) {
    return { ok: false, reason: 'No matching signing key found in JWKS.' };
  }

  const publicKey = createPublicKey({ key, format: 'jwk' });
  const signingInput = Buffer.from(`${segments[0]}.${segments[1]}`, 'utf8');
  const signature = base64UrlDecode(segments[2]);
  const validSig = verify('RSA-SHA256', signingInput, publicKey, signature);
  if (!validSig) {
    return { ok: false, reason: 'Invalid JWT signature.' };
  }

  const now = expected.nowSec ?? Math.floor(Date.now() / 1000);
  if (claims.iss !== expected.issuer) {
    return { ok: false, reason: 'JWT issuer mismatch.' };
  }
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(expected.audience)) {
    return { ok: false, reason: 'JWT audience mismatch.' };
  }
  if (typeof claims.exp !== 'number' || claims.exp <= now) {
    return { ok: false, reason: 'JWT has expired.' };
  }
  if (typeof claims.nbf === 'number' && claims.nbf > now + 30) {
    return { ok: false, reason: 'JWT is not active yet.' };
  }
  if (!claims.sub || typeof claims.sub !== 'string') {
    return { ok: false, reason: 'JWT missing subject claim.' };
  }

  return { ok: true, claims };
}
