# ADR-004: Strict DAG Workflows & Standalone n8n Boundary

- **Status:** Accepted
- **Date:** 2026-12-29

## Context
CKMOS needs safe, auditable operational automations. n8n's Sustainable Use License allows free self-hosting for a single organization's internal ops, but prohibits embedding/white-labeling it inside a product UI or hosting it as a multi-tenant service without a paid Commercial/Embed license.

## Decision
- Implement core ERP workflows, approvals, and rules as a **first-party engine** using `@ckmos/workflow-schema`, PostgreSQL persisted versions/executions, and BullMQ-compatible background jobs (MIT/Apache-friendly).
- Enforce **strict DAGs** (no cycles/infinite loops) using Kahn's topological sort, allow-listed node/trigger/action types, max 40 nodes / depth 15, and **zero arbitrary JS/Python/SQL execution**.
- Require an `approval` checkpoint for consequential actions (`exam.publish_result`).
- Allow any individual university to optionally run a **standalone, self-hosted n8n instance on its own infrastructure** connected via CKMOS **HMAC-SHA256 signed webhooks** (`X-CKMOS-Signature`) and scoped APIs — never embedded or white-labeled.

## Consequences
- Zero licensing risk for dedicated or single-owner group sales.
- External tool integrations (Slack, Sheets, WhatsApp, legacy ERP) remain decoupled behind SSRF-guarded, replay-protected webhooks.
