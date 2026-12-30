'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { StatCard } from '@/components/StatCard';
import { useAuth } from '@/lib/auth';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1';

interface HealthResp {
  status: string;
  service: string;
  database: string;
}

interface QueueCounts {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

interface QueueStatsResp {
  enabled: boolean;
  redisConfigured: boolean;
  connected: boolean;
  queues: {
    workflowRouter: QueueCounts | null;
    webhookDispatch: QueueCounts | null;
  };
}

interface ScheduleRow {
  definitionId: string;
  versionId: string;
  name: string;
  cron: string;
  timezone: string;
  matchesNow: boolean;
}

interface ProvidersResp {
  mode: string;
  relayConfigured: boolean;
  channels: string[];
  piiRedactionOnPushSms: boolean;
}

interface MetricsJsonResp {
  uptimeSeconds: number;
  totalRequests: number;
  totalErrors: number;
  avgDurationMs: number;
  routes: Array<{
    method: string;
    route: string;
    statusClass: string;
    count: number;
    avgDurationMs: number;
  }>;
}

export default function OpsPage() {
  const { session } = useAuth();
  const [health, setHealth] = useState<HealthResp | null>(null);
  const [queue, setQueue] = useState<QueueStatsResp | null>(null);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [providers, setProviders] = useState<ProvidersResp | null>(null);
  const [metrics, setMetrics] = useState<MetricsJsonResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const authHeaders = useCallback((): HeadersInit => {
    return session?.token ? { Authorization: `Bearer ${session.token}` } : {};
  }, [session?.token]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const headers = authHeaders();
    try {
      const [hR, qR, sR, pR, mR] = await Promise.all([
        fetch(`${API_BASE}/health`, { cache: 'no-store' }),
        fetch(`${API_BASE}/queue/stats`, { cache: 'no-store', headers }),
        fetch(`${API_BASE}/workflows/schedules`, { cache: 'no-store', headers }),
        fetch(`${API_BASE}/notifications/providers`, { cache: 'no-store', headers }),
        fetch(`${API_BASE}/metrics/json`, { cache: 'no-store', headers }),
      ]);
      if (hR.ok) setHealth((await hR.json()) as HealthResp);
      if (qR.ok) setQueue((await qR.json()) as QueueStatsResp);
      if (sR.ok) setSchedules((await sR.json()) as ScheduleRow[]);
      if (pR.ok) setProviders((await pR.json()) as ProvidersResp);
      if (mR.ok) setMetrics((await mR.json()) as MetricsJsonResp);
      if (!qR.ok && qR.status === 403) {
        setError('System operations view requires administrator permissions.');
      }
    } catch {
      setError('Could not reach CKMOS API observability endpoints.');
    }
    setLoading(false);
  }, [authHeaders]);

  useEffect(() => {
    if (session) void loadAll();
  }, [session, loadAll]);

  async function triggerRelay() {
    setActionMsg(null);
    const res = await fetch(`${API_BASE}/queue/relay`, { method: 'POST', headers: authHeaders() });
    if (res.ok) {
      const body = (await res.json()) as { relayed: number };
      setActionMsg(`Outbox relay pass completed: ${body.relayed} event(s) queued.`);
      await loadAll();
    } else {
      setError(`Relay failed (HTTP ${res.status}).`);
    }
  }

  async function triggerCronTick() {
    setActionMsg(null);
    const res = await fetch(`${API_BASE}/workflows/schedules/tick`, { method: 'POST', headers: authHeaders() });
    if (res.ok) {
      const body = (await res.json()) as { scanned: number; enqueued: number };
      setActionMsg(`Cron tick completed: scanned ${body.scanned}, enqueued ${body.enqueued}.`);
      await loadAll();
    } else {
      setError(`Cron tick failed (HTTP ${res.status}).`);
    }
  }

  const wf = queue?.queues.workflowRouter;
  const wh = queue?.queues.webhookDispatch;

