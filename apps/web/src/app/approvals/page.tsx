'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  decideApprovalApi,
  fetchApprovals,
  type ApprovalRequestView,
} from '@/lib/api';

const TABS = ['', 'PENDING', 'APPROVED', 'REJECTED'];

export default function ApprovalsPage() {
  const [items, setItems] = useState<ApprovalRequestView[]>([]);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [comments, setComments] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadApprovals = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchApprovals(statusFilter || undefined);
    if (res.ok) {
      setItems(res.data);
    } else {
      setError(res.error);
      setItems([]);
    }
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => {
    void loadApprovals();
  }, [loadApprovals]);

  async function handleDecide(item: ApprovalRequestView, decision: 'APPROVED' | 'REJECTED') {
    setBusyId(item.id);
    setError(null);
    setFeedback(null);
    const res = await decideApprovalApi(item.id, decision, comments[item.id]);
    if (res.ok) {
      setFeedback(`Recorded ${decision} decision for "${item.subject}".`);
      await loadApprovals();
    } else {
      setError(res.error);
    }
    setBusyId(null);
  }

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <div className="ck-label">Automation · Human Authority Gate</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Approval inbox
            </h1>
          </div>
          <Button variant="secondary" onClick={() => void loadApprovals()}>
            Refresh
          </Button>
        </div>

        <div className="ck-filter-bar">
          {TABS.map((tab) => {
            const active = statusFilter === tab;
            return (
              <Button
                key={tab || 'ALL'}
                variant={active ? 'primary' : 'secondary'}
                onClick={() => setStatusFilter(tab)}
              >
                {tab || 'ALL'}
              </Button>
            );
          })}
        </div>

        {feedback && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void loadApprovals()}>
              Retry
            </Button>
          </div>
        )}

        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Subject</th>
                <th>Approver Role</th>
                <th>Status</th>
                <th>Decision / Comment</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={4}>
                      <div className="ck-skeleton" style={{ height: 22, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: 28 }}>
                    {error
                      ? 'Start PostgreSQL and the API, then select Refresh.'
                      : `No ${statusFilter ? statusFilter.toLowerCase() : ''} approval requests right now.`}
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const busy = busyId === item.id;
                  return (
                    <tr key={item.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{item.subject}</div>
                        <div className="ck-mono-id" style={{ opacity: 0.72 }}>
                          {item.id.slice(0, 8)} · {item.createdAt.slice(0, 10)}
                        </div>
                      </td>
                      <td className="ck-mono-id">{item.approverRole}</td>
                      <td>
                        <span
                          className={
                            item.status === 'APPROVED'
                              ? 'ck-badge ck-badge-mint'
                              : item.status === 'PENDING'
                                ? 'ck-badge ck-badge-yellow'
                                : 'ck-badge'
                          }
                        >
                          {item.status}
                        </span>
                      </td>
                      <td>
                        {item.status === 'PENDING' ? (
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                            <input
                              type="text"
                              className="ck-input"
                              placeholder="Optional comment"
                              aria-label={`Comment for ${item.subject}`}
                              value={comments[item.id] ?? ''}
                              onChange={(e) =>
                                setComments((prev) => ({ ...prev, [item.id]: e.target.value }))
                              }
                            />
                            <Button
                              variant="primary"
                              disabled={busy}
                              onClick={() => void handleDecide(item, 'APPROVED')}
                            >
                              Approve
                            </Button>
                            <Button
                              variant="secondary"
                              disabled={busy}
                              onClick={() => void handleDecide(item, 'REJECTED')}
                            >
                              Reject
                            </Button>
                          </div>
                        ) : (
                          <span className="ck-meta">{item.decisionComment ?? 'No comment recorded'}</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
