# ADR-005: Private FastAPI AI Service Boundary & OCR Review

- **Status:** Accepted
- **Date:** 2026-12-29

## Context
The architecture diagram originally left ambiguity around whether `apps/ai-service` queries PostgreSQL directly or sits strictly behind the NestJS API.

## Decision
- `apps/ai-service` is **private/internal** and called only by `apps/api` using `X-CKMOS-Internal-Key`.
- It **does not connect directly to PostgreSQL with unrestricted credentials**; `apps/api` performs tenant/RBAC lookup and passes candidate chunks or narrowly scoped context.
- `filter_chunks_for_actor()` enforces hard tenant, role, and scope filtering **before** any text reaches an LLM (never relying on system prompt instructions for isolation).
- OCR outputs are compared against submitted form fields (`evaluate_ocr_fields()`), always returning `HUMAN_REVIEW_REQUIRED` and `auto_rejected: false`.

## Consequences
- Closes the direct-DB ambiguity in `architecture.md`.
- Eliminates cross-tenant LLM leakage paths and guarantees human authority over admission/document decisions.
