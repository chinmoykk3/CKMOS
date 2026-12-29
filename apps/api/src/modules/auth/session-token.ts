import { createHmac, timingSafeEqual } from 'node:crypto';
import type { RoleTemplate, ScopeType } from '@ckmos/shared-types';

export type PortalKind = 'admin' | 'faculty' | 'student';

export interface PortalSessionClaims {
  sub: string;
  tenantId: string;
  portal: PortalKind;
  email: string;
  displayName: string;
  roles: RoleTemplate[];
  scopes: Array<{ scopeType: ScopeType; scopeId: string }>;
  studentId?: string;
  staffId?: string;
  iat: number;
  exp: number;
}

export const SESSION_TOKEN_PREFIX = 'ckmos_sess.';
export const DEFAULT_SESSION_TTL_SEC = 8 * 60 * 60; // 8 hours

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(input: string): Buffer {
  return Buffer.from(input, 'base64url');
}

function signData(data: string, secret: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function isPortalSessionToken(token: string): boolean {
  return token.startsWith(SESSION_TOKEN_PREFIX);
}

export function signPortalSessionToken(
  claims: Omit<PortalSessionClaims, 'iat' | 'exp'>,
  secret: string,
  ttlSec = DEFAULT_SESSION_TTL_SEC,
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const full: PortalSessionClaims = {
    ...claims,
    iat: nowSec,
    exp: nowSec + ttlSec,
  };
  const body = toBase64Url(JSON.stringify(full));
  const sig = signData(body, secret);
  return `${SESSION_TOKEN_PREFIX}${body}.${sig}`;
}

export function verifyPortalSessionToken(
  token: string,
  secret: string,
  nowSec = Math.floor(Date.now() / 1000),
): { ok: true; claims: PortalSessionClaims } | { ok: false; reason: string } {
  if (!isPortalSessionToken(token)) {
    return { ok: false, reason: 'Invalid session token prefix.' };
  }
  const rest = token.slice(SESSION_TOKEN_PREFIX.length);
  const dot = rest.indexOf('.');
  if (dot <= 0 || dot === rest.length - 1) {
    return { ok: false, reason: 'Malformed session token.' };
  }
  const body = rest.slice(0, dot);
  const sig = rest.slice(dot + 1);
  const expectedSig = signData(body, secret);

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !timingSafeEqual(sigBuf, expectedBuf)) {
    return { ok: false, reason: 'Session token signature mismatch.' };
  }

  let parsed: PortalSessionClaims;
  try {
    parsed = JSON.parse(fromBase64Url(body).toString('utf8')) as PortalSessionClaims;
  } catch {
    return { ok: false, reason: 'Invalid session token payload.' };
  }

  if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= nowSec) {
    return { ok: false, reason: 'Session expired. Please sign in again.' };
  }
  if (!parsed.sub || !parsed.tenantId || !Array.isArray(parsed.roles) || parsed.roles.length === 0) {
    return { ok: false, reason: 'Session token is missing required claims.' };
  }

  return { ok: true, claims: parsed };
}
