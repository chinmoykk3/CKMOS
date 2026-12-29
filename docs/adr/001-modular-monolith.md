# ADR-001: Modular Monolith and Module Boundaries

- **Status:** Accepted
- **Date:** 2026-12-29

## Context
CKMOS covers student records, academics, attendance, examinations, finance, workflows, webhooks, and audit logs. Starting with a microservice per module adds distributed-transaction complexity and slows iteration for a small team.

## Decision
Build the backend (`apps/api`) as a **NestJS modular monolith** with explicit domain modules (`tenancy`, `identity`/`auth`, `academics`, `students`, `attendance`, `examinations`, `finance`, `webhooks`, `workflows`, `audit`, `overview`, `health`). Cross-module side effects use application services and the transactional `OutboxEvent` table. Keep Python AI/OCR (`apps/ai-service`) separate because of its distinct runtime ecosystem.

## Consequences
- Strong PostgreSQL transactions across attendance rollups, ledger writes, audits, and outbox events.
- Single deployable API keeps dedicated per-university hosting simple and inexpensive.
- Modules can be extracted later only when measured load or team ownership justifies it.
