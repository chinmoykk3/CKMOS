'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type {
  CourseOfferingDto,
  DepartmentDto,
  ExamDto,
  StudentSummaryDto,
} from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import {
  createExamApi,
  fetchCourseOfferings,
  fetchDepartments,
  fetchExams,
  fetchStudents,
  submitMarksApi,
  transitionExamResultApi,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

function csvCell(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export default function ExaminationsPage() {
  const { session } = useAuth();
  const { confirm, toast } = useFeedback();
  const isAdmin = session?.portal === 'admin';
  const [exams, setExams] = useState<ExamDto[]>([]);
  const [offerings, setOfferings] = useState<CourseOfferingDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Create exam form
  const [courseOfferingId, setCourseOfferingId] = useState('');
  const [title, setTitle] = useState('');
  const [examDate, setExamDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [maxMarks, setMaxMarks] = useState('100');
  const [creating, setCreating] = useState(false);

  // Inline marks entry drawer state
  const [activeExam, setActiveExam] = useState<ExamDto | null>(null);
  const [rosterDept, setRosterDept] = useState('');
  const [roster, setRoster] = useState<StudentSummaryDto[]>([]);
  const [marksMap, setMarksMap] = useState<Record<string, string>>({});
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [submittingMarks, setSubmittingMarks] = useState(false);
  const [transitioningId, setTransitioningId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [examsRes, offRes, deptRes] = await Promise.all([
      fetchExams(),
      fetchCourseOfferings(),
      fetchDepartments(),
    ]);
    if (examsRes.ok) {
      setExams(examsRes.data);
    } else {
      setError(examsRes.error);
      setExams([]);
    }
    if (offRes.ok && offRes.data.length > 0) {
      setOfferings(offRes.data);
      setCourseOfferingId((prev) => prev || offRes.data[0].id);
    }
    if (deptRes.ok) {
      setDepartments(deptRes.data);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleCreateExam(e: React.FormEvent) {
    e.preventDefault();
    const numericMax = Number(maxMarks);
    if (!courseOfferingId.trim() || !title.trim() || !Number.isFinite(numericMax) || numericMax <= 0) {
      setError('Enter a course offering, exam title, and positive max marks.');
      return;
    }
    setCreating(true);
    setError(null);
    setFeedback(null);

    const res = await createExamApi({
      courseOfferingId: courseOfferingId.trim(),
      title: title.trim(),
      examDate,
      maxMarks: numericMax,
    });
    if (res.ok) {
      setFeedback(`Created exam "${res.data.title}" (DRAFT).`);
      setTitle('');
      await loadAll();
    } else {
      setError(res.error);
    }
    setCreating(false);
  }

  async function loadExamRoster(deptCode: string) {
    setLoadingRoster(true);
    setError(null);
    const res = await fetchStudents({
      department: deptCode || undefined,
      limit: 100,
    });
    if (res.ok) {
      setRoster(res.data.data);
      setMarksMap((prev) => {
        const next: Record<string, string> = {};
        for (const s of res.data.data) next[s.id] = prev[s.id] ?? '';
        return next;
      });
    } else {
      setError(res.error);
    }
    setLoadingRoster(false);
  }

  async function openMarksEntry(exam: ExamDto) {
    setActiveExam(exam);
    setMarksMap({});
    setFeedback(null);
    await loadExamRoster(rosterDept);
  }

  function handleExportCsv() {
    if (exams.length === 0) return;
    const header = ['Title', 'Date', 'Max Marks', 'Submitted Entries', 'Status', 'Offering ID'].join(',');
    const rows = exams.map((exam) =>
      [
        exam.title,
        exam.examDate,
        String(exam.maxMarks),
        String(exam.submittedCount),
        exam.status,
        exam.courseOfferingId,
      ]
        .map(csvCell)
        .join(','),
    );
    const csv = `\uFEFF${header}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ckmos-examinations.csv';
    link.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${exams.length} exam(s) to CSV.`, 'success', 'CSV exported');
  }

  async function handleSubmitMarks() {
    if (!activeExam) return;
    const entries = roster
      .map((s) => ({ studentId: s.id, raw: (marksMap[s.id] ?? '').trim() }))
      .filter((item) => item.raw !== '')
      .map((item) => ({ studentId: item.studentId, marksObtained: Number(item.raw) }));

    if (entries.length === 0) {
      setError('Enter marks for at least one student before submitting.');
      return;
    }
    if (entries.some((e) => !Number.isFinite(e.marksObtained) || e.marksObtained < 0 || e.marksObtained > activeExam.maxMarks)) {
      setError(`Every mark must be between 0 and ${activeExam.maxMarks}.`);
      return;
    }

    setSubmittingMarks(true);
    setError(null);
    setFeedback(null);
    const res = await submitMarksApi(activeExam.id, entries);
    if (res.ok) {
      setFeedback(`Submitted ${entries.length} mark(s) for "${activeExam.title}". Ready for approval.`);
      setActiveExam(null);
      await loadAll();
    } else {
      setError(res.error);
    }
    setSubmittingMarks(false);
  }

  async function handleTransition(exam: ExamDto, action: 'approve' | 'publish') {
    const confirmed = await confirm({
      eyebrow:
        action === 'publish'
          ? 'Examinations · Publish Results'
          : 'Examinations · Approve Results',
      title:
        action === 'publish'
          ? `Publish "${exam.title}" to students?`
          : `Approve "${exam.title}" results?`,
      detail: `${exam.examDate} · ${exam.submittedCount} entries · Max ${exam.maxMarks}`,
      message:
        action === 'publish'
          ? 'Published results become immediately visible in the Student Portal and official grade cards.'
          : 'Approved results move to the final publication queue for Admin release.',
      confirmLabel: action === 'publish' ? 'Publish results' : 'Approve results',
      cancelLabel: 'Cancel',
    });
    if (!confirmed) return;

    setTransitioningId(exam.id);
    setError(null);
    setFeedback(null);
    const res = await transitionExamResultApi(exam.id, action);
    if (res.ok) {
      setFeedback(
        action === 'approve'
          ? `Approved results for "${exam.title}". Ready to publish.`
          : `Published results for "${exam.title}".`,
      );
      await loadAll();
    } else {
      setError(res.error);
    }
    setTransitioningId(null);
  }

  const enteredValues = roster
    .map((s) => (marksMap[s.id] ?? '').trim())
    .filter((v) => v !== '')
    .map((v) => Number(v))
    .filter((n) => Number.isFinite(n));
  const avgMark =
    enteredValues.length > 0
      ? (enteredValues.reduce((sum, n) => sum + n, 0) / enteredValues.length).toFixed(1)
      : null;
  const maxEntered = enteredValues.length > 0 ? Math.max(...enteredValues) : null;
  const minEntered = enteredValues.length > 0 ? Math.min(...enteredValues) : null;

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div
          className="ck-print-only"
          style={{ borderBottom: '2px solid #171918', paddingBottom: 10, marginBottom: 14 }}
        >
          <div className="ck-label">CKMOS University ERP · Examination Schedule &amp; Status</div>
          <div className="ck-meta" style={{ marginTop: 4 }}>
            {exams.length} exam(s) · Printed {new Date().toLocaleDateString()}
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
            <div className="ck-label">Operations · Approval-Gated Results</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Examinations
            </h1>
          </div>
          <div className="ck-no-print" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Button variant="secondary" disabled={exams.length === 0} onClick={handleExportCsv}>
              Export CSV
            </Button>
            <Button variant="secondary" disabled={exams.length === 0} onClick={() => window.print()}>
              Print / PDF
            </Button>
            <Button variant="secondary" onClick={() => void loadAll()}>
              Refresh
            </Button>
          </div>
        </div>

        <form onSubmit={handleCreateExam} className="ck-card ck-card-compact ck-no-print" style={{ marginBottom: 18 }}>
          <div className="ck-label">Schedule Exam</div>
          <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
            {offerings.length > 0 ? (
              <select
                className="ck-select"
                aria-label="Course offering"
                value={courseOfferingId}
                onChange={(e) => setCourseOfferingId(e.target.value)}
                style={{ minWidth: 240 }}
              >
                {offerings.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.courseCode} ({o.sectionCode}) — {o.courseTitle}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                className="ck-input"
                aria-label="Course offering UUID"
                placeholder="Course offering UUID"
                value={courseOfferingId}
                onChange={(e) => setCourseOfferingId(e.target.value)}
                style={{ minWidth: 240 }}
              />
            )}
            <input
              type="text"
              className="ck-input"
              aria-label="Exam title"
              placeholder="e.g. Mid-Semester Exam"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              type="date"
              className="ck-input"
              aria-label="Exam date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
            />
            <input
              type="number"
              className="ck-input"
              aria-label="Maximum marks"
              placeholder="Max marks"
              min={1}
              value={maxMarks}
              onChange={(e) => setMaxMarks(e.target.value)}
              style={{ width: 120 }}
            />
            <Button type="submit" variant="primary" disabled={creating}>
              {creating ? 'Creating…' : 'Create exam'}
            </Button>
          </div>
        </form>

        {feedback && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void loadAll()}>
              Retry
            </Button>
          </div>
        )}

        {activeExam && (
          <section className="ck-card ck-card-compact ck-no-print" style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div className="ck-label">Marks Entry · Max {activeExam.maxMarks}</div>
                <h2 className="ck-card-title">{activeExam.title}</h2>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {departments.length > 0 && (
                  <select
                    className="ck-select"
                    aria-label="Filter marks roster by department"
                    value={rosterDept}
                    onChange={(e) => {
                      const next = e.target.value;
                      setRosterDept(next);
                      void loadExamRoster(next);
                    }}
                  >
                    <option value="">All departments</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.code}>
                        Dept: {d.code}
                      </option>
                    ))}
                  </select>
                )}
                <Button variant="secondary" onClick={() => setActiveExam(null)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={submittingMarks || loadingRoster}
                  onClick={() => void handleSubmitMarks()}
                >
                  {submittingMarks ? 'Submitting…' : 'Submit marks'}
                </Button>
              </div>
            </div>

            {roster.length > 0 && (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span className="ck-badge">
                  Entered: {enteredValues.length} / {roster.length}
                </span>
                {avgMark !== null && (
                  <>
                    <span className="ck-badge ck-badge-mint">Avg: {avgMark}</span>
                    <span className="ck-badge">High: {maxEntered}</span>
                    <span className="ck-badge ck-badge-yellow">Low: {minEntered}</span>
                  </>
                )}
              </div>
            )}

            {loadingRoster ? (
              <div className="ck-skeleton" style={{ height: 120, width: '100%' }} />
            ) : (
              <div className="ck-table-wrap">
                <table className="ck-table">
                  <thead>
                    <tr>
                      <th>Reg ID</th>
                      <th>Student</th>
                      <th className="num">Marks (0–{activeExam.maxMarks})</th>
                    </tr>
                  </thead>
                  <tbody>
                    {roster.map((s) => (
                      <tr key={s.id}>
                        <td className="ck-mono-id">{s.registrationNumber}</td>
                        <td style={{ fontWeight: 600 }}>{s.fullName}</td>
                        <td className="num">
                          <input
                            type="number"
                            min={0}
                            max={activeExam.maxMarks}
                            step="0.5"
                            className="ck-input"
                            aria-label={`Marks for ${s.fullName}`}
                            value={marksMap[s.id] ?? ''}
                            onChange={(e) =>
                              setMarksMap((prev) => ({ ...prev, [s.id]: e.target.value }))
                            }
                            style={{ width: 100, textAlign: 'right' }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <div className="ck-label" style={{ marginBottom: 8 }}>Scheduled Exams &amp; Publication State</div>
        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Date</th>
                <th className="num">Max</th>
                <th className="num">Entries</th>
                <th>Status</th>
                <th className="ck-no-print">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 4 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={6}>
                      <div className="ck-skeleton" style={{ height: 20, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : exams.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 28 }}>
                    {error
                      ? 'Start PostgreSQL and the API, then select Refresh.'
                      : 'No exams scheduled yet. Create your first exam above.'}
                  </td>
                </tr>
              ) : (
                exams.map((exam) => {
                  const badgeClass =
                    exam.status === 'PUBLISHED' || exam.status === 'APPROVED'
                      ? 'ck-badge ck-badge-mint'
                      : exam.status === 'SUBMITTED'
                        ? 'ck-badge ck-badge-yellow'
                        : 'ck-badge';
                  const busy = transitioningId === exam.id;
                  return (
                    <tr key={exam.id}>
                      <td style={{ fontWeight: 600 }}>{exam.title}</td>
                      <td className="ck-mono-id">{exam.examDate}</td>
                      <td className="num">{exam.maxMarks}</td>
                      <td className="num">{exam.submittedCount}</td>
                      <td>
                        <span className={badgeClass}>{exam.status}</span>
                      </td>
                      <td className="ck-no-print">
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {exam.status !== 'PUBLISHED' && (
                            <Button
                              variant="secondary"
                              onClick={() => void openMarksEntry(exam)}
                            >
                              Enter marks
                            </Button>
                          )}
                          {isAdmin && exam.status === 'SUBMITTED' && (
                            <Button
                              variant="secondary"
                              disabled={busy}
                              onClick={() => void handleTransition(exam, 'approve')}
                            >
                              {busy ? '…' : 'Approve'}
                            </Button>
                          )}
                          {isAdmin && exam.status === 'APPROVED' && (
                            <Button
                              variant="primary"
                              disabled={busy}
                              onClick={() => void handleTransition(exam, 'publish')}
                            >
                              {busy ? '…' : 'Publish'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
