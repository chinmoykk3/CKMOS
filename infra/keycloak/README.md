# CKMOS Keycloak Realm (`infra/keycloak`)

Preconfigured OIDC realm (`ckmos`) implementing [ADR-003](../../docs/adr/003-oidc-rs256-and-rbac-scopes.md):

- Public PKCE client `ckmos-web` (`S256`, Authorization Code flow only — password/implicit grants disabled).
- Audience mapper adding `aud: "ckmos-api"` to access tokens so `apps/api` RS256 verification succeeds out of the box.
- Core CKMOS realm roles (`SUPER_ADMIN`, `REGISTRAR`, `HOD`, `FACULTY`, `FINANCE_OFFICER`, `EXAM_CONTROLLER`, `STUDENT`, `AUDITOR`).

## Enable locally
1. Start Keycloak: `docker compose -f infra/docker/compose.dev.yml up -d keycloak`
2. Open `http://localhost:8080` (admin / admin) and create a synthetic dev user inside realm `ckmos`.
3. Create matching `User` + `UserMembership` + `Role` rows in PostgreSQL (using the user's Keycloak `sub` as `oidcSubject`).
4. Set `AUTH_MODE=oidc` in `apps/api/.env` and `NEXT_PUBLIC_OIDC_ISSUER_URL=http://localhost:8080/realms/ckmos` in `apps/web/.env.local`.

> Never import dev realm defaults or weak admin passwords into production. Use HTTPS, strong rotated secrets, MFA for privileged roles, and per-university production redirect URIs.
