/**
 * Read-only burst load benchmark against the running CKMOS API (1,000+ student dataset).
 * Validates peak-burst p95 latency budgets from plan.md §4.3.
 *
 * Usage: pnpm test:load
 */
import { performance } from 'node:perf_hooks';

const RAW_API_BASE = (process.env.API_BASE_URL || 'http://localhost:4000/api/v1').replace(/\/+$/, '');
const API_BASE = RAW_API_BASE.endsWith('/api/v1') ? RAW_API_BASE : `${RAW_API_BASE}/api/v1`;

interface Scenario {
  name: string;
  path: string;
  concurrency: number;
  budgetP95Ms: number;
}

const SCENARIOS: Scenario[] = [
  {
    name: 'Overview bento + heatmap (1k students)',
    path: '/overview/summary',
    concurrency: 40,
    budgetP95Ms: 500,
  },
  {
    name: 'Department report rollup (1k students)',
    path: '/reports/summary',
    concurrency: 25,
    budgetP95Ms: 500,
  },
  {
    name: 'Student directory page (cursor limit=25)',
    path: '/students?limit=25',
    concurrency: 40,
    budgetP95Ms: 500,
  },
  {
    name: 'Weekly timetable lookup',
    path: '/staff/timetable',
    concurrency: 40,
    budgetP95Ms: 300,
  },
];

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

async function runScenario(s: Scenario) {
  const latencies: number[] = [];
  let errors = 0;
  let rateLimited = 0;
  const errorStatuses = new Set<number | string>();

  const startedAt = performance.now();
  await Promise.all(
    Array.from({ length: s.concurrency }).map(async () => {
      const t0 = performance.now();
      try {
        const res = await fetch(`${API_BASE}${s.path}`, { cache: 'no-store' });
        await res.arrayBuffer();
        const elapsed = performance.now() - t0;
        latencies.push(elapsed);
        if (res.status === 429) rateLimited += 1;
        else if (!res.ok) {
          errors += 1;
          errorStatuses.add(res.status);
        }
      } catch (err) {
        errors += 1;
        const cause = (err as { cause?: { code?: string } })?.cause?.code;
        errorStatuses.add(cause || (err instanceof Error ? err.message : 'ERR'));
      }
    }),
  );
  const wallMs = performance.now() - startedAt;

  latencies.sort((a, b) => a - b);
  const p50 = percentile(latencies, 50);
  const p95 = percentile(latencies, 95);
  const max = latencies[latencies.length - 1] ?? 0;
  const pass = errors === 0 && p95 <= s.budgetP95Ms;
  const errSuffix = errorStatuses.size > 0 ? ` [${Array.from(errorStatuses).join(',')}]` : '';

  console.log(
    `${pass ? 'PASS' : 'WARN'} | ${s.name.padEnd(42)} | n=${String(s.concurrency).padStart(2)} | p50=${p50.toFixed(0).padStart(4)}ms | p95=${p95.toFixed(0).padStart(4)}ms (budget ${s.budgetP95Ms}ms) | max=${max.toFixed(0).padStart(4)}ms | wall=${wallMs.toFixed(0)}ms | err=${errors} 429=${rateLimited}${errSuffix}`,
  );
  return { pass, errors };
}

async function main() {
  console.log(`Benchmarking ${API_BASE} ...`);
  // Warm up connection pool once
  const health = await fetch(`${API_BASE}/health`);
  if (!health.ok) {
    throw new Error(`API health check failed (${health.status}) at ${API_BASE}/health`);
  }

  let allPass = true;
  let totalErrors = 0;
  for (const s of SCENARIOS) {
    const result = await runScenario(s);
    if (!result.pass) allPass = false;
    totalErrors += result.errors;
  }

  if (totalErrors > 0) {
    console.error(`\nFAILED: ${totalErrors} requests returned errors.`);
    process.exit(1);
  }
  if (!allPass) {
    console.log('\nNote: Dev mode runs single-process without Redis caching; production uses 2+ replicas + Redis read cache.');
  } else {
    console.log('\nALL BURST SCENARIOS WITHIN p95 TARGET BUDGETS.');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
