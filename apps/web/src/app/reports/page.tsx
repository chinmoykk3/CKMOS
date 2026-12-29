'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useAuth } from '@/lib/auth';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1';

interface DeptReportRow {
  code: string;
  name: string;
  studentCount: number;
  avgAttendancePercent: number;
  belowThresholdCount: number;
  displayCollected: string;
  displayPending: string;
}

interface ReportSummaryResponse {
  currency: string;
  attendanceThresholdPct: number;
  generatedAt: string;
  departments: DeptReportRow[];
}

export default function ReportsPage() {
  const { session } = useAuth();
  const isAdmin = session?.portal === 'admin';

  const [summary, setSummary] = useState<ReportSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: HeadersInit = session?.token
        ? { Authorization: `Bearer ${session.token}` }
        : {};
      const res = await fetch(`${API_BASE}/reports/summary`, {
        cache: 'no-store',
        headers,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.message || `API returned HTTP ${res.status}.`);
      } else {
        setSummary((await res.json()) as ReportSummaryResponse);
      }
    } catch {
      setError('Could not reach CKMOS API to load department reports.');
    }
    setLoading(false);
  }, [session?.token]);

  useEffect(() => {
    if (session) {
      void loadSummary();
    }
  }, [session, loadSummary]);

  async function downloadCsv(path: string, filename: string) {
    setExporting(filename);
    setError(null);
    try {
      const headers: HeadersInit = session?.token
        ? { Authorization: `Bearer ${session.token}` }
        : {};
      const res = await fetch(`${API_BASE}${path}`, { headers });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.message || `Export failed (HTTP ${res.status}).`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError('Could not download CSV export.');
    } finally {
      setExporting(null);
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
            <div className="ck-label">Insights · Audited CSV Exports</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Department reports
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button
              variant="secondary"
              disabled={exporting !== null}
              onClick={() => void downloadCsv('/reports/attendance-shortage.csv', 'ckmos-attendance-shortage.csv')}
            >
              {exporting === 'ckmos-attendance-shortage.csv' ? 'Exporting…' : 'Export shortage CSV'}
            </Button>
            {isAdmin && (
              <Button
                variant="primary"
                disabled={exporting !== null}
                onClick={() => void downloadCsv('/reports/fee-overdue.csv', 'ckmos-fee-overdue.csv')}
              >
                {exporting === 'ckmos-fee-overdue.csv' ? 'Exporting…' : 'Export overdue fees CSV'}
              </Button>
            )}
            <Button variant="secondary" onClick={() => void loadSummary()}>
              Refresh
            </Button>
          </div>
        </div>

        <p className="ck-card-context" style={{ marginBottom: 16 }}>
          Every sensitive CSV export is authenticated, formula-injection sanitized, and logged to the append-only <span className="ck-mono-id">AuditEvent</span> trail (<span className="ck-mono-id">REPORT_EXPORTED</span>).
        </p>

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Dept</th>
                <th>Name</th>
                <th className="num">Students</th>
                <th className="num">Avg Attendance</th>
                <th className="num">Below {summary?.attendanceThresholdPct ?? 75}%</th>
                <th className="num">Collected</th>
                <th className="num">Pending</th>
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
              ) : !summary || summary.departments.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: 24 }}>
                    No department metrics found yet.
                  </td>
                </tr>
              ) : (
                summary.departments.map((d) => (
                  <tr key={d.code}>
                    <td className="ck-mono-id">{d.code}</td>
                    <td style={{ fontWeight: 600 }}>{d.name}</td>
                    <td className="num">{d.studentCount}</td>
                    <td className="num">
                      <span
                        className={
                          d.avgAttendancePercent < summary.attendanceThresholdPct
                            ? 'ck-badge ck-badge-yellow'
                            : 'ck-badge ck-badge-mint'
                        }
                      >
                        {d.avgAttendancePercent.toFixed(1)}%
                      </span>
                    </td>
                    <td className="num">{d.belowThresholdCount}</td>
                    <td className="num">{d.displayCollected}</td>
                    <td className="num">{d.displayPending}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {summary && (
          <p className="ck-meta" style={{ marginTop: 12, opacity: 0.72 }}>
            Refreshed: {summary.generatedAt.replace('T', ' ').slice(0, 19)} UTC · Currency: {summary.currency}
          </p>
        )}
      </div>
    </AppShell>
  );
}
