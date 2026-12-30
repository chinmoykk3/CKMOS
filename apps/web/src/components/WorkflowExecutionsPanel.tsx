'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/Button';
import {
  cancelWorkflowExecutionApi,
  fetchWorkflowExecutionDetail,
  fetchWorkflowExecutions,
  replayWorkflowExecutionApi,
  type WorkflowExecutionDetail,
  type WorkflowExecutionSummary,
} from '@/lib/api';

const STATUS_OPTIONS = [
  'ALL',
  'WAITING_FOR_APPROVAL',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'RUNNING',
  'QUEUED',
] as const;

function badgeClass(status: string): string {
  const s = status.toUpperCase();
  if (s === 'SUCCEEDED' || s === 'APPROVED') return 'ck-badge ck-badge-mint';
  if (s === 'WAITING_FOR_APPROVAL' || s === 'PENDING' || s === 'RUNNING' || s === 'QUEUED') {
    return 'ck-badge ck-badge-yellow';
  }
  return 'ck-badge';
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function WorkflowExecutionsPanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [rows, setRows] = useState<WorkflowExecutionSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<WorkflowExecutionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchWorkflowExecutions(statusFilter);
    if (res.ok) {
      setRows(res.data);
      setSelectedId((prev) =>
        prev && res.data.some((r) => r.id === prev) ? prev : res.data[0]?.id ?? null,
      );
    } else {
      setError(res.error);
    }
    setLoading(false);
  }, [statusFilter]);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    const res = await fetchWorkflowExecutionDetail(id);
    if (res.ok) {
      setDetail(res.data);
    } else {
      setError(res.error);
      setDetail(null);
    }
    setDetailLoading(false);
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList, refreshKey]);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  async function handleCancel() {
    if (!detail) return;
    setActing(true);
    setError(null);
    setNotice(null);
    const res = await cancelWorkflowExecutionApi(detail.id);
    setActing(false);
    if (res.ok) {
      setNotice(
        `Execution cancelled (${res.cancelledApprovals} pending approval${res.cancelledApprovals === 1 ? '' : 's'} closed).`,
      );
      await loadList();
      await loadDetail(detail.id);
    } else {
      setError(res.error);
    }
  }

  async function handleReplay() {
    if (!detail) return;
    setActing(true);
    setError(null);
    setNotice(null);
    const res = await replayWorkflowExecutionApi(detail.id);
    setActing(false);
    if (res.ok) {
      setNotice(
        `Replayed on pinned version v${res.version} — new run ${res.id.slice(0, 8)} finished with status ${res.status} (${res.stepCount} steps).`,
      );
      await loadList();
      setSelectedId(res.id);
    } else {
      setError(res.error);
    }
  }

  return (
    <section className="ck-card ck-card-compact" style={{ marginTop: 18, gap: 14 }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div>
          <div className="ck-label">Observability · Live Execution Trace</div>
          <h2 style={{ margin: '4px 0 0', fontSize: '1.15rem', letterSpacing: '-0.01em' }}>
            Workflow Executions &amp; Step Inspector
          </h2>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <select
            className="ck-select"
            aria-label="Filter executions by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                Status: {opt}
              </option>
            ))}
          </select>
          <Button variant="secondary" disabled={loading} onClick={() => void loadList()}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </Button>
        </div>
      </div>

      {notice && (
        <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="ck-notice ck-notice-warn" role="alert">
          <span>{error}</span>
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className="ck-skeleton" style={{ height: 140, width: '100%' }} />
      ) : rows.length === 0 ? (
        <p className="ck-card-context" style={{ margin: 0 }}>
          No workflow executions recorded for this filter yet. Trigger a domain event or run{' '}
          <span className="ck-mono-id">POST /api/v1/workflows/process-outbox</span>.
        </p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.25fr) minmax(0, 1fr)',
            gap: 14,
            alignItems: 'start',
          }}
        >
          <div className="ck-table-wrap">
            <table className="ck-table">
              <thead>
                <tr>
                  <th>Workflow</th>
                  <th>Status</th>
                  <th>Trigger</th>
                  <th>Steps</th>
                  <th>Started</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((ex) => {
                  const active = ex.id === selectedId;
                  return (
                    <tr
                      key={ex.id}
                      onClick={() => setSelectedId(ex.id)}
                      style={{
                        cursor: 'pointer',
                        background: active ? 'var(--ivory)' : undefined,
                        fontWeight: active ? 600 : 400,
                      }}
                    >
                      <td>
                        <div>{ex.workflowName}</div>
                        <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                          {ex.workflowSlug} · v{ex.version}
                        </div>
                      </td>
                      <td>
                        <span className={badgeClass(ex.status)}>{ex.status}</span>
                      </td>
                      <td className="ck-mono-id" style={{ fontSize: '0.75rem' }}>
                        {ex.triggerType}
                      </td>
                      <td className="ck-mono-id">{ex.stepCount}</td>
                      <td className="ck-mono-id" style={{ fontSize: '0.72rem' }}>
                        {fmtTime(ex.startedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div
            style={{
              border: 'var(--border)',
              borderRadius: 16,
              padding: 14,
              background: 'var(--ivory)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            {detailLoading ? (
              <div className="ck-skeleton" style={{ height: 180, width: '100%' }} />
            ) : !detail ? (
              <p className="ck-card-context" style={{ margin: 0 }}>
                Select an execution row to inspect its step-by-step trace and approvals.
              </p>
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 8,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div className="ck-label">
                      Run Trace · v{detail.version}
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '0.98rem', marginTop: 2 }}>
                      {detail.workflowName}
                    </div>
                    <div className="ck-mono-id" style={{ fontSize: '0.68rem', opacity: 0.72 }}>
                      corr: {detail.correlationId}
                    </div>
                  </div>
                  <span className={badgeClass(detail.status)}>{detail.status}</span>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {detail.canCancel && (
                    <Button variant="secondary" disabled={acting} onClick={() => void handleCancel()}>
                      {acting ? 'Working…' : 'Cancel run'}
                    </Button>
                  )}
                  {detail.canReplay && (
                    <Button variant="primary" disabled={acting} onClick={() => void handleReplay()}>
                      {acting ? 'Working…' : 'Replay on v' + detail.version}
                    </Button>
                  )}
                </div>

                <div>
                  <div className="ck-label" style={{ marginBottom: 6 }}>
                    Step Timeline ({detail.steps.length})
                  </div>
                  {detail.steps.length === 0 ? (
                    <div className="ck-meta">No steps recorded.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                      {detail.steps.map((step, idx) => (
                        <div
                          key={step.id}
                          style={{
                            border: 'var(--border)',
                            borderRadius: 12,
                            padding: '8px 10px',
                            background: 'var(--white)',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            <span style={{ fontWeight: 600, fontSize: '0.82rem' }}>
                              {idx + 1}. {step.nodeLabel}{' '}
                              <span className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.65 }}>
                                ({step.nodeType})
                              </span>
                            </span>
                            <span className={badgeClass(step.status)}>{step.status}</span>
                          </div>
                          <div
                            className="ck-mono-id"
                            style={{ fontSize: '0.72rem', marginTop: 4, opacity: 0.85 }}
                          >
                            {step.summary}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {detail.approvals.length > 0 && (
                  <div>
                    <div className="ck-label" style={{ marginBottom: 6 }}>
                      Linked Approvals ({detail.approvals.length})
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {detail.approvals.map((ap) => (
                        <div
                          key={ap.id}
                          style={{
                            border: 'var(--border)',
                            borderRadius: 12,
                            padding: '8px 10px',
                            background: 'var(--white)',
                          }}
                        >
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: 8,
                            }}
                          >
                            <span style={{ fontWeight: 600, fontSize: '0.8rem' }}>{ap.subject}</span>
                            <span className={badgeClass(ap.status)}>{ap.status}</span>
                          </div>
                          <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                            Role: {ap.approverRole}
                            {ap.decisionComment ? ` · ${ap.decisionComment}` : ''}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
