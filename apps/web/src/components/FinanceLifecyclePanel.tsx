'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { formatMinorUnits } from '@ckmos/design-tokens';
import { Button } from '@/components/Button';
import {
  approveRefundApi,
  createConcessionApi,
  createReconciliationApi,
  fetchConcessions,
  fetchReconciliations,
  fetchRefunds,
  requestRefundApi,
  type ConcessionRowView,
  type ReconciliationBatchView,
  type RefundRowView,
} from '@/lib/api';

type Tab = 'concessions' | 'refunds' | 'reconciliations';

function rupeesToPaise(input: string): string | null {
  const cleaned = input.trim().replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [rupees, frac = ''] = cleaned.split('.');
  const total = BigInt(rupees) * 100n + BigInt(frac.padEnd(2, '0'));
  return total >= 0n ? total.toString() : null;
}

export function FinanceLifecyclePanel() {
  const [tab, setTab] = useState<Tab>('concessions');
  const [concessions, setConcessions] = useState<ConcessionRowView[]>([]);
  const [refunds, setRefunds] = useState<RefundRowView[]>([]);
  const [batches, setBatches] = useState<ReconciliationBatchView[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [invoiceId, setInvoiceId] = useState('');
  const [amountRupees, setAmountRupees] = useState('1000');
  const [reason, setReason] = useState('');

  const [batchCode, setBatchCode] = useState('REC-2026-12');
  const [windowStart, setWindowStart] = useState('2026-12-01');
  const [windowEnd, setWindowEnd] = useState('2026-12-31');
  const [settledRupees, setSettledRupees] = useState('0');

  const loadAll = useCallback(async () => {
    setError(null);
    const [cRes, rRes, bRes] = await Promise.all([
      fetchConcessions(),
      fetchRefunds(),
      fetchReconciliations(),
    ]);
    if (cRes.ok) setConcessions(cRes.data);
    if (rRes.ok) setRefunds(rRes.data);
    if (bRes.ok) setBatches(bRes.data);
    if (!cRes.ok && !rRes.ok && !bRes.ok) {
      setError(cRes.error);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleConcession(e: React.FormEvent) {
    e.preventDefault();
    const paise = rupeesToPaise(amountRupees);
    if (!invoiceId.trim() || !paise || paise === '0' || !reason.trim()) {
      setError('Enter invoice ID, positive INR amount, and reason.');
      return;
    }
    setError(null);
    setNotice(null);
    const res = await createConcessionApi({
      invoiceId: invoiceId.trim(),
      amountPaise: paise,
      reason: reason.trim(),
    });
    if (res.ok) {
      setNotice('Concession applied and balanced double-entry ledger lines posted.');
      setReason('');
      await loadAll();
    } else {
      setError(res.error);
    }
  }

  async function handleRefundRequest(e: React.FormEvent) {
    e.preventDefault();
    const paise = rupeesToPaise(amountRupees);
    if (!invoiceId.trim() || !paise || paise === '0' || !reason.trim()) {
      setError('Enter invoice ID, positive INR amount, and reason.');
      return;
    }
    setError(null);
    setNotice(null);
    const res = await requestRefundApi({
      invoiceId: invoiceId.trim(),
      amountPaise: paise,
      reason: reason.trim(),
    });
    if (res.ok) {
      setNotice('Refund requested (PENDING_APPROVAL) and routed to Approvals Inbox.');
      setReason('');
      await loadAll();
    } else {
      setError(res.error);
    }
  }

  async function handleApproveRefund(id: string) {
    setError(null);
    setNotice(null);
    const res = await approveRefundApi(id);
    if (res.ok) {
      setNotice('Refund approved and balanced double-entry ledger lines posted.');
      await loadAll();
    } else {
      setError(res.error);
    }
  }

  async function handleReconcile(e: React.FormEvent) {
    e.preventDefault();
    const paise = rupeesToPaise(settledRupees);
    if (!batchCode.trim() || paise === null) {
      setError('Enter a batch code and valid settled INR total.');
      return;
    }
    setError(null);
    setNotice(null);
    const res = await createReconciliationApi({
      batchCode: batchCode.trim(),
      windowStart,
      windowEnd,
      settledPaise: paise,
    });
    if (res.ok) {
      setNotice(`Batch ${res.data.batchCode} recorded: ${res.data.status}.`);
      await loadAll();
    } else {
      setError(res.error);
    }
  }

  return (
    <section className="ck-card ck-card-compact" style={{ marginTop: 22, gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div className="ck-label">Append-Only Ledger Lifecycle</div>
          <h2 style={{ margin: '4px 0 0', fontSize: '1.2rem' }}>
            Concessions, refunds &amp; reconciliation
          </h2>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {(['concessions', 'refunds', 'reconciliations'] as Tab[]).map((t) => (
            <Button
              key={t}
              variant={tab === t ? 'primary' : 'secondary'}
              onClick={() => setTab(t)}
            >
              {t === 'concessions'
                ? `Concessions (${concessions.length})`
                : t === 'refunds'
                  ? `Refunds (${refunds.length})`
                  : `Reconciliation (${batches.length})`}
            </Button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="ck-notice" style={{ background: 'var(--mint)', marginBottom: 0 }} role="status">
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="ck-notice ck-notice-warn" style={{ marginBottom: 0 }} role="alert">
          <span>{error}</span>
        </div>
      )}

      {tab === 'concessions' && (
        <>
          <form onSubmit={handleConcession} className="ck-filter-bar" style={{ marginBottom: 0 }}>
            <input className="ck-input" placeholder="Invoice ID" value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
            <input className="ck-input" placeholder="Amount (INR)" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} style={{ width: 130 }} />
            <input className="ck-input" placeholder="Reason (e.g. Merit scholarship)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
            <Button type="submit" variant="primary">Apply concession</Button>
          </form>
          <div className="ck-table-wrap">
            <table className="ck-table">
              <thead>
                <tr>
                  <th>Invoice ID</th>
                  <th>Reason</th>
                  <th className="num">Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {concessions.length === 0 ? (
                  <tr><td colSpan={4} style={{ padding: 16 }}>No concessions recorded yet.</td></tr>
                ) : concessions.map((c) => (
                  <tr key={c.id}>
                    <td className="ck-mono-id">{c.invoiceId.slice(0, 12)}…</td>
                    <td>{c.reason}</td>
                    <td className="num">{formatMinorUnits(BigInt(c.amountPaise), c.currency)}</td>
                    <td><span className="ck-badge ck-badge-mint">{c.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'refunds' && (
        <>
          <form onSubmit={handleRefundRequest} className="ck-filter-bar" style={{ marginBottom: 0 }}>
            <input className="ck-input" placeholder="Invoice ID" value={invoiceId} onChange={(e) => setInvoiceId(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
            <input className="ck-input" placeholder="Amount (INR)" value={amountRupees} onChange={(e) => setAmountRupees(e.target.value)} style={{ width: 130 }} />
            <input className="ck-input" placeholder="Reason (e.g. Withdrawal)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
            <Button type="submit" variant="primary">Request refund</Button>
          </form>
          <div className="ck-table-wrap">
            <table className="ck-table">
              <thead>
                <tr>
                  <th>Invoice ID</th>
                  <th>Reason</th>
                  <th className="num">Amount</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {refunds.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding: 16 }}>No refund requests yet.</td></tr>
                ) : refunds.map((r) => (
                  <tr key={r.id}>
                    <td className="ck-mono-id">{r.invoiceId.slice(0, 12)}…</td>
                    <td>{r.reason}</td>
                    <td className="num">{formatMinorUnits(BigInt(r.amountPaise), r.currency)}</td>
                    <td>
                      <span className={r.status === 'APPROVED' ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>
                        {r.status}
                      </span>
                    </td>
                    <td className="num">
                      {r.status === 'PENDING_APPROVAL' && (
                        <Button variant="primary" onClick={() => void handleApproveRefund(r.id)}>
                          Approve
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'reconciliations' && (
        <>
          <form onSubmit={handleReconcile} className="ck-filter-bar" style={{ marginBottom: 0 }}>
            <input className="ck-input" placeholder="Batch code" value={batchCode} onChange={(e) => setBatchCode(e.target.value)} style={{ width: 140 }} />
            <input type="date" className="ck-input" value={windowStart} onChange={(e) => setWindowStart(e.target.value)} />
            <input type="date" className="ck-input" value={windowEnd} onChange={(e) => setWindowEnd(e.target.value)} />
            <input className="ck-input" placeholder="Bank settled (INR)" value={settledRupees} onChange={(e) => setSettledRupees(e.target.value)} style={{ width: 160 }} />
            <Button type="submit" variant="primary">Run reconciliation</Button>
          </form>
          <div className="ck-table-wrap">
            <table className="ck-table">
              <thead>
                <tr>
                  <th>Batch</th>
                  <th>Window</th>
                  <th className="num">Expected</th>
                  <th className="num">Settled</th>
                  <th className="num">Variance</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {batches.length === 0 ? (
                  <tr><td colSpan={6} style={{ padding: 16 }}>No reconciliation batches recorded yet.</td></tr>
                ) : batches.map((b) => (
                  <tr key={b.id}>
                    <td className="ck-mono-id">{b.batchCode}</td>
                    <td className="ck-mono-id">{String(b.windowStart).slice(0, 10)} → {String(b.windowEnd).slice(0, 10)}</td>
                    <td className="num">{formatMinorUnits(BigInt(b.expectedPaise), b.currency)}</td>
                    <td className="num">{formatMinorUnits(BigInt(b.settledPaise), b.currency)}</td>
                    <td className="num">{formatMinorUnits(BigInt(b.variancePaise), b.currency)}</td>
                    <td>
                      <span className={b.status === 'BALANCED' ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>
                        {b.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
