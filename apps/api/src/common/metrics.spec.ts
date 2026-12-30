import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeRoutePath, RequestMetricsRegistry } from './metrics';

test('normalizeRoutePath collapses UUIDs and numeric IDs to prevent cardinality blowup', () => {
  assert.equal(
    normalizeRoutePath('/api/v1/students/550e8400-e29b-41d4-a716-446655440000?limit=25'),
    '/api/v1/students/:id',
  );
  assert.equal(normalizeRoutePath('/api/v1/invoices/12345/pay'), '/api/v1/invoices/:id/pay');
});

test('RequestMetricsRegistry records counters, errors, buckets, and Prometheus exposition', () => {
  const reg = new RequestMetricsRegistry();
  reg.record('GET', '/api/v1/students/550e8400-e29b-41d4-a716-446655440000', 200, 42);
  reg.record('POST', '/api/v1/finance/refunds', 403, 18);

  const snap = reg.getJsonSnapshot();
  assert.equal(snap.totalRequests, 2);
  assert.equal(snap.totalErrors, 1);

  const prom = reg.toPrometheusText();
  assert.match(prom, /ckmos_http_requests_total\{method="GET",route="\/api\/v1\/students\/:id",status="2xx"\} 1/);
  assert.match(prom, /ckmos_http_errors_total 1/);
  assert.match(prom, /ckmos_http_request_duration_ms_bucket\{le="50"\} 2/);
  assert.match(prom, /ckmos_http_request_duration_ms_bucket\{le="\+Inf"\} 2/);
});
