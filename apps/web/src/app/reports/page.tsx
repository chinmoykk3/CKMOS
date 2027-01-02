'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import { StatCard } from '@/components/StatCard';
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

interface DeptBarRow {
  code: string;
  name: string;
  studentCount: number;
  avgAttendancePercent: number;
  belowThresholdCount: number;
  collectionPercent: number | null;
}

interface GradeBucket {
  grade: string;
  count: number;
  percent: number;
}

interface ShortageRow {
  id: string;
  registrationNumber: string;
  fullName: string;
  departmentCode: string;
  programmeCode: string;
  semester: number;
  attendancePercent: number;
}

interface DefaulterRow {
  studentId: string;
  registrationNumber: string;
  fullName: string;
  departmentCode: string;
  invoiceCount: number;
  pendingPaise: string;
  displayPending: string;
}

interface AnalyticsResponse {
  currency: string;
  attendanceThresholdPct: number;
  canSeeFinance: boolean;
  generatedAt: string;
  totals: {
    activeStudents: number;
    shortageCount: number;
    avgAttendancePct: number;
    collectionPercent: number | null;
    displayCollected: string;
    displayPending: string;
    overdueInvoiceCount: number;
    marksAnalyzed: number;
  };
  departmentBars: DeptBarRow[];
  gradeDistribution: GradeBucket[];
  shortageWatchlist: ShortageRow[];
  feeDefaulters: DefaulterRow[];
}

