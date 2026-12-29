# ADR-008: 1,000–5,000 Student Scale Baseline & Retention

- **Status:** Accepted
- **Date:** 2026-12-29

## Context
A single university of 1,000–5,000 students generates modest steady-state traffic (~480k–2.4M attendance rows/year) but severe burst events (result publication, fee deadlines, morning attendance windows, bulk onboarding).

## Decision
- Lead composite database indexes with `tenantId` on all hot tables.
- Enforce bounded **cursor pagination** (`default 25`, `max 100`) across list endpoints — disallow unbounded tenant-wide reads.
- Maintain denormalized rollups (`Student.attendancePercent`) updated transactionally in grouped queries rather than scanning raw multi-year rows on dashboards.
- Process bulk imports (`MAX_IMPORT_ROWS = 5000`), invoicing, and seeding in bounded **chunks of 200**.
- Use transactional batch endpoints (`POST /attendance/sessions/batch`) and short-lived read caching headers on overview summaries.
- Configure automated backups with PITR (target RPO ≤ 15m, RTO ≤ 2h) and archive retired academic years in object storage per institutional retention policy.

## Consequences
- Runs comfortably on modest managed infrastructure (no premature Kubernetes or microservices).
- Catch query/UX bottlenecks early using the synthetic 1,000-student seed (and `SEED_STUDENT_COUNT=5000` load-test profile).
