'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { AuditEventDto } from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { fetchAuditEvents } from '@/lib/api';

const ENTITY_FILTERS = [
  '',
  'Student',
  'AttendanceSession',
  'FeeInvoice',
  'Payment',
  'Exam',
  'WebhookSubscription',
  'Tenant',
];

export default function AuditPage() {
  const [events, setEvents] = useState<AuditEventDto[]>([]);
  const [entityType, setEntityType] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadEvents = useCallback(
    async (opts: { reset: boolean; cursor?: string | null }) => {
      if (opts.reset) {
        setLoading(true);
        setError(null);
      } else {
        setLoadingMore(true);
      }

      const res = await fetchAuditEvents({
        entityType: entityType || undefined,
        cursor: opts.reset ? null : opts.cursor,
        limit: 30,
      });

      if (res.ok) {
        setEvents((prev) => (opts.reset ? res.data.data : [...prev, ...res.data.data]));
        setNextCursor(res.data.pagination.nextCursor);
        setHasMore(res.data.pagination.hasMore);
        setError(null);
      } else {
        setError(res.error);
        if (opts.reset) setEvents([]);
      }
      setLoading(false);
      setLoadingMore(false);
    },
    [entityType],
  );

  useEffect(() => {
    void loadEvents({ reset: true });
  }, [loadEvents]);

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
            <div className="ck-label">Governance · Append-Only Trail</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Audit log
            </h1>
          </div>
          <span className="ck-meta">Showing {events.length} event(s)</span>
        </div>

        <div className="ck-filter-bar">
          <select
            className="ck-select"
            aria-label="Filter by entity type"
            value={entityType}
            onChange={(e) => setEntityType(e.target.value)}
          >
            {ENTITY_FILTERS.map((type) => (
              <option key={type || 'ALL'} value={type}>
                {type ? `Entity: ${type}` : 'All entities'}
              </option>
            ))}
          </select>
          <Button variant="secondary" onClick={() => void loadEvents({ reset: true })}>
            Refresh
          </Button>
        </div>

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void loadEvents({ reset: true })}>
              Retry
            </Button>
          </div>
        )}

        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Time (UTC)</th>
                <th>Action</th>
                <th>Entity</th>
                <th>Metadata</th>
                <th>Request ID</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={5}>
                      <div className="ck-skeleton" style={{ height: 20, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : events.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 28 }}>
                    {error
                      ? 'Start PostgreSQL and the API, then select Refresh.'
                      : 'No audit events recorded yet. Actions such as imports, attendance submits, and payments appear here automatically.'}
                  </td>
                </tr>
              ) : (
                events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="ck-mono-id">{ev.createdAt.replace('T', ' ').slice(0, 19)}</td>
                    <td>
                      <span className="ck-badge">{ev.action}</span>
                    </td>
                    <td className="ck-mono-id">
                      {ev.entityType} · {ev.entityId.slice(0, 8)}
                    </td>
                    <td className="ck-mono-id" style={{ maxWidth: 320, wordBreak: 'break-word' }}>
                      {ev.metadata ? JSON.stringify(ev.metadata) : '—'}
                    </td>
                    <td className="ck-mono-id">{ev.requestId ? ev.requestId.slice(0, 8) : '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {hasMore && !loading && (
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center' }}>
            <Button
              variant="secondary"
              disabled={loadingMore}
              onClick={() => void loadEvents({ reset: false, cursor: nextCursor })}
            >
              {loadingMore ? 'Loading next page…' : 'Load next 30 events'}
            </Button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
