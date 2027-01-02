'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { formatMinorUnits } from '@ckmos/design-tokens';
import type {
  FeeInvoiceDto,
  NotificationDto,
  StudentSummaryDto,
  TimetableSlotDto,
} from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { StatCard } from '@/components/StatCard';
import {
  fetchInvoices,
  fetchNotifications,
  fetchStudentById,
  fetchStudentResults,
  fetchStudents,
  fetchTimetable,
  type PublishedStudentResultView,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

const DAY_LABELS: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

export default function StudentPortalPage() {
  const { session, hydrated } = useAuth();
  const [students, setStudents] = useState<StudentSummaryDto[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [invoices, setInvoices] = useState<FeeInvoiceDto[]>([]);
  const [results, setResults] = useState<PublishedStudentResultView[]>([]);
  const [timetable, setTimetable] = useState<TimetableSlotDto[]>([]);
  const [notices, setNotices] = useState<NotificationDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isStudentAccount = session?.portal === 'student';

  useEffect(() => {
    if (!hydrated || !session) return;
    let active = true;

    const studentLoad =
      session.portal === 'student' && session.user.studentId
        ? fetchStudentById(session.user.studentId).then((res) =>
            res.ok ? ({ ok: true as const, list: [res.data] }) : ({ ok: false as const, error: res.error }),
          )
        : fetchStudents({ limit: 25 }).then((res) =>
            res.ok ? ({ ok: true as const, list: res.data.data }) : ({ ok: false as const, error: res.error }),
          );

    void Promise.all([
      studentLoad,
      fetchTimetable(),
      fetchNotifications({ limit: 5 }),
    ]).then(([sRes, tRes, nRes]) => {
      if (!active) return;
      if (sRes.ok && sRes.list.length > 0) {
        setStudents(sRes.list);
        setSelectedId(sRes.list[0].id);
      } else if (!sRes.ok) {
        setError(sRes.error);
      }
      if (tRes.ok) setTimetable(tRes.data);
      if (nRes.ok) setNotices(nRes.data.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [hydrated, session]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    void Promise.all([
      fetchInvoices({ studentId: selectedId, limit: 20 }),
      fetchStudentResults(selectedId),
    ]).then(([invRes, resRes]) => {
      if (!active) return;
      if (invRes.ok) setInvoices(invRes.data.data);
      else setInvoices([]);
      if (resRes.ok) setResults(resRes.data);
      else setResults([]);
    });
    return () => {
      active = false;
    };
  }, [selectedId]);

  const student = students.find((s) => s.id === selectedId) ?? null;
  const totalBalancePaise = invoices.reduce(
    (sum, inv) => sum + BigInt(inv.balancePaise || '0'),
    0n,
  );
  const currency = invoices[0]?.currency ?? 'INR';
  const lowAttendance =
    student?.attendancePercent !== null &&
    student?.attendancePercent !== undefined &&
    student.attendancePercent < 75;
  const gpa =
    results.length > 0
      ? (results.reduce((sum, r) => sum + Number(r.gradePoint || 0), 0) / results.length).toFixed(2)
      : null;

  return (
    <AppShell>
      <div className="ck-bento-wrap">
        <div className="ck-hero-header">
          <div className="ck-hero-meta">
            <span className="ck-label">Student Portal · Personal View</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {!isStudentAccount && students.length > 0 && (
                <select
                  className="ck-select"
                  aria-label="Preview as student"
                  value={selectedId}
                  onChange={(e) => setSelectedId(e.target.value)}
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      Preview: {s.fullName} ({s.registrationNumber})
                    </option>
                  ))}
                </select>
              )}
              <Link href="/assistant" className="ck-btn ck-btn-primary">
                Ask assistant
              </Link>
            </div>
          </div>

          <h1 className="ck-headline" style={{ margin: 0 }}>
            {student ? `Hi, ${student.fullName.split(' ')[0]}.` : 'Your student portal.'}
          </h1>
          {student && (
            <div className="ck-meta" style={{ opacity: 0.78 }}>
              {student.registrationNumber} · {student.departmentCode} · {student.programmeCode}
            </div>
          )}
        </div>

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="ck-bento">
            <div className="ck-skeleton col-4" style={{ height: 140 }} />
            <div className="ck-skeleton col-4" style={{ height: 140 }} />
            <div className="ck-skeleton col-4" style={{ height: 140 }} />
          </div>
        ) : (
          <>
            <div className="ck-bento" style={{ marginBottom: 22 }}>
              <StatCard
                className="col-4"
                variant={lowAttendance ? 'yellow' : 'mint'}
                label="My Attendance"
                value={
                  student?.attendancePercent !== null && student?.attendancePercent !== undefined
                    ? `${student.attendancePercent.toFixed(1)}%`
                    : '—'
                }
                context={
                  lowAttendance
                    ? 'Below the 75% threshold — speak with your advisor.'
                    : 'Meeting the institution attendance requirement.'
                }
              />

              <StatCard
                className="col-4"
                variant="dark"
                label="Fee Balance"
                value={formatMinorUnits(totalBalancePaise, currency)}
                context={`${invoices.length} invoice(s) on record`}
              />

              <StatCard
                className="col-4"
                variant="white"
                label="Semester"
                value={student ? String(student.semester) : '—'}
                context={student ? `${student.departmentName}` : 'No active enrollment found'}
              />
            </div>

            <div className="ck-bento">
              <section className="ck-card ck-card-compact col-7">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div className="ck-label">Weekly Timetable</div>
                  <Link href="/timetable" className="ck-meta" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>
                    Open printable grid →
                  </Link>
                </div>
                <div className="ck-table-wrap">
                  <table className="ck-table">
                    <thead>
                      <tr>
                        <th>Day</th>
                        <th>Time</th>
                        <th>Course</th>
                        <th>Room</th>
                      </tr>
                    </thead>
                    <tbody>
                      {timetable.length === 0 ? (
                        <tr>
                          <td colSpan={4} style={{ padding: 18 }}>
                            No classes scheduled yet.
                          </td>
                        </tr>
                      ) : (
                        timetable.map((slot) => (
                          <tr key={slot.id}>
                            <td>
                              <span className="ck-badge">{DAY_LABELS[slot.dayOfWeek] ?? slot.dayOfWeek}</span>
                            </td>
                            <td className="ck-mono-id">
                              {slot.startTime}–{slot.endTime}
                            </td>
                            <td>
                              <span className="ck-mono-id">{slot.courseCode}</span> · {slot.courseTitle}
                            </td>
                            <td className="ck-mono-id">{slot.room}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="ck-card ck-card-compact col-5">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div className="ck-label">Recent Notices</div>
                  <Link href="/notifications" className="ck-meta" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>
                    View all
                  </Link>
                </div>
                {notices.length === 0 ? (
                  <p className="ck-card-context">
                    No notices posted yet. Announcements from faculty and administration appear here.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {notices.map((n) => (
                      <div
                        key={n.id}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 12,
                          background: 'var(--ivory)',
                          border: 'var(--border)',
                        }}
                      >
                        <div style={{ fontWeight: 600, fontSize: '0.875rem' }}>{n.title}</div>
                        <div className="ck-card-context" style={{ marginTop: 2 }}>{n.body}</div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="ck-card ck-card-compact col-12">
                {student && results.length > 0 && (
                  <div
                    className="ck-print-only"
                    style={{
                      borderBottom: '2px solid #171918',
                      paddingBottom: 12,
                      marginBottom: 14,
                    }}
                  >
                    <div className="ck-label">CKMOS University ERP · Official Provisional Grade Card</div>
                    <h2 style={{ margin: '4px 0 6px', fontSize: '1.4rem' }}>{student.fullName}</h2>
                    <div className="ck-meta">
                      Reg No: {student.registrationNumber} · Dept: {student.departmentCode} · Programme: {student.programmeCode} · Semester {student.semester}
                    </div>
                    <div className="ck-meta" style={{ marginTop: 4 }}>
                      Generated: {new Date().toLocaleDateString()} · Provisional SGPA: {gpa ?? '—'}
                    </div>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                    <div className="ck-label">My Published Results</div>
                    {gpa !== null && (
                      <span className="ck-badge ck-badge-mint">SGPA {gpa}</span>
                    )}
                  </div>
                  {results.length > 0 && (
                    <Button
                      variant="secondary"
                      className="ck-no-print"
                      onClick={() => window.print()}
                    >
                      Print transcript / PDF
                    </Button>
                  )}
                </div>
                <div className="ck-table-wrap">
                  <table className="ck-table">
                    <thead>
                      <tr>
                        <th>Course</th>
                        <th>Exam</th>
                        <th>Date</th>
                        <th className="num">Marks</th>
                        <th>Grade</th>
                        <th className="num">GP</th>
                      </tr>
                    </thead>
                    <tbody>
                      {results.length === 0 ? (
                        <tr>
                          <td colSpan={6} style={{ padding: 20 }}>
                            No published exam results yet. Only officially released results appear here.
                          </td>
                        </tr>
                      ) : (
                        results.map((r) => (
                          <tr key={r.examId}>
                            <td className="ck-mono-id">{r.courseCode} · {r.courseTitle}</td>
                            <td style={{ fontWeight: 600 }}>{r.title}</td>
                            <td className="ck-mono-id">{r.examDate}</td>
                            <td className="num">{r.marksObtained} / {r.maxMarks}</td>
                            <td>
                              <span className={r.letterGrade === 'F' ? 'ck-badge ck-badge-yellow' : 'ck-badge ck-badge-mint'}>
                                {r.letterGrade}
                              </span>
                            </td>
                            <td className="num">{r.gradePoint.toFixed(1)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                {results.length > 0 && (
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
                    <span>Provisional computer-generated transcript · CKMOS</span>
                    <span>Controller of Examinations</span>
                  </div>
                )}
              </section>

              <section className="ck-card ck-card-compact col-12">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                  <div className="ck-label">My Fee Invoices &amp; Statement</div>
                  <button
                    type="button"
                    className="ck-btn ck-btn-secondary ck-no-print"
                    onClick={() => window.print()}
                    disabled={invoices.length === 0}
                  >
                    Print / Save PDF receipt
                  </button>
                </div>
                {student && (
                  <div className="ck-print-only ck-meta" style={{ paddingBottom: 8, borderBottom: '1px solid #d4d1c7' }}>
                    <strong>CKMOS Official Fee Statement</strong> · {student.fullName} ({student.registrationNumber}) · {student.departmentCode} · {student.programmeCode} · Outstanding: {formatMinorUnits(totalBalancePaise, currency)}
                  </div>
                )}
                <div className="ck-table-wrap">
                  <table className="ck-table">
                    <thead>
                      <tr>
                        <th>Invoice</th>
                        <th>Fee Head</th>
                        <th>Due Date</th>
                        <th className="num">Amount</th>
                        <th className="num">Balance</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.length === 0 ? (
                        <tr>
                          <td colSpan={6} style={{ padding: 20 }}>
                            No invoices issued for this student.
                          </td>
                        </tr>
                      ) : (
                        invoices.map((inv) => (
                          <tr key={inv.id}>
                            <td className="ck-mono-id">{inv.invoiceNo}</td>
                            <td className="ck-mono-id">{inv.feeHeadCode}</td>
                            <td className="ck-mono-id">{inv.dueDate}</td>
                            <td className="num">{inv.displayAmount}</td>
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
              </section>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
