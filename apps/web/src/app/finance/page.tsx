'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatMinorUnits } from '@ckmos/design-tokens';
import type { BulkInvoiceResultDto, DepartmentDto, FeeInvoiceDto } from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import { FinanceLifecyclePanel } from '@/components/FinanceLifecyclePanel';
import {
  bulkGenerateInvoicesApi,
  fetchDepartments,
  fetchInvoices,
  verifyPaymentApi,
} from '@/lib/api';

function csvCell(value: string): string {
  const safe = value.replace(/"/g, '""');
  return `"${safe}"`;
}

const STATUS_FILTERS = ['', 'ISSUED', 'PARTIAL', 'PAID', 'OVERDUE'];

/**
 * Converts a user-entered rupee string (e.g., "45000" or "45000.50") to integer paise string
 * without floating-point arithmetic.
 */
function rupeesStringToPaise(input: string): string | null {
  const cleaned = input.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [rupees, frac = ''] = cleaned.split('.');
  const paise = frac.padEnd(2, '0');
  const total = BigInt(rupees) * 100n + BigInt(paise);
  return total > 0n ? total.toString() : null;
}

export default function FinancePage() {
  const { confirm, toast } = useFeedback();
  const [invoices, setInvoices] = useState<FeeInvoiceDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Bulk generate panel state
  const [feeHeadCode, setFeeHeadCode] = useState('TUITION');
  const [amountRupees, setAmountRupees] = useState('45000');
  const [dueDate, setDueDate] = useState('2026-12-31');
  const [departmentCode, setDepartmentCode] = useState('');
  const [preview, setPreview] = useState<BulkInvoiceResultDto | null>(null);
  const [submittingBulk, setSubmittingBulk] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const loadInvoices = useCallback(
    async (opts: { reset: boolean; cursor?: string | null }) => {
      if (opts.reset) {
        setLoading(true);
        setError(null);
      } else {
        setLoadingMore(true);
      }

      const res = await fetchInvoices({
        status: statusFilter || undefined,
        cursor: opts.reset ? null : opts.cursor,
        limit: 25,
      });

      if (res.ok) {
        setInvoices((prev) => (opts.reset ? res.data.data : [...prev, ...res.data.data]));
        setNextCursor(res.data.pagination.nextCursor);
        setHasMore(res.data.pagination.hasMore);
        setError(null);
      } else {
        setError(res.error);
        if (opts.reset) setInvoices([]);
      }

      setLoading(false);
      setLoadingMore(false);
    },
    [statusFilter],
  );

  useEffect(() => {
    void loadInvoices({ reset: true });
  }, [loadInvoices]);

  useEffect(() => {
    void fetchDepartments().then((res) => {
      if (res.ok) setDepartments(res.data);
    });
  }, []);

  async function handleBulk(dryRun: boolean) {
    const amountPaise = rupeesStringToPaise(amountRupees);
    if (!amountPaise) {
      setError('Enter a valid positive amount in INR (up to 2 decimal places).');
      return;
    }
    if (!dryRun && preview) {
      const confirmed = await confirm({
        eyebrow: 'Finance · Issue Batch Invoices',
        title: `Issue ${preview.matchedStudents} invoice(s)?`,
        detail: `${feeHeadCode.trim().toUpperCase()} · ${preview.displayTotalAmount}${departmentCode ? ` · Dept ${departmentCode}` : ' · All departments'}`,
        message: 'Invoices will be committed to the append-only fee ledger using integer minor units (paise).',
        confirmLabel: `Issue ${preview.matchedStudents} invoice(s)`,
        cancelLabel: 'Back to preview',
      });
      if (!confirmed) return;
    }
    setSubmittingBulk(true);
    setFeedback(null);
    setError(null);

    const res = await bulkGenerateInvoicesApi({
      feeHeadCode: feeHeadCode.trim().toUpperCase(),
      amountPaise,
      dueDate,
      departmentCode: departmentCode.trim().toUpperCase() || undefined,
      dryRun,
    });

    if (res.ok) {
      setPreview(res.data);
      if (!dryRun) {
        setFeedback(
          `Issued ${res.data.createdCount} invoice(s) totaling ${res.data.displayTotalAmount}.`,
        );
        await loadInvoices({ reset: true });
      }
    } else {
      setError(res.error);
    }
    setSubmittingBulk(false);
  }

  async function handleQuickVerify(inv: FeeInvoiceDto) {
    const confirmed = await confirm({
      eyebrow: 'Finance · Record Settlement',
      title: `Mark ${inv.invoiceNo} as paid?`,
      detail: `${inv.studentName} (${inv.registrationNumber}) · ${inv.displayBalance}`,
      message: 'This posts an idempotent payment settlement to the immutable fee ledger and updates the invoice balance.',
      confirmLabel: 'Verify paid',
      cancelLabel: 'Cancel',
    });
    if (!confirmed) return;

    setVerifyingId(inv.id);
    setError(null);
    setFeedback(null);
    const ref = `PAY-${inv.invoiceNo}`;
    const res = await verifyPaymentApi({
      invoiceId: inv.id,
      amountPaise: inv.balancePaise,
      referenceNo: ref,
      providerRef: `manual_${Date.now()}`,
      idempotencyKey: `idem_${inv.id}_${inv.balancePaise}`,
    });

    if (res.ok) {
      setFeedback(
        res.data.duplicateReplay
          ? `Idempotent replay ignored: ${inv.invoiceNo} already settled.`
          : `Verified ${res.data.displayApplied} for ${inv.invoiceNo} (${res.data.invoiceStatus}).`,
      );
      await loadInvoices({ reset: true });
    } else {
      setError(res.error);
    }
    setVerifyingId(null);
  }

  function handleExportCsv() {
    if (invoices.length === 0) return;
    const header = [
      'Invoice No',
      'Reg ID',
      'Student',
      'Fee Head',
      'Due Date',
      'Amount (Paise)',
      'Amount',
      'Balance (Paise)',
      'Balance',
      'Status',
    ].join(',');
    const rows = invoices.map((inv) =>
      [
        inv.invoiceNo,
        inv.registrationNumber,
        inv.studentName,
        inv.feeHeadCode,
        inv.dueDate,
        inv.amountPaise,
        inv.displayAmount,
        inv.balancePaise,
        inv.displayBalance,
        inv.status,
      ]
        .map(csvCell)
        .join(','),
    );
    const csv = `\uFEFF${header}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ckmos-invoices-${statusFilter || 'all'}.csv`.toLowerCase();
    link.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${invoices.length} invoice(s) to CSV.`, 'success', 'CSV exported');
  }

  const currency = invoices[0]?.currency ?? 'INR';
  const loadedBilledPaise = invoices.reduce((sum, inv) => sum + BigInt(inv.amountPaise || '0'), 0n);
  const loadedBalancePaise = invoices.reduce((sum, inv) => sum + BigInt(inv.balancePaise || '0'), 0n);
  const openCount = invoices.filter(
    (inv) => BigInt(inv.balancePaise || '0') > 0n && inv.status !== 'CANCELLED',
  ).length;

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div
          className="ck-print-only"
          style={{
            borderBottom: '2px solid #171918',
            paddingBottom: 10,
            marginBottom: 14,
          }}
        >
          <div className="ck-label">CKMOS University ERP · Fee Ledger Snapshot</div>
          <div className="ck-meta" style={{ marginTop: 4 }}>
            Filter: {statusFilter || 'ALL'} · Billed: {formatMinorUnits(loadedBilledPaise, currency)} · Outstanding: {formatMinorUnits(loadedBalancePaise, currency)} · Printed {new Date().toLocaleDateString()}
          </div>
        </div>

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
            <div className="ck-label">Operations · Integer Paise Ledger</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Fees &amp; invoices
            </h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="ck-badge">Billed: {formatMinorUnits(loadedBilledPaise, currency)}</span>
            <span className={loadedBalancePaise > 0n ? 'ck-badge ck-badge-yellow' : 'ck-badge ck-badge-mint'}>
              Outstanding: {formatMinorUnits(loadedBalancePaise, currency)}
            </span>
            <span className="ck-meta">{openCount} open / {invoices.length} loaded</span>
          </div>
        </div>

        <section className="ck-card ck-card-compact ck-no-print" style={{ marginBottom: 18 }}>
          <div className="ck-label">Bulk Invoice Generator (Dry-Run First)</div>
          <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
            <input
              type="text"
              className="ck-input"
              aria-label="Fee head code"
              placeholder="Fee head (e.g. TUITION)"
              value={feeHeadCode}
              onChange={(e) => setFeeHeadCode(e.target.value)}
            />
            <input
              type="text"
              className="ck-input"
              aria-label="Amount in INR"
              placeholder="Amount in ₹"
              value={amountRupees}
              onChange={(e) => setAmountRupees(e.target.value)}
            />
            <input
              type="date"
              className="ck-input"
              aria-label="Due date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
            {departments.length > 0 ? (
              <select
                className="ck-select"
                aria-label="Department filter"
                value={departmentCode}
                onChange={(e) => setDepartmentCode(e.target.value)}
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.code}>
                    Dept: {d.code}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                className="ck-input"
                aria-label="Department filter"
                placeholder="Dept (optional)"
                value={departmentCode}
                onChange={(e) => setDepartmentCode(e.target.value)}
              />
            )}
            <Button
              variant="secondary"
              disabled={submittingBulk}
              onClick={() => void handleBulk(true)}
            >
              Preview dry run
            </Button>
            {preview && preview.dryRun && preview.matchedStudents > 0 && (
              <Button
                variant="primary"
                disabled={submittingBulk}
                onClick={() => void handleBulk(false)}
              >
                Issue {preview.matchedStudents} invoice(s)
              </Button>
            )}
          </div>

          {preview && (
            <p className="ck-meta" style={{ margin: 0 }}>
              {preview.dryRun ? 'Dry run:' : 'Completed:'}{' '}
              {preview.matchedStudents} matching student(s) · total{' '}
              <strong>{preview.displayTotalAmount}</strong>
            </p>
          )}
        </section>

        {feedback && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void loadInvoices({ reset: true })}>
              Retry
            </Button>
          </div>
        )}

        <div className="ck-filter-bar ck-no-print">
          <select
            className="ck-select"
            aria-label="Filter by invoice status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            {STATUS_FILTERS.map((st) => (
              <option key={st || 'ALL'} value={st}>
                {st ? `Status: ${st}` : 'All statuses'}
              </option>
            ))}
          </select>
          <Button
            variant="secondary"
            disabled={invoices.length === 0}
            onClick={handleExportCsv}
          >
            Export CSV
          </Button>
          <Button
            variant="secondary"
            disabled={invoices.length === 0}
            onClick={() => window.print()}
          >
            Print ledger / PDF
          </Button>
          <Button variant="secondary" onClick={() => void loadInvoices({ reset: true })}>
            Refresh
          </Button>
        </div>

        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Invoice</th>
                <th>Student</th>
                <th>Head</th>
                <th>Due</th>
                <th className="num">Amount</th>
                <th className="num">Balance</th>
                <th>Status</th>
                <th className="ck-no-print">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={8}>
                      <div className="ck-skeleton" style={{ height: 20, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: 28 }}>
                    {error
                      ? 'Start PostgreSQL and the API, then select Refresh.'
                      : 'No invoices found. Run a dry-run above to issue semester invoices.'}
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const badgeClass =
                    inv.status === 'PAID'
                      ? 'ck-badge ck-badge-mint'
                      : inv.status === 'OVERDUE'
                        ? 'ck-badge ck-badge-yellow'
                        : 'ck-badge';
                  const isOpen = BigInt(inv.balancePaise) > 0n && inv.status !== 'CANCELLED';
                  return (
                    <tr key={inv.id}>
                      <td className="ck-mono-id">{inv.invoiceNo}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{inv.studentName}</div>
                        <div className="ck-meta" style={{ opacity: 0.72 }}>
                          {inv.registrationNumber}
                        </div>
                      </td>
                      <td className="ck-mono-id">{inv.feeHeadCode}</td>
                      <td className="ck-mono-id">{inv.dueDate}</td>
                      <td className="num">{inv.displayAmount}</td>
                      <td className="num">{inv.displayBalance}</td>
                      <td>
                        <span className={badgeClass}>{inv.status}</span>
                      </td>
                      <td className="ck-no-print">
                        {isOpen ? (
                          <Button
                            variant="secondary"
                            disabled={verifyingId === inv.id}
                            onClick={() => void handleQuickVerify(inv)}
                          >
                            {verifyingId === inv.id ? 'Verifying…' : 'Verify paid'}
                          </Button>
                        ) : (
                          <span className="ck-meta">Settled</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {hasMore && !loading && (
          <div className="ck-no-print" style={{ marginTop: 16, display: 'flex', justifyContent: 'center' }}>
            <Button
              variant="secondary"
              disabled={loadingMore}
              onClick={() => void loadInvoices({ reset: false, cursor: nextCursor })}
            >
              {loadingMore ? 'Loading next page…' : 'Load next 25 invoices'}
            </Button>
          </div>
        )}

        <div className="ck-no-print">
          <FinanceLifecyclePanel />
        </div>
      </div>
    </AppShell>
  );
}
