'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import { fetchEvents, postEventJson, type CampusEventView } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { downloadCsv } from '@/lib/csv';

const EVENT_TYPES: Array<'ALL' | CampusEventView['eventType']> = [
  'ALL',
  'HOLIDAY',
  'EXAM',
  'SEMINAR',
  'FEST',
  'DEADLINE',
  'MEETING',
];

function typeBadge(t: string): string {
  if (t === 'HOLIDAY' || t === 'FEST') return 'ck-badge ck-badge-mint';
  if (t === 'EXAM' || t === 'DEADLINE') return 'ck-badge ck-badge-yellow';
  return 'ck-badge';
}

export default function CalendarPage() {
  const { session } = useAuth();
  const { confirm, toast } = useFeedback();
  const isAdmin = session?.portal === 'admin';
  const isHod = session?.portal === 'faculty' && Boolean(session.user.isHod || session.user.roles?.includes('HOD'));
  const canCreate = isAdmin || isHod;

  const [events, setEvents] = useState<CampusEventView[]>([]);
  const [filter, setFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [eventType, setEventType] = useState<CampusEventView['eventType']>('SEMINAR');
  const [location, setLocation] = useState('Main Auditorium');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [capacity, setCapacity] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchEvents(filter);
    if (res.ok) setEvents(res.data);
    else setError(res.error);
    setLoading(false);
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postEventJson('', {
      title,
      eventType,
      location,
      startDate,
      endDate,
      ...(capacity.trim() ? { capacity: Number(capacity) } : {}),
    });
    setSaving(false);
    if (res.ok) {
      setTitle('');
      setCapacity('');
      setNotice(`Published "${res.data.title}" (${res.data.startDate}).`);
      await load();
    } else setError(res.error);
  }

  async function handleRsvp(id: string) {
    setSaving(true);
    setError(null);
    const res = await postEventJson(`/${encodeURIComponent(id)}/rsvp`, {});
    setSaving(false);
    if (res.ok) {
      await load();
    } else setError(res.error);
  }

  async function handleDelete(id: string) {
    const eventItem = events.find((e) => e.id === id);
    const confirmed = await confirm({
      eyebrow: 'Calendar · Remove Event',
      title: eventItem ? `Remove "${eventItem.title}"?` : 'Remove this event?',
      detail: eventItem ? `${eventItem.eventType} · ${eventItem.startDate.slice(0, 10)}` : undefined,
      message: 'This event will be removed from the campus calendar for students and faculty.',
      confirmLabel: 'Remove event',
      cancelLabel: 'Keep event',
      tone: 'danger',
    });
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    const res = await postEventJson(`/${encodeURIComponent(id)}`, {}, 'DELETE');
    setSaving(false);
    if (res.ok) {
      setNotice('Event removed from calendar.');
      await load();
    } else setError(res.error);
  }

  function handleExportCsv() {
    if (events.length === 0) return;
    downloadCsv(
      `ckmos-calendar-${filter.toLowerCase()}.csv`,
      ['Title', 'Type', 'Location', 'Start Date', 'End Date', 'RSVPs', 'Capacity'],
      events.map((ev) => [
        ev.title,
        ev.eventType,
        ev.location,
        ev.startDate,
        ev.endDate,
        ev.rsvpCount,
        ev.capacity ?? '',
      ]),
    );
    toast(`Exported ${events.length} event(s) to CSV.`, 'success', 'CSV exported');
  }

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
          <div>
            <div className="ck-label">Academic Calendar &amp; Campus Life</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Events &amp; Calendar
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            {EVENT_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFilter(t)}
                className={filter === t ? 'ck-badge ck-badge-mint' : 'ck-badge'}
                style={{ cursor: 'pointer' }}
              >
                {t}
              </button>
            ))}
            <Button variant="secondary" disabled={events.length === 0} onClick={handleExportCsv}>
              Export CSV
            </Button>
          </div>
        </div>

        {notice && <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status"><span>{notice}</span></div>}
        {error && <div className="ck-notice ck-notice-warn" role="alert"><span>{error}</span></div>}

        {canCreate && (
          <section className="ck-card ck-card-compact" style={{ marginBottom: 16 }}>
            <div className="ck-label">Publish Calendar Event</div>
            <form onSubmit={(e) => void handleCreate(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input className="ck-input" placeholder="Event title" value={title} onChange={(e) => setTitle(e.target.value)} required style={{ flex: 1, minWidth: 180 }} />
              <select className="ck-select" value={eventType} onChange={(e) => setEventType(e.target.value as CampusEventView['eventType'])}>
                {EVENT_TYPES.filter((t) => t !== 'ALL').map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <input className="ck-input" placeholder="Location" value={location} onChange={(e) => setLocation(e.target.value)} style={{ width: 145 }} />
              <input className="ck-input ck-mono-id" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
              <input className="ck-input ck-mono-id" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
              <input className="ck-input ck-mono-id" type="number" min={1} placeholder="Cap (opt)" value={capacity} onChange={(e) => setCapacity(e.target.value)} style={{ width: 100 }} />
              <Button variant="primary" type="submit" disabled={saving}>Publish</Button>
            </form>
          </section>
        )}

        {loading ? (
          <div className="ck-skeleton" style={{ height: 140, width: '100%' }} />
        ) : events.length === 0 ? (
          <div className="ck-card ck-card-compact">
            <p className="ck-card-context" style={{ margin: 0 }}>
              No events scheduled for this filter yet.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: 14 }}>
            {events.map((ev) => (
              <article key={ev.id} className="ck-card ck-card-compact" style={{ gap: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span className={typeBadge(ev.eventType)}>{ev.eventType}</span>
                  <span className="ck-mono-id" style={{ fontSize: '0.75rem', fontWeight: 600 }}>
                    {ev.startDate}{ev.endDate !== ev.startDate ? ` → ${ev.endDate}` : ''}
                  </span>
                </div>
                <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>{ev.title}</div>
                <div className="ck-meta" style={{ opacity: 0.78 }}>{ev.location}</div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto', paddingTop: 8, borderTop: 'var(--border)' }}>
                  <span className="ck-mono-id" style={{ fontSize: '0.74rem' }}>
                    {ev.rsvpCount}{ev.capacity ? ` / ${ev.capacity}` : ''} going
                  </span>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <Button
                      variant={ev.myRsvp ? 'secondary' : 'primary'}
                      disabled={saving}
                      onClick={() => void handleRsvp(ev.id)}
                    >
                      {ev.myRsvp ? 'Going ✓' : 'RSVP'}
                    </Button>
                    {canCreate && (
                      <Button variant="secondary" disabled={saving} onClick={() => void handleDelete(ev.id)}>
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
