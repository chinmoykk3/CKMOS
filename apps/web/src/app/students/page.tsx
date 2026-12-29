'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { StudentSummaryDto } from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { fetchStudents } from '@/lib/api';

const DEPARTMENTS = ['', 'CSE', 'ECE', 'ME', 'MBA', 'BBA'];

export default function StudentsPage() {
  const [items, setItems] = useState<StudentSummaryDto[]>([]);
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (opts: { reset: boolean; cursor?: string | null }) => {
      if (opts.reset) {
        setLoading(true);
        setError(null);
      } else {
        setLoadingMore(true);
      }

      const res = await fetchStudents({
        search: search.trim() || undefined,
        department: department || undefined,
        cursor: opts.reset ? null : opts.cursor,
        limit: 25,
      });

      if (res.ok) {
        setItems((prev) => (opts.reset ? res.data.data : [...prev, ...res.data.data]));
        setNextCursor(res.data.pagination.nextCursor);
        setHasMore(res.data.pagination.hasMore);
        setError(null);
      } else {
        setError(res.error);
        if (opts.reset) setItems([]);
      }

      setLoading(false);
      setLoadingMore(false);
    },
    [search, department],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPage({ reset: true });
    }, 200);
    return () => clearTimeout(timer);
  }, [loadPage]);

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
          <div>
            <div className="ck-label">People · Cursor Paginated</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Student directory
            </h1>
          </div>
          <span className="ck-meta">Showing {items.length} loaded record(s)</span>
        </div>

        <div className="ck-filter-bar">
          <input
            type="search"
            className="ck-input"
            placeholder="Search name, email, or reg no…"
            aria-label="Search students"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ minWidth: 240 }}
          />
          <select
            className="ck-select"
            aria-label="Filter by department"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
          >
            {DEPARTMENTS.map((code) => (
              <option key={code || 'ALL'} value={code}>
                {code ? `Department: ${code}` : 'All departments'}
              </option>
            ))}
          </select>
          <Button variant="secondary" onClick={() => void loadPage({ reset: true })}>
            Refresh
          </Button>
        </div>

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void loadPage({ reset: true })}>
              Retry
            </Button>
          </div>
        )}

        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Reg ID</th>
                <th>Student</th>
                <th>Dept / Programme</th>
                <th className="num">Sem</th>
                <th className="num">Attendance</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={6}>
                      <div className="ck-skeleton" style={{ height: 20, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 28 }}>
                    {error
                      ? 'Start the API and PostgreSQL, then select Refresh.'
                      : 'No students matched this filter. Clear filters or import your first student batch.'}
                  </td>
                </tr>
              ) : (
                items.map((s) => {
                  const lowAttendance = s.attendancePercent !== null && s.attendancePercent < 75;
                  return (
                    <tr key={s.id}>
                      <td className="ck-mono-id">{s.registrationNumber}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{s.fullName}</div>
                        <div className="ck-meta" style={{ opacity: 0.72 }}>{s.email}</div>
                      </td>
                      <td>
                        <span className="ck-mono-id">{s.departmentCode}</span> · {s.programmeCode}
                      </td>
                      <td className="num">{s.semester}</td>
                      <td className="num">
                        {s.attendancePercent !== null ? (
                          <span className={lowAttendance ? 'ck-badge ck-badge-yellow' : 'ck-badge ck-badge-mint'}>
                            {s.attendancePercent.toFixed(1)}%
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <span className="ck-badge">{s.status}</span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {hasMore && !loading && (
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center' }}>
            <Button
              variant="secondary"
              disabled={loadingMore}
              onClick={() => void loadPage({ reset: false, cursor: nextCursor })}
            >
              {loadingMore ? 'Loading next page…' : 'Load next 25 students'}
            </Button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
