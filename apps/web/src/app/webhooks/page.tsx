'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ALLOWED_WEBHOOK_EVENTS,
  type WebhookSubscriptionDto,
} from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  createWebhookSubscriptionApi,
  fetchWebhookDeliveries,
  fetchWebhookSubscriptions,
  revokeWebhookSubscriptionApi,
  type WebhookDeliveryRow,
} from '@/lib/api';

export default function WebhooksPage() {
  const [subscriptions, setSubscriptions] = useState<WebhookSubscriptionDto[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createdSecret, setCreatedSecret] = useState<{ name: string; secret: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const [name, setName] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [selectedEvents, setSelectedEvents] = useState<string[]>(['attendance.updated']);
  const [submitting, setSubmitting] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [subsRes, delRes] = await Promise.all([
      fetchWebhookSubscriptions(),
      fetchWebhookDeliveries({ limit: 20 }),
    ]);

    if (subsRes.ok) {
      setSubscriptions(subsRes.data);
    } else {
      setError(subsRes.error);
      setSubscriptions([]);
    }

    if (delRes.ok) {
      setDeliveries(delRes.data.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function toggleEvent(ev: string) {
    setSelectedEvents((prev) =>
      prev.includes(ev) ? prev.filter((item) => item !== ev) : [...prev, ev],
    );
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !targetUrl.trim() || selectedEvents.length === 0) {
      setError('Enter a name, HTTPS target URL, and select at least one event.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setCreatedSecret(null);

    const res = await createWebhookSubscriptionApi({
      name: name.trim(),
      targetUrl: targetUrl.trim(),
      events: selectedEvents,
    });

    if (res.ok) {
      setCreatedSecret({
        name: res.data.subscription.name,
        secret: res.data.signingSecret,
      });
      setCopied(false);
      setName('');
      setTargetUrl('');
      await loadAll();
    } else {
      setError(res.error);
    }
    setSubmitting(false);
  }

  async function handleRevoke(id: string) {
    setRevokingId(id);
    setError(null);
    const res = await revokeWebhookSubscriptionApi(id);
    if (res.ok) {
      await loadAll();
    } else {
      setError(res.error);
    }
    setRevokingId(null);
  }

  async function handleCopySecret(secret: string) {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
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
            <div className="ck-label">Integrations · HMAC-SHA256 Signed</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Outgoing webhooks
            </h1>
          </div>
          <Button variant="secondary" onClick={() => void loadAll()}>
            Refresh
          </Button>
        </div>

        <p className="ck-card-context" style={{ marginBottom: 16 }}>
          Connect external apps — such as your university&apos;s own standalone self-hosted n8n instance — without embedding third-party engines inside CKMOS. Every delivery includes an <span className="ck-mono-id">X-CKMOS-Signature</span> header.
        </p>

        {createdSecret && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <div style={{ minWidth: 0 }}>
              <strong>Save signing secret for &ldquo;{createdSecret.name}&rdquo; now.</strong> It will not be shown again.
              <div className="ck-mono-id" style={{ marginTop: 6, wordBreak: 'break-all' }}>
                {createdSecret.secret}
              </div>
            </div>
            <Button variant="primary" onClick={() => void handleCopySecret(createdSecret.secret)}>
              {copied ? 'Copied' : 'Copy secret'}
            </Button>
          </div>
        )}

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void loadAll()}>
              Retry
            </Button>
          </div>
        )}

        <form onSubmit={handleCreate} className="ck-card ck-card-compact" style={{ marginBottom: 18 }}>
          <div className="ck-label">New Subscription</div>
          <div className="ck-filter-bar" style={{ marginBottom: 8 }}>
            <input
              type="text"
              className="ck-input"
              aria-label="Subscription name"
              placeholder="e.g. Campus n8n Alerts"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ minWidth: 220 }}
            />
            <input
              type="url"
              className="ck-input"
              aria-label="HTTPS target URL"
              placeholder="https://n8n.college.edu/webhook/ckmos"
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              style={{ flex: 1, minWidth: 260 }}
            />
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Creating…' : 'Create webhook'}
            </Button>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {ALLOWED_WEBHOOK_EVENTS.map((ev) => {
              const checked = selectedEvents.includes(ev);
              return (
                <label
                  key={ev}
                  className="ck-mono-id"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '5px 10px',
                    borderRadius: 999,
                    border: checked ? '1px solid var(--ink)' : 'var(--border)',
                    background: checked ? 'var(--ivory)' : 'var(--white)',
                    cursor: 'pointer',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleEvent(ev)}
                  />
                  {ev}
                </label>
              );
            })}
          </div>
        </form>

        <div className="ck-label" style={{ marginBottom: 8 }}>Active &amp; Revoked Subscriptions</div>
        <div className="ck-table-wrap" style={{ marginBottom: 24 }}>
          <table className="ck-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Target URL</th>
                <th>Events</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={5}>
                      <div className="ck-skeleton" style={{ height: 20, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : subscriptions.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 24 }}>
                    No webhook subscriptions configured yet. Add an HTTPS endpoint above to start receiving signed events.
                  </td>
                </tr>
              ) : (
                subscriptions.map((sub) => (
                  <tr key={sub.id}>
                    <td style={{ fontWeight: 600 }}>{sub.name}</td>
                    <td className="ck-mono-id" style={{ wordBreak: 'break-all' }}>{sub.targetUrl}</td>
                    <td className="ck-mono-id">{sub.events.join(', ')}</td>
                    <td>
                      <span className={sub.isActive ? 'ck-badge ck-badge-mint' : 'ck-badge'}>
                        {sub.isActive ? 'ACTIVE' : 'REVOKED'}
                      </span>
                    </td>
                    <td>
                      {sub.isActive ? (
                        <Button
                          variant="secondary"
                          disabled={revokingId === sub.id}
                          onClick={() => void handleRevoke(sub.id)}
                        >
                          {revokingId === sub.id ? 'Revoking…' : 'Revoke'}
                        </Button>
                      ) : (
                        <span className="ck-meta">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="ck-label" style={{ marginBottom: 8 }}>Recent Deliveries</div>
        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Event</th>
                <th className="num">HTTP</th>
                <th className="num">Attempts</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 24 }}>
                    No delivery attempts recorded yet. Deliveries will appear here once the outbox dispatcher runs.
                  </td>
                </tr>
              ) : (
                deliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="ck-mono-id">{d.id.slice(0, 8)}</td>
                    <td className="ck-mono-id">{d.eventType}</td>
                    <td className="num">{d.httpStatus ?? '—'}</td>
                    <td className="num">{d.attempts}</td>
                    <td>
                      <span
                        className={
                          d.status === 'SUCCEEDED'
                            ? 'ck-badge ck-badge-mint'
                            : d.status === 'FAILED'
                              ? 'ck-badge ck-badge-yellow'
                              : 'ck-badge'
                        }
                      >
                        {d.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
