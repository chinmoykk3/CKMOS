# ADR-003: OIDC RS256 Authentication and RBAC + Scopes

- **Status:** Accepted
- **Date:** 2026-12-29

## Context
Universities require centralized SSO/identity, strict role separation (e.g., `FACULTY` cannot publish final results; `PLATFORM_OPERATOR` cannot casually read student records), and scoped access (e.g., `HOD` restricted to one department, `STUDENT` to their own record).

## Decision
- Authenticate via OIDC/OAuth 2.1 (Keycloak for self-hosted deployments).
- Verify RS256 JWTs in `AuthGuard` against cached JWKS using Node's native `crypto` (checking signature, `iss`, `aud`, `exp`, `nbf`, `sub`).
- Fail closed in production (`NODE_ENV=production` always enforces `oidc`; `AUTH_MODE=dev-bypass` is strictly non-production only).
- Enforce RBAC via `@RequirePermissions(...)` globally and contextual scope checks via `hasScopeAccess()` in `rbac.policy.ts`.

## Consequences
- Zero third-party JWT dependency surface.
- Every endpoint is protected by default (`@Public()` is opt-in, used only for `/health`).
- Decision-time role checks prevent stale UI buttons from bypassing authority.
