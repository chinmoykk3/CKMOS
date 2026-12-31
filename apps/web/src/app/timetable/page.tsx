'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import type { TimetableSlotDto } from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import { StatCard } from '@/components/StatCard';
import { fetchTimetable } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import {
  buildTimetableCsv,
  buildTimetableMatrix,
  computeTimetableStats,
  DAY_NAME_MAP,
  subjectToneClass,
} from '@/lib/timetable-grid';

type FilterMode = 'all' | 'course' | 'faculty' | 'room';
type ViewLayout = 'grid' | 'list';

export default function TimetablePage() {
  const { session } = useAuth();
  const { toast } = useFeedback();

  const isAdmin = session?.portal === 'admin';
  const isHod =
    !isAdmin &&
    Boolean(session?.user.isHod || session?.user.roles?.includes('HOD'));
  const canManage = isAdmin || isHod;

  const [slots, setSlots] = useState<TimetableSlotDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [filterValue, setFilterValue] = useState('');
  const [search, setSearch] = useState('');
  const [layout, setLayout] = useState<ViewLayout>('grid');
  const [showSaturday, setShowSaturday] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchTimetable();
    if (res.ok) {
      setSlots(res.data);
    } else {
      setError(res.error);
      setSlots([]);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filterChoices = useMemo(() => {
    const courses = new Set<string>();
    const faculty = new Set<string>();
    const rooms = new Set<string>();
    for (const s of slots) {
      courses.add(`${s.courseCode} (${s.sectionCode})`);
      faculty.add(s.facultyName);
      rooms.add(s.room);
    }
    return {
      course: Array.from(courses).sort(),
      faculty: Array.from(faculty).sort(),
      room: Array.from(rooms).sort(),
    };
  }, [slots]);

  const filteredSlots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return slots.filter((slot) => {
      if (filterMode === 'course' && filterValue) {
        if (`${slot.courseCode} (${slot.sectionCode})` !== filterValue) return false;
      } else if (filterMode === 'faculty' && filterValue) {
        if (slot.facultyName !== filterValue) return false;
      } else if (filterMode === 'room' && filterValue) {
        if (slot.room !== filterValue) return false;
      }
      if (!q) return true;
      return (
        slot.courseCode.toLowerCase().includes(q) ||
        slot.courseTitle.toLowerCase().includes(q) ||
        slot.sectionCode.toLowerCase().includes(q) ||
        slot.room.toLowerCase().includes(q) ||
        slot.facultyName.toLowerCase().includes(q)
      );
    });
  }, [slots, filterMode, filterValue, search]);

  const stats = useMemo(() => computeTimetableStats(filteredSlots), [filteredSlots]);
  const matrix = useMemo(
    () => buildTimetableMatrix(filteredSlots, showSaturday),
    [filteredSlots, showSaturday],
  );

  const activeScopeLabel = useMemo(() => {
    if (filterMode === 'all' || !filterValue) return 'All visible classes';
    if (filterMode === 'course') return `Course: ${filterValue}`;
    if (filterMode === 'faculty') return `Faculty: ${filterValue}`;
    return `Room: ${filterValue}`;
  }, [filterMode, filterValue]);

  function handleModeChange(nextMode: FilterMode) {
    setFilterMode(nextMode);
    if (nextMode === 'all') {
      setFilterValue('');
      return;
    }
    const choices = filterChoices[nextMode];
    setFilterValue(choices[0] ?? '');
  }

  function handleExportCsv() {
    if (filteredSlots.length === 0) {
      toast('No timetable slots to export for this filter.', 'warning', 'Nothing to export');
      return;
    }
    const csv = buildTimetableCsv(filteredSlots);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const slug =
      filterMode === 'all' || !filterValue
        ? 'all'
        : filterValue.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `ckmos-timetable-${slug || 'schedule'}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    toast(
      `Exported ${filteredSlots.length} class slot(s) to CSV.`,
      'success',
      'Timetable exported',
    );
  }

  function handlePrint() {
    if (filteredSlots.length === 0) {
      toast('No timetable slots to print for this filter.', 'warning', 'Nothing to print');
      return;
    }
    window.print();
  }

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        {/* Print-only clean header */}
        <div className="ck-print-only" style={{ marginBottom: 18, borderBottom: '2px solid #171918', paddingBottom: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
            <div>
              <div className="ck-label">CKMOS University ERP · Weekly Timetable</div>
              <h1 style={{ margin: '4px 0 0', fontSize: '1.5rem' }}>{activeScopeLabel}</h1>
            </div>
            <div className="ck-meta">
              Printed {new Date().toLocaleDateString()} · {stats.totalClasses} class(es)
            </div>
          </div>
        </div>

        <div className="ck-hero-header ck-no-print">
          <div className="ck-hero-meta">
            <span className="ck-label">
              {isAdmin
                ? 'Schedule Matrix · All Departments'
                : isHod
                  ? `HOD Timetable · ${session?.user.departmentCode || 'Department'}`
                  : session?.portal === 'faculty'
                    ? 'My Weekly Teaching Schedule'
                    : 'Weekly Class Timetable'}
            </span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Button variant="secondary" onClick={handleExportCsv} disabled={loading || filteredSlots.length === 0}>
                Export CSV
              </Button>
              <Button variant="primary" onClick={handlePrint} disabled={loading || filteredSlots.length === 0}>
                Print / Save PDF
              </Button>
              {canManage && (
                <Link href="/faculty" className="ck-btn ck-btn-secondary">
                  Edit / Auto-Generate
                </Link>
              )}
            </div>
          </div>
          <h1 className="ck-headline" style={{ margin: 0 }}>
            Weekly timetable grid.
          </h1>
        </div>

        <div className="ck-bento ck-no-print" style={{ marginBottom: 20 }}>
          <StatCard
            className="col-4"
            variant="dark"
            label="Weekly Classes"
            value={loading ? '—' : String(stats.totalClasses)}
            context={`${stats.uniqueCourses} course section(s) · ${activeScopeLabel}`}
          />
          <StatCard
            className="col-4"
            variant="mint"
            label="Active Rooms"
            value={loading ? '—' : String(stats.uniqueRooms)}
            context={`${stats.uniqueFaculty} faculty member(s) scheduled.`}
          />
          <StatCard
            className="col-4"
            variant={stats.peakDayCount > 0 ? 'yellow' : 'white'}
            label="Peak Day"
            value={loading ? '—' : stats.peakDayLabel}
            context={
              stats.peakDayCount > 0
                ? `${stats.peakDayCount} scheduled session(s) on ${stats.peakDayLabel}.`
                : 'No sessions scheduled yet.'
            }
          />
        </div>

        {error && (
          <div className="ck-notice ck-notice-warn ck-no-print" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        )}

        {/* Filter & layout controls */}
        <section className="ck-card ck-card-compact ck-no-print" style={{ marginBottom: 18, gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'course', label: 'By Course' },
                  { id: 'faculty', label: 'By Faculty' },
                  { id: 'room', label: 'By Room' },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  className={filterMode === pill.id ? 'ck-btn ck-btn-primary' : 'ck-btn ck-btn-secondary'}
                  style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                  onClick={() => handleModeChange(pill.id)}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={showSaturday}
                  onChange={(e) => setShowSaturday(e.target.checked)}
                />
                <span>Include Saturday</span>
              </label>
              <button
                type="button"
                className={layout === 'grid' ? 'ck-btn ck-btn-primary' : 'ck-btn ck-btn-secondary'}
                style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                onClick={() => setLayout('grid')}
              >
                Grid view
              </button>
              <button
                type="button"
                className={layout === 'list' ? 'ck-btn ck-btn-primary' : 'ck-btn ck-btn-secondary'}
                style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                onClick={() => setLayout('list')}
              >
                List view
              </button>
            </div>
          </div>

          <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
            {filterMode !== 'all' && (
              <select
                className="ck-select"
                aria-label={`Filter timetable by ${filterMode}`}
                value={filterValue}
                onChange={(e) => setFilterValue(e.target.value)}
                style={{ minWidth: 220 }}
              >
                {filterChoices[filterMode].length === 0 ? (
                  <option value="">No options available</option>
                ) : (
                  filterChoices[filterMode].map((choice) => (
                    <option key={choice} value={choice}>
                      {choice}
                    </option>
                  ))
                )}
              </select>
            )}
            <input
              type="search"
              className="ck-input"
              placeholder="Search course, faculty, or room…"
              aria-label="Search timetable"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ flex: 1, minWidth: 220 }}
            />
            <Button variant="secondary" onClick={() => void load()}>
              Refresh
            </Button>
          </div>
        </section>

        {loading ? (
          <div className="ck-card" style={{ padding: 24 }}>
            <div className="ck-skeleton" style={{ height: 220, width: '100%' }} />
          </div>
        ) : filteredSlots.length === 0 ? (
          <div className="ck-card" style={{ padding: 28 }}>
            <div className="ck-label">No classes matched</div>
            <p className="ck-card-context" style={{ marginTop: 6 }}>
              {slots.length === 0
                ? 'No timetable slots are published yet. Admins and HODs can auto-generate a conflict-free schedule from the Faculty page.'
                : 'Try clearing your search or switching back to "All".'}
            </p>
            {canManage && slots.length === 0 && (
              <div>
                <Link href="/faculty" className="ck-btn ck-btn-primary">
                  Open Auto-Generate Timetable
                </Link>
              </div>
            )}
          </div>
        ) : layout === 'grid' ? (
          <div className="ck-tt-scroll">
            <table className="ck-tt-grid">
              <thead>
                <tr>
                  <th className="ck-tt-time-col">Period</th>
                  {matrix.days.map((d) => (
                    <th key={d.day}>
                      <span>{d.short}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.rows.map((row) => (
                  <tr key={row.key}>
                    <td className="ck-tt-time-cell ck-mono-id">
                      <div>{row.startTime}</div>
                      <div className="ck-tt-time-end">{row.endTime}</div>
                    </td>
                    {matrix.days.map((d) => {
                      const items = row.cells[d.day] ?? [];
                      return (
                        <td key={d.day} className="ck-tt-day-cell">
                          {items.length === 0 ? (
                            <span className="ck-tt-empty">—</span>
                          ) : (
                            <div className="ck-tt-stack">
                              {items.map((slot) => (
                                <article
                                  key={slot.id}
                                  className={`ck-tt-slot ${subjectToneClass(slot.courseCode)}`}
                                >
                                  <div className="ck-tt-slot-top">
                                    <span className="ck-mono-id ck-tt-code">
                                      {slot.courseCode}
                                    </span>
                                    <span className="ck-mono-id ck-tt-room">
                                      {slot.room}
                                    </span>
                                  </div>
                                  <div className="ck-tt-title">{slot.courseTitle}</div>
                                  <div className="ck-tt-meta">
                                    Sec {slot.sectionCode} · {slot.facultyName}
                                  </div>
                                </article>
                              ))}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="ck-table-wrap">
            <table className="ck-table">
              <thead>
                <tr>
                  <th>Day</th>
                  <th>Time</th>
                  <th>Course</th>
                  <th>Room</th>
                  <th>Faculty</th>
                </tr>
              </thead>
              <tbody>
                {[...filteredSlots]
                  .sort((a, b) =>
                    a.dayOfWeek !== b.dayOfWeek
                      ? a.dayOfWeek - b.dayOfWeek
                      : a.startTime.localeCompare(b.startTime),
                  )
                  .map((slot) => (
                    <tr key={slot.id}>
                      <td>
                        <span className="ck-badge">
                          {DAY_NAME_MAP[slot.dayOfWeek] ?? slot.dayOfWeek}
                        </span>
                      </td>
                      <td className="ck-mono-id">
                        {slot.startTime}–{slot.endTime}
                      </td>
                      <td>
                        <span className="ck-mono-id">{slot.courseCode}</span> ({slot.sectionCode}) · {slot.courseTitle}
                      </td>
                      <td className="ck-mono-id">{slot.room}</td>
                      <td>{slot.facultyName}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