export default function ReportsPage() {
  const { session } = useAuth();
  const { toast } = useFeedback();
  const isAdmin = session?.portal === 'admin';

  const [summary, setSummary] = useState<ReportSummaryResponse | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: HeadersInit = session?.token
        ? { Authorization: `Bearer ${session.token}` }
        : {};
      const [sumRes, anaRes] = await Promise.all([
        fetch(`${API_BASE}/reports/summary`, { cache: 'no-store', headers }),
        fetch(`${API_BASE}/reports/analytics`, { cache: 'no-store', headers }),
      ]);
      if (!sumRes.ok) {
        const body = await sumRes.json().catch(() => null);
        setError(body?.message || `API returned HTTP ${sumRes.status}.`);
      } else {
        setSummary((await sumRes.json()) as ReportSummaryResponse);
      }
      if (anaRes.ok) {
        setAnalytics((await anaRes.json()) as AnalyticsResponse);
      }
    } catch {
      setError('Could not reach CKMOS API to load department reports.');
    }
    setLoading(false);
  }, [session?.token]);

  useEffect(() => {
    if (session) {
      void loadAll();
    }
  }, [session, loadAll]);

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
      toast(`Downloaded ${filename} (logged to Audit Log).`, 'success', 'Report exported');
    } catch {
      setError('Could not download CSV export.');
    } finally {
      setExporting(null);
    }
  }

  const threshold = analytics?.attendanceThresholdPct ?? summary?.attendanceThresholdPct ?? 75;
  const maxGradeCount = Math.max(1, ...(analytics?.gradeDistribution.map((g) => g.count) ?? [1]));

  return (
    <AppShell>
      <div className="ck-bento-wrap">
        {/* Print-only report header */}
        <div className="ck-print-only" style={{ marginBottom: 18, borderBottom: '2px solid #171918', paddingBottom: 10 }}>
          <div className="ck-label">CKMOS University ERP · Analytics &amp; Insights Report</div>
          <h1 style={{ margin: '4px 0 0', fontSize: '1.5rem' }}>
            Department Attendance, Grades &amp; Fee Summary
          </h1>
          <div className="ck-meta">
            Printed {new Date().toLocaleDateString()} · Threshold: {threshold}%
          </div>
        </div>

        <div
          className="ck-no-print"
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
            <div className="ck-label">Insights · Live Analytics &amp; Audited CSV Exports</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Reports &amp; analytics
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
                variant="secondary"
                disabled={exporting !== null}
                onClick={() => void downloadCsv('/reports/fee-overdue.csv', 'ckmos-fee-overdue.csv')}
              >
                {exporting === 'ckmos-fee-overdue.csv' ? 'Exporting…' : 'Export overdue fees CSV'}
              </Button>
            )}
            <Button variant="primary" onClick={() => window.print()}>
              Print / Save PDF
            </Button>
            <Button variant="secondary" onClick={() => void loadAll()}>
              Refresh
            </Button>
          </div>
        </div>

        <p className="ck-card-context ck-no-print" style={{ marginBottom: 16 }}>
          Every sensitive CSV export is authenticated, formula-injection sanitized, and logged to the append-only <span className="ck-mono-id">AuditEvent</span> trail (<span className="ck-mono-id">REPORT_EXPORTED</span>).
        </p>

        {error && (
          <div className="ck-notice ck-notice-warn ck-no-print" role="alert">
            <span>{error}</span>
          </div>
        )}

        {/* KPI Bento Strip */}
        <div className="ck-bento" style={{ marginBottom: 20 }}>
          <StatCard
            className="col-3"
            variant="dark"
            label="Active Students"
            value={loading ? '—' : String(analytics?.totals.activeStudents ?? 0)}
            context={`Avg attendance ${analytics?.totals.avgAttendancePct.toFixed(1) ?? '0.0'}%`}
          />
          <StatCard
            className="col-3"
            variant={(analytics?.totals.shortageCount ?? 0) > 0 ? 'yellow' : 'mint'}
            label={`Below ${threshold}%`}
            value={loading ? '—' : String(analytics?.totals.shortageCount ?? 0)}
            context="Students flagged for attendance shortage."
          />
          <StatCard
            className="col-3"
            variant="mint"
            label={analytics?.canSeeFinance ? 'Pending Fees' : 'Marks Analyzed'}
            value={
              loading
                ? '—'
                : analytics?.canSeeFinance
                  ? analytics.totals.displayPending
                  : String(analytics?.totals.marksAnalyzed ?? 0)
            }
            context={
              analytics?.canSeeFinance
                ? `Collected ${analytics.totals.displayCollected} (${analytics.totals.collectionPercent ?? 0}%)`
                : 'Scoped to your department exam entries.'
            }
          />
          <StatCard
            className="col-3"
            variant="white"
            label={analytics?.canSeeFinance ? 'Overdue Invoices' : 'Departments'}
            value={
              loading
                ? '—'
                : analytics?.canSeeFinance
                  ? String(analytics.totals.overdueInvoiceCount)
                  : String(analytics?.departmentBars.length ?? 0)
            }
            context={
              analytics?.canSeeFinance
                ? 'Exact integer-paise BigInt balances.'
                : 'Active departments in your scope.'
            }
          />
        </div>

        {/* Visual Bar Charts: Department Health + Grade Distribution */}
        <div className="ck-bento" style={{ marginBottom: 20 }}>
          <section className="ck-card ck-card-compact col-7" style={{ gap: 14 }}>
            <div className="ck-label">Department Attendance vs Fee Collection</div>
            {loading ? (
              <div className="ck-skeleton" style={{ height: 140, width: '100%' }} />
            ) : !analytics || analytics.departmentBars.length === 0 ? (
              <p className="ck-card-context" style={{ margin: 0 }}>No department data available yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {analytics.departmentBars.map((d) => {
                  const attOk = d.avgAttendancePercent >= threshold;
                  return (
                    <div key={d.code} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <span style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                          <span className="ck-mono-id">{d.code}</span> · {d.studentCount} students
                        </span>
                        <span className="ck-meta" style={{ fontSize: '0.74rem' }}>
                          Att {d.avgAttendancePercent.toFixed(1)}%
                          {d.collectionPercent !== null ? ` · Fees ${d.collectionPercent.toFixed(1)}%` : ''}
                        </span>
                      </div>
                      <div style={{ height: 10, borderRadius: 999, background: 'var(--grey)', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${Math.min(100, Math.max(2, d.avgAttendancePercent))}%`,
                            height: '100%',
                            background: attOk ? 'var(--green)' : 'var(--amber)',
                          }}
                        />
                      </div>
                      {d.collectionPercent !== null && (
                        <div style={{ height: 7, borderRadius: 999, background: 'var(--ivory)', border: '1px solid var(--grey)', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${Math.min(100, Math.max(d.collectionPercent > 0 ? 2 : 0, d.collectionPercent))}%`,
                              height: '100%',
                              background: 'var(--ink)',
                            }}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
                <div className="ck-meta" style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                  Top bar: Avg Attendance (green ≥ {threshold}%, amber &lt; {threshold}%)
                  {analytics.canSeeFinance ? ' · Bottom bar: Fee Collection %' : ''}
                </div>
              </div>
            )}
          </section>

          <section className="ck-card ck-card-compact col-5" style={{ gap: 14 }}>
            <div className="ck-label">
              Grade Distribution ({analytics?.totals.marksAnalyzed ?? 0} entries)
            </div>
            {loading ? (
              <div className="ck-skeleton" style={{ height: 140, width: '100%' }} />
            ) : !analytics || analytics.gradeDistribution.length === 0 ? (
              <p className="ck-card-context" style={{ margin: 0 }}>
                No exam marks entered yet. Grades will appear here automatically.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                {analytics.gradeDistribution.map((g) => {
                  const pctWidth = Math.max(4, Math.round((g.count / maxGradeCount) * 100));
                  const barColor =
                    g.grade === 'F'
                      ? 'var(--amber)'
                      : g.grade === 'O' || g.grade === 'A+' || g.grade === 'A'
                        ? 'var(--green)'
                        : 'var(--ink)';
                  return (
                    <div key={g.grade} style={{ display: 'grid', gridTemplateColumns: '44px 1fr 78px', alignItems: 'center', gap: 8 }}>
                      <span className="ck-mono-id" style={{ fontWeight: 700 }}>{g.grade}</span>
                      <div style={{ height: 12, borderRadius: 999, background: 'var(--grey)', overflow: 'hidden' }}>
                        <div style={{ width: `${pctWidth}%`, height: '100%', background: barColor }} />
                      </div>
                      <span className="ck-meta" style={{ textAlign: 'right', fontSize: '0.74rem' }}>
                        {g.count} ({g.percent}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Summary Table */}
        <div className="ck-label" style={{ marginBottom: 8 }}>Department Breakdown</div>
        <div className="ck-table-wrap" style={{ marginBottom: 22 }}>
          <table className="ck-table">
            <thead>
              <tr>
                <th>Dept</th>
                <th>Name</th>
                <th className="num">Students</th>
                <th className="num">Avg Attendance</th>
                <th className="num">Below {threshold}%</th>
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
                          d.avgAttendancePercent < threshold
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

        {/* Actionable Watchlists */}
        <div className="ck-bento" style={{ marginBottom: 16 }}>
          <section className={`ck-card ck-card-compact ${analytics?.canSeeFinance ? 'col-6' : 'col-12'}`} style={{ gap: 10 }}>
            <div className="ck-label">
              Attendance Shortage Watchlist (&lt; {threshold}%)
            </div>
            {!analytics || analytics.shortageWatchlist.length === 0 ? (
              <p className="ck-card-context" style={{ margin: 0 }}>
                All active students are currently above the {threshold}% attendance threshold.
              </p>
            ) : (
              <div className="ck-table-wrap">
                <table className="ck-table">
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Dept</th>
                      <th className="num">Att %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.shortageWatchlist.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <Link href={`/students/${s.id}`} style={{ fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 }}>
                            {s.fullName}
                          </Link>
                          <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                            {s.registrationNumber} · Sem {s.semester}
                          </div>
                        </td>
                        <td className="ck-mono-id">{s.departmentCode}</td>
                        <td className="num">
                          <span className="ck-badge ck-badge-yellow">
                            {s.attendancePercent.toFixed(1)}%
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {analytics?.canSeeFinance && (
            <section className="ck-card ck-card-compact col-6" style={{ gap: 10 }}>
              <div className="ck-label">Top Pending Fee Balances (BigInt INR)</div>
              {analytics.feeDefaulters.length === 0 ? (
                <p className="ck-card-context" style={{ margin: 0 }}>
                  Zero pending fee balances on record.
                </p>
              ) : (
                <div className="ck-table-wrap">
                  <table className="ck-table">
                    <thead>
                      <tr>
                        <th>Student</th>
                        <th className="num">Invoices</th>
                        <th className="num">Pending</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.feeDefaulters.map((f) => (
                        <tr key={f.studentId}>
                          <td>
                            <Link href={`/students/${f.studentId}`} style={{ fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 }}>
                              {f.fullName}
                            </Link>
                            <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                              {f.registrationNumber} · {f.departmentCode}
                            </div>
                          </td>
                          <td className="num ck-mono-id">{f.invoiceCount}</td>
                          <td className="num ck-mono-id" style={{ fontWeight: 700 }}>{f.displayPending}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}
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
