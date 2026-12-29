# ADR-007: Immutable Audit Trail & Integer-Paise Double-Entry Ledger

- **Status:** Accepted
- **Date:** 2026-12-29

## Context
Financial rounding errors, overwritten settlements, or mutable audit logs break institutional trust and reconciliation.

## Decision
- Store all monetary values strictly as **integer minor units (paise) using `BigInt`**. Never use floating-point math for money; format INR (`₹`, Indian digit grouping) via `@ckmos/design-tokens`.
- Treat `LedgerEntry` as **append-only double-entry** (`DEBIT` `CASH_BANK` / `CREDIT` `FEE_RECEIVABLE`). Corrections and refunds create reversing entries rather than editing/deleting rows.
- Guard payment verification with persisted unique `idempotencyKey` constraints so gateway retries return `duplicateReplay: true` with zero duplicate allocations.
- Treat `AuditEvent` as append-only and exposed read-only via `GET /api/v1/audit/events`.

## Consequences
- Exact integer arithmetic across fees, invoices, partial payments, and reporting.
- Full traceability for auditors, finance officers, and webhook replay incidents.
