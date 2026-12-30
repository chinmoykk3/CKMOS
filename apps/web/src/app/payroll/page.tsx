'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  fetchPayrollRuns,
  fetchPayrollSlips,
  postHrJson,
  type PayrollRunView,
  type PayrollSlipView,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function PayrollPage() {
  const { session } = useAuth();
  const isAdmin = session?.portal === 'admin';

  const [runs, setRuns] = useState<PayrollRunView[]>([]);
  const [slips, setSlips] = useState<PayrollSlipView[]>([]);
  const [periodMonth, setPeriodMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [rRes, sRes] = await Promise.all([
      isAdmin ? fetchPayrollRuns() : Promise.resolve({ ok: true as const, data: [] as PayrollRunView[] }),
      fetchPayrollSlips(),
    ]);
    if (rRes.ok) setRuns(rRes.data);
    if (sRes.ok) setSlips(sRes.data);
    else setError(sRes.error);
    setLoading(false);
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleGenerateRun(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postHrJson('runs', { periodMonth });
    setSaving(false);
    if (res.ok) {
      setNotice(`Generated DRAFT payroll for ${res.data.periodMonth} (${res.data.staffCount} staff · ${res.data.displayTotalNet}).`);
      await load();
    } else setError(res.error);
  }

  async function handleApproveRun(id: string) {
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postHrJson(`runs/${encodeURIComponent(id)}/approve`, {});
    setSaving(false);
    if (res.ok) {
      setNotice(`Approved payroll run for ${res.data.periodMonth}.`);
      await load();
    } else setError(res.error);
  }

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div style={{ marginBottom: 14 }}>
          <div className="ck-label">
            HR &amp; Payroll · {isAdmin ? 'Institution Payroll Console' : 'My Payslips'}
          </div>
          <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
            HR &amp; Payroll
          </h1>
        </div>

        {notice && <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status"><span>{notice}</span></div>}
        {error && <div className="ck-notice ck-notice-warn" role="alert"><span>{error}</span></div>}

        {isAdmin && (
          <div style={{ display: 'grid', gap: 16, marginBottom: 16 }}>
            <section className="ck-card ck-card-compact">
              <div className="ck-label">Generate Monthly Payroll Run</div>
              <form onSubmit={(e) => void handleGenerateRun(e)} style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="month"
                  className="ck-input ck-mono-id"
                  value={periodMonth}
                  onChange={(e) => setPeriodMonth(e.target.value)}
                  required
                />
                <Button variant="primary" type="submit" disabled={saving}>
                  {saving ? 'Generating…' : 'Generate draft run'}
                </Button>
                <span className="ck-meta" style={{ opacity: 0.72 }}>
                  Integer-paise INR calculation (+20% allowances, −12% deductions baseline).
                </span>
              </form>
            </section>

            <section className="ck-card ck-card-compact">
              <div className="ck-label">Payroll Runs ({runs.length})</div>
              {loading ? (
                <div className="ck-skeleton" style={{ height: 100, width: '100%' }} />
              ) : runs.length === 0 ? (
                <p className="ck-card-context" style={{ margin: 0 }}>No payroll runs generated yet.</p>
              ) : (
                <div className="ck-table-wrap">
                  <table className="ck-table">
                    <thead><tr><th>Period</th><th>Staff</th><th>Total Net</th><th>Status</th><th>Action</th></tr></thead>
                    <tbody>
                      {runs.map((r) => (
                        <tr key={r.id}>
                          <td className="ck-mono-id" style={{ fontWeight: 700 }}>{r.periodMonth}</td>
                          <td className="ck-mono-id">{r.staffCount}</td>
                          <td className="ck-mono-id">{r.displayTotalNet}</td>
                          <td><span className={r.status === 'APPROVED' ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>{r.status}</span></td>
                          <td>
                            {r.status === 'DRAFT' ? (
                              <Button variant="primary" disabled={saving} onClick={() => void handleApproveRun(r.id)}>
                                Approve run
                              </Button>
                            ) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )}

        <section className="ck-card ck-card-compact">
          <div className="ck-label">{isAdmin ? 'All Payslips' : 'My Payslips'} ({slips.length})</div>
          {loading ? (
            <div className="ck-skeleton" style={{ height: 120, width: '100%' }} />
          ) : slips.length === 0 ? (
            <p className="ck-card-context" style={{ margin: 0 }}>No payslips issued yet.</p>
          ) : (
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Employee</th>
                    <th>Basic</th>
                    <th>Allowances</th>
                    <th>Deductions</th>
                    <th>Net Pay</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {slips.map((s) => (
                    <tr key={s.id}>
                      <td className="ck-mono-id">{s.periodMonth}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{s.employeeName}</div>
                        <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                          {s.employeeCode} · {s.designation}
                        </div>
                      </td>
                      <td className="ck-mono-id">{s.displayBasic}</td>
                      <td className="ck-mono-id">{s.displayAllowances}</td>
                      <td className="ck-mono-id">{s.displayDeductions}</td>
                      <td className="ck-mono-id" style={{ fontWeight: 700 }}>{s.displayNet}</td>
                      <td><span className={s.status === 'APPROVED' ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>{s.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
