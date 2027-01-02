'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  AttendanceSessionSummaryDto,
  AttendanceStatus,
  CourseOfferingDto,
  DepartmentDto,
  StudentSummaryDto,
} from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  fetchAttendanceSessions,
  fetchCourseOfferings,
  fetchDepartments,
  fetchStudents,
  submitBatchAttendanceApi,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

const STATUS_OPTIONS: AttendanceStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'];

export default function AttendancePage() {
  const { session } = useAuth();
  const isAdmin = session?.portal === 'admin';
  const [sessions, setSessions] = useState<AttendanceSessionSummaryDto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Batch submission state
  const [offerings, setOfferings] = useState<CourseOfferingDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [roster, setRoster] = useState<StudentSummaryDto[]>([]);
  const [marks, setMarks] = useState<Record<string, AttendanceStatus>>({});
  const [courseOfferingId, setCourseOfferingId] = useState('');
  const [sessionDate, setSessionDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [slotNumber, setSlotNumber] = useState(1);
  const [deptFilter, setDeptFilter] = useState('');
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadSessions = useCallback(async (opts: { reset: boolean; cursor?: string | null }) => {
    if (opts.reset) {
      setLoading(true);
      setError(null);
    } else {
      setLoadingMore(true);
    }

    const res = await fetchAttendanceSessions({
      cursor: opts.reset ? null : opts.cursor,
      limit: 20,
    });
    if (res.ok) {
      setSessions((prev) => (opts.reset ? res.data.data : [...prev, ...res.data.data]));
      setNextCursor(res.data.pagination.nextCursor);
      setHasMore(res.data.pagination.hasMore);
      setError(null);
    } else {
      setError(res.error);
      if (opts.reset) setSessions([]);
    }
    setLoading(false);
    setLoadingMore(false);
  }, []);

  useEffect(() => {
    void loadSessions({ reset: true });
    void Promise.all([fetchCourseOfferings(), fetchDepartments()]).then(([offRes, deptRes]) => {
      if (offRes.ok && offRes.data.length > 0) {
        setOfferings(offRes.data);
        setCourseOfferingId((prev) => prev || offRes.data[0].id);
      }
      if (deptRes.ok && deptRes.data.length > 0) {
        setDepartments(deptRes.data);
        setDeptFilter((prev) => prev || deptRes.data[0].code);
      }
    });
  }, [loadSessions]);

  async function handleLoadRoster() {
    setLoadingRoster(true);
    setError(null);
    setFeedback(null);
    const res = await fetchStudents({ department: deptFilter || undefined, limit: 60 });
    if (res.ok) {
      setRoster(res.data.data);
      const initial: Record<string, AttendanceStatus> = {};
      for (const s of res.data.data) initial[s.id] = 'PRESENT';
      setMarks(initial);
    } else {
      setError(res.error);
    }
    setLoadingRoster(false);
  }

  function markAll(status: AttendanceStatus) {
    const next: Record<string, AttendanceStatus> = {};
    for (const s of roster) next[s.id] = status;
    setMarks(next);
  }

  async function handleSubmitBatch() {
    if (!courseOfferingId.trim()) {
      setError('Enter a valid Course Offering UUID before submitting attendance.');
      return;
    }
    if (roster.length === 0) {
      setError('Load a class roster first before submitting attendance.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);

    const res = await submitBatchAttendanceApi({
      courseOfferingId: courseOfferingId.trim(),
      sessionDate,
      slotNumber,
      records: roster.map((s) => ({
        studentId: s.id,
        status: marks[s.id] ?? 'PRESENT',
      })),
    });

    if (res.ok) {
      setFeedback(
        `Submitted session ${res.data.sessionDate} (slot ${res.data.slotNumber}): ${res.data.attendancePercent.toFixed(1)}% attendance (${res.data.totalCount} students).`,
      );
      await loadSessions({ reset: true });
    } else {
      setError(res.error);
    }
    setSubmitting(false);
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
            <div className="ck-label">Operations · Transactional Batch Submit</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Attendance
            </h1>
          </div>
          <Button variant="secondary" onClick={() => void loadSessions({ reset: true })}>
            Refresh
          </Button>
        </div>

        <section className="ck-card ck-card-compact" style={{ marginBottom: 18 }}>
          <div className="ck-label">Submit Class Batch (Up to 150 Students)</div>
          <div className="ck-filter-bar" style={{ marginBottom: 8 }}>
            {offerings.length > 0 ? (
              <select
                className="ck-select"
                aria-label="Select course offering"
                value={courseOfferingId}
                onChange={(e) => setCourseOfferingId(e.target.value)}
                style={{ minWidth: 260 }}
              >
                {offerings.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.courseCode} ({o.sectionCode}) — {o.courseTitle}
                  </option>
                ))}
              </select>
            ) : !loading ? (
              <span className="ck-badge ck-badge-yellow">
                {isAdmin
                  ? 'No course offerings available'
                  : 'No subjects assigned yet — ask your HOD or Admin'}
              </span>
            ) : (
              <div className="ck-skeleton" style={{ height: 38, width: 260, borderRadius: 10 }} />
            )}
            <input
              type="date"
              className="ck-input"
              aria-label="Session date"
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
            />
            <select
              className="ck-select"
              aria-label="Slot number"
              value={slotNumber}
              onChange={(e) => setSlotNumber(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((slot) => (
                <option key={slot} value={slot}>
                  Slot {slot}
                </option>
              ))}
            </select>
            <select
              className="ck-select"
              aria-label="Department roster"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.code}>
                  Dept: {d.code}
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              disabled={loadingRoster}
              onClick={() => void handleLoadRoster()}
            >
              {loadingRoster ? 'Loading…' : 'Load roster'}
            </Button>
          </div>

          {roster.length > 0 && (() => {
            const counts: Record<AttendanceStatus, number> = {
              PRESENT: 0,
              ABSENT: 0,
              LATE: 0,
              EXCUSED: 0,
            };
            for (const s of roster) counts[marks[s.id] ?? 'PRESENT'] += 1;
            return (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="ck-meta">{roster.length} student(s)</span>
                  <span className="ck-badge ck-badge-mint">P: {counts.PRESENT}</span>
                  <span className="ck-badge ck-badge-yellow">A: {counts.ABSENT}</span>
                  <span className="ck-badge">L: {counts.LATE} · E: {counts.EXCUSED}</span>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Button variant="secondary" onClick={() => markAll('PRESENT')}>
                    Mark all present
                  </Button>
                  <Button variant="secondary" onClick={() => markAll('ABSENT')}>
                    Mark all absent
                  </Button>
                  <Button
                    variant="primary"
                    disabled={submitting}
                    onClick={() => void handleSubmitBatch()}
                  >
                    {submitting ? 'Submitting…' : 'Submit attendance'}
                  </Button>
                </div>
              </div>

              <div className="ck-table-wrap">
                <table className="ck-table">
                  <thead>
                    <tr>
                      <th>Reg ID</th>
                      <th>Student</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((s) => (
                      <tr key={s.id}>
                        <td className="ck-mono-id">{s.registrationNumber}</td>
                        <td style={{ fontWeight: 600 }}>{s.fullName}</td>
                        <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {STATUS_OPTIONS.map((opt) => {
                              const active = (marks[s.id] ?? 'PRESENT') === opt;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => setMarks((prev) => ({ ...prev, [s.id]: opt }))}
                                  className="ck-badge"
                                  style={{
                                    cursor: 'pointer',
                                    background: active
                                      ? opt === 'ABSENT'
                                        ? 'var(--yellow)'
                                        : 'var(--ink)'
                                      : 'var(--white)',
                                    color: active
                                      ? opt === 'ABSENT'
                                        ? 'var(--ink)'
                                        : 'var(--white)'
                                      : 'var(--ink)',
                                    borderColor: active ? 'var(--ink)' : 'var(--grey)',
                                  }}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
            );
          })()}
        </section>

        {feedback && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void loadSessions({ reset: true })}>
              Retry
            </Button>
          </div>
        )}

        <div className="ck-label" style={{ marginBottom: 8 }}>Recent Sessions</div>
        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Date</th>
                <th className="num">Slot</th>
                <th>Offering ID</th>
                <th className="num">Present</th>
                <th className="num">Absent</th>
                <th className="num">Total</th>
                <th className="num">Rate</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={7}>
                      <div className="ck-skeleton" style={{ height: 20, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : sessions.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: 28 }}>
                    {error
                      ? 'Start PostgreSQL and the API, then select Refresh.'
                      : 'No attendance sessions submitted yet. Load a roster above to record your first class.'}
                  </td>
                </tr>
              ) : (
                sessions.map((s) => (
                  <tr key={s.id}>
                    <td className="ck-mono-id">{s.sessionDate}</td>
                    <td className="num">{s.slotNumber}</td>
                    <td className="ck-mono-id">{s.courseOfferingId.slice(0, 8)}</td>
                    <td className="num">{s.presentCount}</td>
                    <td className="num">{s.absentCount}</td>
                    <td className="num">{s.totalCount}</td>
                    <td className="num">
                      <span
                        className={
                          s.attendancePercent < 75
                            ? 'ck-badge ck-badge-yellow'
                            : 'ck-badge ck-badge-mint'
                        }
                      >
                        {s.attendancePercent.toFixed(1)}%
                      </span>
                    </td>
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
              onClick={() => void loadSessions({ reset: false, cursor: nextCursor })}
            >
              {loadingMore ? 'Loading next page…' : 'Load next 20 sessions'}
            </Button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
