'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import {
  createGrievanceApi,
  fetchGrievances,
  transitionGrievanceApi,
  type GrievanceTicketView,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { downloadCsv } from '@/lib/csv';

const CATEGORIES: GrievanceTicketView['category'][] = [
  'ACADEMIC',
  'EXAM',
  'FINANCE',
  'HOSTEL',
  'TRANSPORT',
  'IT',
  'GENERAL',
];

const PRIORITIES: GrievanceTicketView['priority'][] = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const STATUSES: Array<'ALL' | GrievanceTicketView['status']> = [
  'ALL',
  'OPEN',
  'IN_REVIEW',
  'ESCALATED',
  'RESOLVED',
  'CLOSED',
];

function statusBadge(status: string): string {
  if (status === 'RESOLVED' || status === 'CLOSED') return 'ck-badge ck-badge-mint';
  if (status === 'ESCALATED' || status === 'IN_REVIEW' || status === 'OPEN') {
    return 'ck-badge ck-badge-yellow';
  }
  return 'ck-badge';
}

export default function GrievancesPage() {
  const { session } = useAuth();
  const { confirm, toast } = useFeedback();
  const isAdmin = session?.portal === 'admin';
  const isHod =
    session?.portal === 'faculty' &&
    Boolean(session.user.isHod || session.user.roles?.includes('HOD'));
  const canTriage = isAdmin || isHod;

  const [tickets, setTickets] = useState<GrievanceTicketView[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // New ticket form
  const [category, setCategory] = useState<GrievanceTicketView['category']>('ACADEMIC');
  const [priority, setPriority] = useState<GrievanceTicketView['priority']>('NORMAL');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Selected ticket for triage / note
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [resolutionNote, setResolutionNote] = useState('');
  const [acting, setActing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchGrievances({ status: statusFilter, category: categoryFilter });
    if (res.ok) {
      setTickets(res.data);
      setSelectedId((prev) =>
        prev && res.data.some((t) => t.id === prev) ? prev : res.data[0]?.id ?? null,
      );
    } else {
      setError(res.error);
    }
    setLoading(false);
  }, [statusFilter, categoryFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeTicket = tickets.find((t) => t.id === selectedId) ?? null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    const res = await createGrievanceApi({
      category,
      priority,
      subject,
      description,
      departmentCode: session?.user.departmentCode ?? undefined,
    });
    setSubmitting(false);
    if (res.ok) {
      setSubject('');
      setDescription('');
      setNotice(`Ticket ${res.data.ticketNo} submitted and routed to ${res.data.assignedToRole}.`);
      await load();
      setSelectedId(res.data.id);
    } else {
      setError(res.error);
    }
  }

  async function handleTransition(nextStatus: GrievanceTicketView['status']) {
    if (!activeTicket) return;
    if (nextStatus === 'ESCALATED' || nextStatus === 'CLOSED') {
      const confirmed = await confirm({
        eyebrow: nextStatus === 'ESCALATED' ? 'Grievances · Escalate Ticket' : 'Grievances · Close Ticket',
        title:
          nextStatus === 'ESCALATED'
            ? `Escalate ${activeTicket.ticketNo}?`
            : `Close ${activeTicket.ticketNo}?`,
        detail: `${activeTicket.subject} · ${activeTicket.category} · ${activeTicket.priority}`,
        message:
          nextStatus === 'ESCALATED'
            ? 'Escalating flags this ticket for higher administrative review.'
            : 'Closed tickets are finalized and archived from active triage queues.',
        confirmLabel: nextStatus === 'ESCALATED' ? 'Escalate ticket' : 'Close ticket',
        cancelLabel: 'Cancel',
        tone: nextStatus === 'ESCALATED' ? 'danger' : 'default',
      });
      if (!confirmed) return;
    }

    setActing(true);
    setError(null);
    setNotice(null);
    const res = await transitionGrievanceApi(activeTicket.id, {
      status: nextStatus,
      resolutionNote: resolutionNote.trim() || undefined,
    });
    setActing(false);
    if (res.ok) {
      setResolutionNote('');
      setNotice(`Ticket ${res.data.ticketNo} moved to ${res.data.status}.`);
      await load();
    } else {
      setError(res.error);
    }
  }

  function handleExportCsv() {
    if (tickets.length === 0) return;
    downloadCsv(
      `ckmos-grievances-${statusFilter.toLowerCase()}.csv`,
      ['Ticket No', 'Subject', 'Category', 'Priority', 'Status', 'Created By', 'Assigned Role', 'Dept', 'Resolution Note'],
      tickets.map((t) => [
        t.ticketNo,
        t.subject,
        t.category,
        t.priority,
        t.status,
        t.createdByName,
        t.assignedToRole,
        t.departmentCode ?? '',
        t.resolutionNote ?? '',
      ]),
    );
    toast(`Exported ${tickets.length} grievance ticket(s) to CSV.`, 'success', 'CSV exported');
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
            marginBottom: 14,
          }}
        >
          <div>
            <div className="ck-label">
              Helpdesk &amp; Grievance Redressal ·{' '}
              {isAdmin ? 'All Institution Tickets' : isHod ? 'Department & Own Tickets' : 'My Tickets'}
            </div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Grievances &amp; Support
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select
              className="ck-select"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>Status: {s}</option>
              ))}
            </select>
            <select
              className="ck-select"
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="ALL">Category: ALL</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <Button variant="secondary" disabled={tickets.length === 0} onClick={handleExportCsv}>
              Export CSV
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

        <section className="ck-card ck-card-compact" style={{ marginBottom: 16 }}>
          <div className="ck-label">Submit New Ticket</div>
          <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'grid', gap: 10 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <select
                className="ck-select"
                aria-label="Ticket category"
                value={category}
                onChange={(e) => setCategory(e.target.value as GrievanceTicketView['category'])}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <select
                className="ck-select"
                aria-label="Ticket priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as GrievanceTicketView['priority'])}
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>Priority: {p}</option>
                ))}
              </select>
              <input
                type="text"
                className="ck-input"
                placeholder="Short subject (e.g. Attendance discrepancy in CS201)"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                required
                minLength={4}
                style={{ flex: 1, minWidth: 240 }}
              />
            </div>
            <textarea
              rows={2}
              className="ck-input"
              placeholder="Describe the issue clearly (at least 10 characters)…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              minLength={10}
              style={{ width: '100%', padding: 10, fontFamily: 'var(--font-head)' }}
            />
            <div>
              <Button variant="primary" type="submit" disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit ticket'}
              </Button>
            </div>
          </form>
        </section>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1.3fr) minmax(0, 1fr)',
            gap: 16,
            alignItems: 'start',
          }}
        >
          <section className="ck-card ck-card-compact">
            <div className="ck-label">Tickets ({tickets.length})</div>
            {loading ? (
              <div className="ck-skeleton" style={{ height: 140, width: '100%' }} />
            ) : tickets.length === 0 ? (
              <p className="ck-card-context" style={{ margin: 0 }}>
                No tickets match the current filter.
              </p>
            ) : (
              <div className="ck-table-wrap">
                <table className="ck-table">
                  <thead>
                    <tr>
                      <th>Ticket</th>
                      <th>Category</th>
                      <th>Priority</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tickets.map((t) => (
                      <tr
                        key={t.id}
                        onClick={() => setSelectedId(t.id)}
                        style={{
                          cursor: 'pointer',
                          background: t.id === selectedId ? 'var(--ivory)' : undefined,
                        }}
                      >
                        <td>
                          <div style={{ fontWeight: 600 }}>{t.subject}</div>
                          <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                            {t.ticketNo} · {t.createdByName}
                          </div>
                        </td>
                        <td className="ck-mono-id">{t.category}</td>
                        <td className="ck-mono-id">{t.priority}</td>
                        <td>
                          <span className={statusBadge(t.status)}>{t.status}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="ck-card ck-card-compact">
            <div className="ck-label">Ticket Details</div>
            {!activeTicket ? (
              <p className="ck-card-context" style={{ margin: 0 }}>
                Select a ticket to view its details and resolution history.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className="ck-mono-id" style={{ fontWeight: 700 }}>
                    {activeTicket.ticketNo}
                  </span>
                  <span className={statusBadge(activeTicket.status)}>{activeTicket.status}</span>
                </div>
                <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>{activeTicket.subject}</div>
                <p className="ck-card-context" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                  {activeTicket.description}
                </p>
                <div className="ck-mono-id" style={{ fontSize: '0.72rem', opacity: 0.72 }}>
                  Routed to: {activeTicket.assignedToRole}
                  {activeTicket.departmentCode ? ` · Dept: ${activeTicket.departmentCode}` : ''}
                </div>
                {activeTicket.resolutionNote && (
                  <div
                    style={{
                      background: 'var(--mint)',
                      border: 'var(--border)',
                      borderRadius: 12,
                      padding: 10,
                    }}
                  >
                    <div className="ck-label" style={{ fontSize: '0.62rem' }}>Resolution Note</div>
                    <div style={{ marginTop: 4, fontSize: '0.86rem' }}>{activeTicket.resolutionNote}</div>
                  </div>
                )}

                {canTriage && activeTicket.status !== 'CLOSED' && (
                  <div style={{ borderTop: 'var(--border)', paddingTop: 10, display: 'grid', gap: 8 }}>
                    <textarea
                      rows={2}
                      className="ck-input"
                      placeholder="Add triage or resolution note…"
                      value={resolutionNote}
                      onChange={(e) => setResolutionNote(e.target.value)}
                      style={{ width: '100%', padding: 8 }}
                    />
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      {activeTicket.status !== 'IN_REVIEW' && (
                        <Button variant="secondary" disabled={acting} onClick={() => void handleTransition('IN_REVIEW')}>
                          Mark in review
                        </Button>
                      )}
                      {activeTicket.status !== 'ESCALATED' && (
                        <Button variant="secondary" disabled={acting} onClick={() => void handleTransition('ESCALATED')}>
                          Escalate
                        </Button>
                      )}
                      {activeTicket.status !== 'RESOLVED' && (
                        <Button variant="primary" disabled={acting} onClick={() => void handleTransition('RESOLVED')}>
                          Resolve
                        </Button>
                      )}
                      <Button variant="secondary" disabled={acting} onClick={() => void handleTransition('CLOSED')}>
                        Close
                      </Button>
                    </div>
                  </div>
                )}

                {!canTriage && activeTicket.status === 'RESOLVED' && (
                  <div style={{ borderTop: 'var(--border)', paddingTop: 10 }}>
                    <Button variant="primary" disabled={acting} onClick={() => void handleTransition('CLOSED')}>
                      Confirm resolution &amp; close
                    </Button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