  return (
    <AppShell>
      <div className="ck-bento-wrap">
        <div className="ck-hero-header">
          <div className="ck-hero-meta">
            <span className="ck-label">Admin · Live Observability &amp; Workers</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="secondary" onClick={() => void triggerRelay()}>
                Relay outbox now
              </Button>
              <Button variant="secondary" onClick={() => void triggerCronTick()}>
                Run cron tick
              </Button>
              <Button variant="primary" onClick={() => void loadAll()}>
                Refresh
              </Button>
            </div>
          </div>
          <h1 className="ck-headline" style={{ margin: 0 }}>
            System operations.
          </h1>
        </div>

        {actionMsg && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <span>{actionMsg}</span>
          </div>
        )}
        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="ck-bento" style={{ marginBottom: 22 }}>
          <StatCard
            className="col-3"
            variant={health?.database === 'connected' ? 'dark' : 'yellow'}
            label="API & Database"
            value={loading ? '—' : health?.status.toUpperCase() || 'DOWN'}
            context={`DB: ${health?.database ?? 'unknown'} · uptime ${metrics?.uptimeSeconds ?? 0}s`}
          />
          <StatCard
            className="col-3"
            variant={queue?.connected ? 'mint' : 'yellow'}
            label="BullMQ Workers"
            value={loading ? '—' : queue?.connected ? 'ONLINE' : 'OFFLINE'}
            context={`WF done ${wf?.completed ?? 0} · WH done ${wh?.completed ?? 0} · fail ${(wf?.failed ?? 0) + (wh?.failed ?? 0)}`}
          />
          <StatCard
            className="col-3"
            variant="white"
            label="HTTP Requests"
            value={loading ? '—' : String(metrics?.totalRequests ?? 0)}
            context={`${metrics?.totalErrors ?? 0} errors (4xx/5xx)`}
          />
          <StatCard
            className="col-3"
            variant="white"
            label="Avg Latency"
            value={loading ? '—' : `${metrics?.avgDurationMs ?? 0}ms`}
            context={`Notify mode: ${providers?.mode ?? '—'} · PII redact: ${providers?.piiRedactionOnPushSms ? 'ON' : 'OFF'}`}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
          <section className="ck-card ck-card-compact">
            <div className="ck-label">Top API Routes (Cardinality-Normalized)</div>
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Route</th>
                    <th>Status</th>
                    <th className="num">Hits</th>
                    <th className="num">Avg</th>
                  </tr>
                </thead>
                <tbody>
                  {!metrics || metrics.routes.length === 0 ? (
                    <tr><td colSpan={4} style={{ padding: 14 }}>No traffic recorded yet.</td></tr>
                  ) : metrics.routes.slice(0, 10).map((r) => (
                    <tr key={`${r.method}-${r.route}-${r.statusClass}`}>
                      <td className="ck-mono-id">{r.method} {r.route}</td>
                      <td>
                        <span className={r.statusClass === '2xx' ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>
                          {r.statusClass}
                        </span>
                      </td>
                      <td className="num">{r.count}</td>
                      <td className="num">{r.avgDurationMs}ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="ck-card ck-card-compact">
            <div className="ck-label">Active Cron Workflow Schedules</div>
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Workflow</th>
                    <th>Cron</th>
                    <th>Timezone</th>
                    <th>Due Now</th>
                  </tr>
                </thead>
                <tbody>
                  {schedules.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ padding: 14 }}>
                        No active scheduled workflows. Activate &ldquo;Scheduled Department Report&rdquo; in Workflow Studio.
                      </td>
                    </tr>
                  ) : schedules.map((s) => (
                    <tr key={s.versionId}>
                      <td style={{ fontWeight: 600 }}>{s.name}</td>
                      <td className="ck-mono-id">{s.cron}</td>
                      <td className="ck-mono-id">{s.timezone}</td>
                      <td>
                        <span className={s.matchesNow ? 'ck-badge ck-badge-mint' : 'ck-badge'}>
                          {s.matchesNow ? 'YES' : 'NO'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}
