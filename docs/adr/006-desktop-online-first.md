# ADR-006: Desktop Online-First Tauri Strategy

- **Status:** Accepted
- **Date:** 2026-12-29

## Context
Universities asked for web, mobile, and desktop access. Building a separate offline-first desktop ERP early would require encrypted local databases, sync protocols, conflict resolution, and remote revocation before core ERP workflows are stable.

## Decision
Ship the desktop client initially as an **online-first Tauri shell** wrapping the responsive Next.js web experience (`apps/web`) with the same OIDC flow and zero privileged local storage of institutional records.

## Consequences
- One UI codebase to maintain across browser and desktop.
- Revisit offline support only as a separately designed feature if a pilot institution confirms a concrete field requirement.
