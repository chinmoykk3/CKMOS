/**
 * End-to-end live Keycloak OIDC verification against CKMOS's RS256 JWKS verifier.
 * Creates a temporary user + public probe inside dev realm `ckmos`, fetches a real
 * Keycloak-signed RS256 JWT, verifies issuer/audience/signature via verifyRs256JwtWithJwks,
 * asserts tampered token rejection, and cleans up all temporary objects in finally{}.
 *
 * Usage: pnpm test:oidc
 */
import { createHash, createPublicKey, randomBytes } from 'node:crypto';
import { verifyRs256JwtWithJwks } from '../src/modules/auth/jwt-verifier';

const KC_BASE = (process.env.KEYCLOAK_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
const KC_REALM = process.env.KEYCLOAK_REALM || 'ckmos';
const KC_ADMIN_USER = process.env.KEYCLOAK_ADMIN || 'admin';
const KC_ADMIN_PASSWORD = process.env.KEYCLOAK_ADMIN_PASSWORD || 'admin';
const ISSUER = `${KC_BASE}/realms/${KC_REALM}`;
const AUDIENCE = process.env.OIDC_AUDIENCE || 'ckmos-api';

async function getAdminToken(): Promise<string> {
  const res = await fetch(`${KC_BASE}/realms/master/protocol/openid-connect/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'password',
      client_id: 'admin-cli',
      username: KC_ADMIN_USER,
      password: KC_ADMIN_PASSWORD,
    }),
  });
  if (!res.ok) {
    throw new Error(`Keycloak admin login failed: HTTP ${res.status} ${await res.text()}`);
  }
  const body = (await res.json()) as { access_token: string };
  return body.access_token;
}

async function main() {
  // 1. Verify OIDC discovery & live JWKS RS256 keys
  const discRes = await fetch(`${ISSUER}/.well-known/openid-configuration`);
  if (!discRes.ok) {
    throw new Error(`OIDC discovery failed: HTTP ${discRes.status}`);
  }
  const discovery = (await discRes.json()) as { issuer: string; jwks_uri: string; authorization_endpoint: string };

  const jwksRes = await fetch(discovery.jwks_uri);
  if (!jwksRes.ok) {
    throw new Error(`JWKS fetch failed: HTTP ${jwksRes.status}`);
  }
  const jwks = (await jwksRes.json()) as { keys: Array<JsonWebKey & { use?: string; alg?: string; kid?: string }> };
  const sigKey = jwks.keys.find((k) => k.use === 'sig' && k.alg === 'RS256');
  if (!sigKey) {
    throw new Error('No RS256 signing key published by Keycloak JWKS.');
  }
  // Ensure Node crypto parses Keycloak's JWK cleanly
  createPublicKey({ key: sigKey as never, format: 'jwk' });

  // 2. Verify PKCE S256 authorization endpoint accepts ckmos-web public client
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const authUrl = `${discovery.authorization_endpoint}?${new URLSearchParams({
    client_id: 'ckmos-web',
    response_type: 'code',
    scope: 'openid profile email',
    redirect_uri: 'http://localhost:3000/auth/callback',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: 'verify-state',
  })}`;
  const authPageRes = await fetch(authUrl, { redirect: 'manual' });
  if (authPageRes.status !== 200) {
    throw new Error(`PKCE auth endpoint check expected 200 login page, got HTTP ${authPageRes.status}`);
  }

  // 3. Temporarily create probe client + synthetic user to verify a real Keycloak-issued RS256 token
  const adminToken = await getAdminToken();
  const authHeaders = {
    Authorization: `Bearer ${adminToken}`,
    'Content-Type': 'application/json',
  };
  const suffix = randomBytes(4).toString('hex');
  const probeClientId = `ckmos-probe-${suffix}`;
  const probeUsername = `ckmos.probe.${suffix}`;
  const probePassword = `Probe-${randomBytes(8).toString('hex')}!`;
  let createdClientUuid: string | null = null;
  let createdUserId: string | null = null;

  try {
    const createClientRes = await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/clients`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        clientId: probeClientId,
        enabled: true,
        publicClient: true,
        directAccessGrantsEnabled: true,
        protocol: 'openid-connect',
        protocolMappers: [
          {
            name: 'ckmos-api-audience',
            protocol: 'openid-connect',
            protocolMapper: 'oidc-audience-mapper',
            config: {
              'included.custom.audience': AUDIENCE,
              'id.token.claim': 'false',
              'access.token.claim': 'true',
            },
          },
        ],
      }),
    });
    if (!createClientRes.ok) {
      throw new Error(`Create probe client failed: HTTP ${createClientRes.status} ${await createClientRes.text()}`);
    }
    createdClientUuid = createClientRes.headers.get('location')?.split('/').pop() ?? null;

    const createUserRes = await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/users`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        username: probeUsername,
        email: `${probeUsername}@example.edu`,
        firstName: 'Probe',
        lastName: 'User',
        enabled: true,
        emailVerified: true,
        credentials: [{ type: 'password', value: probePassword, temporary: false }],
      }),
    });
    if (!createUserRes.ok) {
      throw new Error(`Create probe user failed: HTTP ${createUserRes.status} ${await createUserRes.text()}`);
    }
    createdUserId = createUserRes.headers.get('location')?.split('/').pop() ?? null;

    const tokRes = await fetch(`${ISSUER}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'password',
        client_id: probeClientId,
        username: probeUsername,
        password: probePassword,
      }),
    });
    if (!tokRes.ok) {
      throw new Error(`Probe token fetch failed: HTTP ${tokRes.status} ${await tokRes.text()}`);
    }
    const { access_token: realJwt } = (await tokRes.json()) as { access_token: string };

    const validCheck = verifyRs256JwtWithJwks(realJwt, jwks.keys, {
      issuer: discovery.issuer,
      audience: AUDIENCE,
    });
    if (!validCheck.ok) {
      throw new Error(`Real Keycloak JWT rejected unexpectedly: ${validCheck.reason}`);
    }

    const tampered = `${realJwt.slice(0, -4)}AAAA`;
    const tamperedCheck = verifyRs256JwtWithJwks(tampered, jwks.keys, {
      issuer: discovery.issuer,
      audience: AUDIENCE,
    });
    if (tamperedCheck.ok) {
      throw new Error('SECURITY FAILURE: tampered Keycloak JWT was accepted!');
    }

    console.log(JSON.stringify({
      status: 'PASS',
      issuer: discovery.issuer,
      kid: sigKey.kid,
      pkceS256AuthPage: authPageRes.status,
      audienceVerified: AUDIENCE,
      tamperedRejected: true,
    }));
  } finally {
    if (createdUserId) {
      await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/users/${createdUserId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
    }
    if (createdClientUuid) {
      await fetch(`${KC_BASE}/admin/realms/${KC_REALM}/clients/${createdClientUuid}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
    }
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
