'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { NotificationCategory, NotificationDto } from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  createNotificationApi,
  fetchNotifications,
  markAllNotificationsReadApi,
  markNotificationReadApi,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

const CATEGORIES: NotificationCategory[] = [
  'NOTICE',
  'ATTENDANCE',
  'FINANCE',
  'EXAMINATION',
  'WORKFLOW',
  'SYSTEM',
];

const ROLES = ['ALL', 'STUDENT', 'FACULTY', 'HOD', 'FINANCE_OFFICER', 'EXAM_CONTROLLER'];

export default function NotificationsPage() {
  const { session } = useAuth();
  const isAdmin = session?.portal === 'admin';
  const [items, setItems] = useState<NotificationDto[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<NotificationCategory>('NOTICE');
  const [recipientRole, setRecipientRole] = useState('ALL');
  const [publishing, setPublishing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchNotifications({
      unreadOnly,
      category: categoryFilter || undefined,
      limit: 30,
    });
    if (res.ok) {
      setItems(res.data.data);
      setUnreadCount(res.data.unreadCount);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('ckmos:notifications-changed', {
            detail: { unreadCount: res.data.unreadCount },
          }),
        );
      }
    } else {
      setError(res.error);
      setItems([]);
    }
    setLoading(false);
  }, [unreadOnly, categoryFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) {
      setError('Enter both a notice title and message.');
      return;
    }
    setPublishing(true);
    setError(null);
    setFeedback(null);
    const res = await createNotificationApi({
      title: title.trim(),
      body: body.trim(),
      category,
      recipientRole,
    });
    if (res.ok) {
      setFeedback(`Published notice "${res.data.title}" to ${res.data.recipientRole}.`);
      setTitle('');
      setBody('');
      await load();
    } else {
      setError(res.error);
    }
    setPublishing(false);
  }

  async function handleMarkRead(id: string) {
    const res = await markNotificationReadApi(id);
    if (res.ok) await load();
    else setError(res.error);
  }

  async function handleMarkAllRead() {
    const res = await markAllNotificationsReadApi();
    if (res.ok) {
      setFeedback('All notifications marked as read.');
      await load();
    } else {
      setError(res.error);
    }
  }

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <div className="ck-label">Communication · Notices &amp; Alerts</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Notifications ({unreadCount} unread)
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button
              variant={unreadOnly ? 'primary' : 'secondary'}
              onClick={() => setUnreadOnly((prev) => !prev)}
            >
              {unreadOnly ? 'Showing unread' : 'Unread only'}
            </Button>
            {unreadCount > 0 && (
              <Button variant="secondary" onClick={() => void handleMarkAllRead()}>
                Mark all read
              </Button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
          <button
            type="button"
            className={categoryFilter === '' ? 'ck-btn ck-btn-primary' : 'ck-btn ck-btn-secondary'}
            style={{ padding: '5px 12px', fontSize: '0.75rem' }}
            onClick={() => setCategoryFilter('')}
          >
            All
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              className={categoryFilter === cat ? 'ck-btn ck-btn-primary' : 'ck-btn ck-btn-secondary'}
              style={{ padding: '5px 12px', fontSize: '0.75rem' }}
              onClick={() => setCategoryFilter(categoryFilter === cat ? '' : cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        {isAdmin && (
          <form onSubmit={handlePublish} className="ck-card ck-card-compact" style={{ marginBottom: 18 }}>
          <div className="ck-label">Publish Institutional Notice</div>
          <div className="ck-filter-bar" style={{ marginBottom: 8 }}>
            <input
              type="text"
              className="ck-input"
              aria-label="Notice title"
              placeholder="Notice title (e.g. Exam timetable out)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{ flex: 1, minWidth: 220 }}
            />
            <select
              className="ck-select"
              aria-label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value as NotificationCategory)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              className="ck-select"
              aria-label="Recipient role"
              value={recipientRole}
              onChange={(e) => setRecipientRole(e.target.value)}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>To: {r}</option>
              ))}
            </select>
            <Button type="submit" variant="primary" disabled={publishing}>
              {publishing ? 'Publishing…' : 'Publish notice'}
            </Button>
          </div>
          <textarea
            rows={2}
            aria-label="Notice message"
            placeholder="Write a concise, clear message without sensitive student details…"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            style={{
              width: '100%',
              border: 'var(--border)',
              borderRadius: 12,
              padding: 10,
              background: 'var(--ivory)',
              color: 'var(--ink)',
              fontFamily: 'var(--font-head)',
              fontSize: '0.875rem',
            }}
          />
        </form>
        )}

        {feedback && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        )}

        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Notice</th>
                <th>Category</th>
                <th>Audience</th>
                <th>Date</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={5}>
                      <div className="ck-skeleton" style={{ height: 22, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 28 }}>
                    {error
                      ? 'Start PostgreSQL and the API, then refresh.'
                      : 'No notifications yet. Publish your first institutional notice above.'}
                  </td>
                </tr>
              ) : (
                items.map((n) => (
                  <tr key={n.id} style={{ background: n.isRead ? 'transparent' : 'var(--ivory)' }}>
                    <td>
                      <div style={{ fontWeight: n.isRead ? 500 : 700 }}>{n.title}</div>
                      <div className="ck-card-context" style={{ marginTop: 2 }}>{n.body}</div>
                    </td>
                    <td>
                      <span className={n.isRead ? 'ck-badge' : 'ck-badge ck-badge-yellow'}>
                        {n.category}
                      </span>
                    </td>
                    <td className="ck-mono-id">{n.recipientRole}</td>
                    <td className="ck-mono-id">{n.createdAt.slice(0, 10)}</td>
                    <td>
                      {!n.isRead ? (
                        <Button variant="secondary" onClick={() => void handleMarkRead(n.id)}>
                          Mark read
                        </Button>
                      ) : (
                        <span className="ck-meta">Read</span>
                      )}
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
