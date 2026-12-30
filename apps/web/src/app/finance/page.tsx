'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { BulkInvoiceResultDto, FeeInvoiceDto } from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { FinanceLifecyclePanel } from '@/components/FinanceLifecyclePanel';
import {
  bulkGenerateInvoicesApi,
  fetchInvoices,
  verifyPaymentApi,
} from '@/lib/api';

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
  const [invoices, setInvoices] = useState<FeeInvoiceDto[]>([]);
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

  async function handleBulk(dryRun: boolean) {
    const amountPaise = rupeesStringToPaise(amountRupees);
    if (!amountPaise) {
      setError('Enter a valid positive amount in INR (up to 2 decimal places).');
      return;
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
            <div className="ck-label">Operations · Integer Paise Ledger</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Fees &amp; invoices
            </h1>
          </div>
          <span className="ck-meta">Showing {invoices.length} loaded invoice(s)</span>
        </div>

        <section className="ck-card ck-card-compact" style={{ marginBottom: 18 }}>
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
            <input
              type="text"
              className="ck-input"
              aria-label="Department filter"
              placeholder="Dept (optional, e.g. CSE)"
              value={departmentCode}
              onChange={(e) => setDepartmentCode(e.target.value)}
            />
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

        <div className="ck-filter-bar">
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
                <th>Action</th>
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
                      <td>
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
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center' }}>
            <Button
              variant="secondary"
              disabled={loadingMore}
              onClick={() => void loadInvoices({ reset: false, cursor: nextCursor })}
            >
              {loadingMore ? 'Loading next page…' : 'Load next 25 invoices'}
            </Button>
          </div>
        )}

        <FinanceLifecyclePanel />
      </div>
    </AppShell>
  );
}
