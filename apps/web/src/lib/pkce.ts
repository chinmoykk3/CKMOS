'use client';

import type { PortalKind } from './auth';

const PKCE_STATE_KEY = 'ckmos_pkce_v1';

interface StoredPkceState {
  verifier: string;
  state: string;
  portal: PortalKind;
  issuer: string;
  clientId: string;
  redirectUri: string;
  createdAt: number;
}

export interface OidcTokenResponse {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in: number;
  token_type: string;
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomBase64Url(byteLength: number): string {
  const buf = new Uint8Array(byteLength);
  window.crypto.getRandomValues(buf);
  return base64UrlEncode(buf);
}

async function sha256Base64Url(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

export function getOidcConfig(): { issuer: string; clientId: string } | null {
  const issuer = process.env.NEXT_PUBLIC_OIDC_ISSUER_URL?.replace(/\/+$/, '');
  if (!issuer) return null;
  const clientId = process.env.NEXT_PUBLIC_OIDC_CLIENT_ID || 'ckmos-web';
  return { issuer, clientId };
}

/**
 * Starts RFC 7636 Authorization Code + PKCE (S256) sign-in flow against Keycloak / OIDC IdP.
 */
export async function startOidcPkceLogin(portal: PortalKind): Promise<void> {
  const cfg = getOidcConfig();
  if (!cfg) {
    throw new Error('OIDC SSO is not configured (missing NEXT_PUBLIC_OIDC_ISSUER_URL).');
  }

  const verifier = randomBase64Url(48);
  const challenge = await sha256Base64Url(verifier);
  const state = randomBase64Url(24);
  const redirectUri = `${window.location.origin}/auth/callback`;

  const stored: StoredPkceState = {
    verifier,
    state,
    portal,
    issuer: cfg.issuer,
    clientId: cfg.clientId,
    redirectUri,
    createdAt: Date.now(),
  };
  window.sessionStorage.setItem(PKCE_STATE_KEY, JSON.stringify(stored));

  const params = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: 'code',
    scope: 'openid profile email',
    redirect_uri: redirectUri,
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });

  window.location.href = `${cfg.issuer}/protocol/openid-connect/auth?${params.toString()}`;
}

/**
 * Validates OAuth state and exchanges the authorization code for tokens using PKCE code_verifier.
 */
export async function completeOidcPkceCallback(
  code: string,
  returnedState: string,
): Promise<{ tokens: OidcTokenResponse; portal: PortalKind; issuer: string; clientId: string }> {
  const raw = window.sessionStorage.getItem(PKCE_STATE_KEY);
  window.sessionStorage.removeItem(PKCE_STATE_KEY);
  if (!raw) {
    throw new Error('Sign-in session expired or missing. Please start sign-in again.');
  }

  const stored = JSON.parse(raw) as StoredPkceState;
  if (!stored.state || stored.state !== returnedState) {
    throw new Error('Invalid OAuth state parameter. Possible CSRF attempt aborted.');
  }
  if (Date.now() - stored.createdAt > 10 * 60 * 1000) {
    throw new Error('Sign-in request timed out. Please try signing in again.');
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: stored.clientId,
    code,
    redirect_uri: stored.redirectUri,
    code_verifier: stored.verifier,
  });

  const res = await fetch(`${stored.issuer}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.access_token) {
    throw new Error(json?.error_description || `Token exchange failed (HTTP ${res.status}).`);
  }

  return {
    tokens: json as OidcTokenResponse,
    portal: stored.portal,
    issuer: stored.issuer,
    clientId: stored.clientId,
  };
}

/**
 * Refreshes an OIDC access token using a rotating refresh token (public PKCE client).
 */
export async function refreshOidcToken(
  issuer: string,
  clientId: string,
  refreshToken: string,
): Promise<OidcTokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: clientId,
    refresh_token: refreshToken,
  });

  const res = await fetch(`${issuer.replace(/\/+$/, '')}/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.access_token) {
    throw new Error(json?.error_description || `Token refresh failed (HTTP ${res.status}).`);
  }

  return json as OidcTokenResponse;
}
