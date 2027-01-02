'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { formatMinorUnits } from '@ckmos/design-tokens';
import type { FeeInvoiceDto, StudentSummaryDto } from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import { StatCard } from '@/components/StatCard';
import { deleteStudentApi, fetchInvoices, fetchStudentById, updateStudentApi } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function StudentProfilePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { session } = useAuth();
  const { confirm, toast } = useFeedback();
  const isSuperAdmin = Boolean(
    session?.portal === 'admin' && session?.user.roles?.includes('SUPER_ADMIN'),
  );
  const studentId = typeof params?.id === 'string' ? params.id : '';

  const [student, setStudent] = useState<StudentSummaryDto | null>(null);
  const [invoices, setInvoices] = useState<FeeInvoiceDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [showEdit, setShowEdit] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editSemester, setEditSemester] = useState('1');
  const [editStatus, setEditStatus] = useState<'ACTIVE' | 'GRADUATED' | 'SUSPENDED' | 'ARCHIVED'>('ACTIVE');
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    if (!student || !isSuperAdmin) return;
    const confirmed = await confirm({
      eyebrow: 'Admin · Delete Student',
      title: `Delete ${student.fullName}?`,
      detail: `${student.registrationNumber} · ${student.departmentCode} · ${student.programmeCode}`,
      message: 'This will permanently remove the student record and revoke any active student ID card. Linked fee or academic records will safely block deletion.',
      confirmLabel: 'Delete student',
      cancelLabel: 'Keep student',
      tone: 'danger',
    });
    if (!confirmed) return;

    setDeleting(true);
    setError(null);
    const res = await deleteStudentApi(student.id);
    setDeleting(false);
    if (res.ok) {
      const revokedSuffix =
        res.data.revokedIdCards > 0
          ? ` Revoked ${res.data.revokedIdCards} active ID card(s).`
          : '';
      toast(
        `Deleted student "${res.data.fullName}" (${res.data.registrationNumber}).${revokedSuffix}`,
        'success',
        'Student deleted',
      );
      router.push('/students');
    } else {
      setError(res.error);
    }
  }

  useEffect(() => {
    if (!studentId) return;
    let active = true;
    setLoading(true);
    setError(null);

    void Promise.all([
      fetchStudentById(studentId),
      fetchInvoices({ studentId, limit: 50 }),
    ]).then(([studentRes, invRes]) => {
      if (!active) return;
      if (studentRes.ok) {
        setStudent(studentRes.data);
        setEditName(studentRes.data.fullName);
        setEditEmail(studentRes.data.email);
        setEditSemester(String(studentRes.data.semester));
        const st = studentRes.data.status;
        if (st === 'ACTIVE' || st === 'GRADUATED' || st === 'SUSPENDED' || st === 'ARCHIVED') {
          setEditStatus(st);
        }
      } else {
        setError(studentRes.error);
      }
      if (invRes.ok) {
        setInvoices(invRes.data.data);
      }
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [studentId]);

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!student || !isSuperAdmin) return;
    setSavingEdit(true);
    setError(null);
    const res = await updateStudentApi(student.id, {
      fullName: editName.trim(),
      email: editEmail.trim(),
      semester: Math.min(12, Math.max(1, Number(editSemester) || student.semester)),
      status: editStatus,
    });
    setSavingEdit(false);
    if (res.ok) {
      setStudent(res.data);
      setShowEdit(false);
      toast(
        `Updated ${res.data.fullName} (Sem ${res.data.semester} · ${res.data.status}).`,
        'success',
        'Student updated',
      );
    } else {
      setError(res.error);
    }
  }

  const totalBilledPaise = invoices.reduce(
    (sum, inv) => sum + BigInt(inv.amountPaise || '0'),
    0n,
  );
  const totalPaidPaise = invoices.reduce(
    (sum, inv) => sum + BigInt(inv.paidPaise || '0'),
    0n,
  );
  const totalBalancePaise = invoices.reduce(
    (sum, inv) => sum + BigInt(inv.balancePaise || '0'),
    0n,
  );
  const currency = invoices[0]?.currency ?? 'INR';
  const lowAttendance =
    student?.attendancePercent !== null &&
    student?.attendancePercent !== undefined &&
    student.attendancePercent < 75;

  return (
    <AppShell>
      <div className="ck-bento-wrap">
        <div className="ck-no-print" style={{ marginBottom: 16 }}>
          <Link href="/students" className="ck-meta" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>
            ← Back to student directory
          </Link>
        </div>

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="ck-bento">
            <div className="ck-skeleton col-12" style={{ height: 96 }} />
            <div className="ck-skeleton col-4" style={{ height: 150 }} />
            <div className="ck-skeleton col-4" style={{ height: 150 }} />
            <div className="ck-skeleton col-4" style={{ height: 150 }} />
          </div>
        ) : student ? (
          <>
            <div className="ck-hero-header">
              <div className="ck-hero-meta">
                <span className="ck-label">
                  Student Profile · {student.departmentCode} · {student.programmeCode}
                </span>
                <div className="ck-no-print" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span className="ck-badge">{student.status}</span>
                  <Button variant="secondary" onClick={() => window.print()}>
                    Print statement / PDF
                  </Button>
                  {isSuperAdmin && (
                    <>
                      <Button
                        variant="secondary"
                        onClick={() => setShowEdit((prev) => !prev)}
                      >
                        {showEdit ? 'Close editor' : 'Edit student'}
                      </Button>
                      <Button
                        variant="secondary"
                        disabled={deleting}
                        onClick={() => void handleDelete()}
                      >
                        {deleting ? 'Deleting…' : 'Delete student'}
                      </Button>
                    </>
                  )}
                </div>
              </div>
              <h1 className="ck-headline" style={{ margin: 0 }}>
                {student.fullName}
              </h1>
              <div className="ck-meta" style={{ opacity: 0.78 }}>
                {student.registrationNumber} · {student.email}
              </div>
            </div>

            {isSuperAdmin && showEdit && (
              <form
                onSubmit={(e) => void handleSaveEdit(e)}
                className="ck-card ck-card-compact"
                style={{ marginBottom: 20 }}
              >
                <div className="ck-label">Admin · Update Student Profile &amp; Status</div>
                <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
                  <input
                    type="text"
                    className="ck-input"
                    aria-label="Student full name"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                  />
                  <input
                    type="email"
                    className="ck-input"
                    aria-label="Student email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    required
                  />
                  <input
                    type="number"
                    className="ck-input ck-mono-id"
                    aria-label="Semester"
                    min={1}
                    max={12}
                    value={editSemester}
                    onChange={(e) => setEditSemester(e.target.value)}
                    style={{ width: 82 }}
                  />
                  <select
                    className="ck-select"
                    aria-label="Student status"
                    value={editStatus}
                    onChange={(e) =>
                      setEditStatus(
                        e.target.value as 'ACTIVE' | 'GRADUATED' | 'SUSPENDED' | 'ARCHIVED',
                      )
                    }
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="GRADUATED">GRADUATED</option>
                    <option value="SUSPENDED">SUSPENDED</option>
                    <option value="ARCHIVED">ARCHIVED</option>
                  </select>
                  <Button type="submit" variant="primary" disabled={savingEdit}>
                    {savingEdit ? 'Saving…' : 'Save changes'}
                  </Button>
                </div>
              </form>
            )}

            <div className="ck-bento" style={{ marginBottom: 24 }}>
              <StatCard
                className="col-4"
                variant={lowAttendance ? 'yellow' : 'mint'}
                label="Attendance"
                value={
                  student.attendancePercent !== null
                    ? `${student.attendancePercent.toFixed(1)}%`
                    : '—'
                }
                context={
                  lowAttendance
                    ? 'Below the 75% institution threshold.'
                    : 'On track with institution attendance policy.'
                }
              />

              <StatCard
                className="col-4"
                variant="dark"
                label="Fee Balance"
                value={formatMinorUnits(totalBalancePaise, currency)}
                context={`${invoices.length} invoice(s) on record · integer minor units`}
              />

              <StatCard
                className="col-4"
                variant="white"
                label="Semester"
                value={String(student.semester)}
                context={`${student.departmentName} (${student.programmeCode})`}
              />
            </div>

            <div
              className="ck-print-only"
              style={{
                borderTop: '1px solid #d4d1c7',
                borderBottom: '2px solid #171918',
                padding: '10px 0',
                marginBottom: 14,
              }}
            >
              <div className="ck-label">CKMOS University ERP · Official Fee Statement &amp; Receipt Summary</div>
              <div className="ck-meta" style={{ marginTop: 4 }}>
                Billed: {formatMinorUnits(totalBilledPaise, currency)} · Paid: {formatMinorUnits(totalPaidPaise, currency)} · Balance: {formatMinorUnits(totalBalancePaise, currency)} · Printed {new Date().toLocaleDateString()}
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
              <div className="ck-label">
                Fee Invoices &amp; Receipts
              </div>
              <span className="ck-meta">
                Paid: {formatMinorUnits(totalPaidPaise, currency)} / {formatMinorUnits(totalBilledPaise, currency)}
              </span>
            </div>
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Fee Head</th>
                    <th>Due Date</th>
                    <th className="num">Amount</th>
                    <th className="num">Paid</th>
                    <th className="num">Balance</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ padding: 24 }}>
                        No invoices have been issued to this student yet.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv) => (
                      <tr key={inv.id}>
                        <td className="ck-mono-id">{inv.invoiceNo}</td>
                        <td className="ck-mono-id">{inv.feeHeadCode}</td>
                        <td className="ck-mono-id">{inv.dueDate}</td>
                        <td className="num">{inv.displayAmount}</td>
                        <td className="num">{inv.displayPaid}</td>
                        <td className="num">{inv.displayBalance}</td>
                        <td>
                          <span
                            className={
                              inv.status === 'PAID'
                                ? 'ck-badge ck-badge-mint'
                                : inv.status === 'OVERDUE'
                                  ? 'ck-badge ck-badge-yellow'
                                  : 'ck-badge'
                            }
                          >
                            {inv.status}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div
              className="ck-print-only"
              style={{
                marginTop: 28,
                paddingTop: 12,
                borderTop: '1px solid #d4d1c7',
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.78rem',
              }}
            >
              <span>Computer-generated fee statement · Exact integer-paise ledger · CKMOS</span>
              <span>Accounts &amp; Finance Office</span>
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}
