'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { CourseOfferingDto } from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  fetchAssignments,
  fetchAssignmentSubmissions,
  fetchCourseOfferings,
  postAssignmentJson,
  type AssignmentSubmissionView,
  type AssignmentView,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

export default function AssignmentsPage() {
  const { session } = useAuth();
  const isStudent = session?.portal === 'student';

  const [assignments, setAssignments] = useState<AssignmentView[]>([]);
  const [offerings, setOfferings] = useState<CourseOfferingDto[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [submissions, setSubmissions] = useState<AssignmentSubmissionView[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Faculty/Admin create form
  const [offeringId, setOfferingId] = useState('');
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [maxMarks, setMaxMarks] = useState('100');

  // Student submit form
  const [subContent, setSubContent] = useState('');
  const [subUrl, setSubUrl] = useState('');

  // Faculty grading inputs keyed by submission ID
  const [gradeDrafts, setGradeDrafts] = useState<Record<string, { marks: string; feedback: string }>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [aRes, oRes] = await Promise.all([
      fetchAssignments(),
      !isStudent ? fetchCourseOfferings() : Promise.resolve({ ok: true as const, data: [] as CourseOfferingDto[] }),
    ]);
    if (aRes.ok) {
      setAssignments(aRes.data);
      setSelectedId((prev) =>
        prev && aRes.data.some((a) => a.id === prev) ? prev : aRes.data[0]?.id ?? null,
      );
    } else setError(aRes.error);
    if (oRes.ok) {
      setOfferings(oRes.data);
      setOfferingId((prev) => prev || oRes.data[0]?.id || '');
    }
    setLoading(false);
  }, [isStudent]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!selectedId) {
      setSubmissions([]);
      return;
    }
    void fetchAssignmentSubmissions(selectedId).then((res) => {
      if (res.ok) setSubmissions(res.data);
    });
  }, [selectedId]);

  const active = assignments.find((a) => a.id === selectedId) ?? null;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!offeringId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postAssignmentJson('', {
      courseOfferingId: offeringId,
      title,
      instructions,
      dueDate,
      maxMarks: Math.max(1, Number(maxMarks) || 100),
    });
    setSaving(false);
    if (res.ok) {
      setTitle('');
      setInstructions('');
      setNotice(`Posted assignment "${res.data.title}" for ${res.data.courseCode}.`);
      await load();
      setSelectedId(res.data.id);
    } else setError(res.error);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!active) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postAssignmentJson(`/${encodeURIComponent(active.id)}/submit`, {
      content: subContent,
      ...(subUrl.trim() ? { attachmentUrl: subUrl.trim() } : {}),
    });
    setSaving(false);
    if (res.ok) {
      setSubContent('');
      setSubUrl('');
      setNotice(`Submission saved (${res.data.status}).`);
      const sRes = await fetchAssignmentSubmissions(active.id);
      if (sRes.ok) setSubmissions(sRes.data);
      await load();
    } else setError(res.error);
  }

  async function handleGrade(subId: string) {
    const draft = gradeDrafts[subId];
    if (!draft?.marks) return;
    setSaving(true);
    setError(null);
    const res = await postAssignmentJson(`/submissions/${encodeURIComponent(subId)}/grade`, {
      marksAwarded: Number(draft.marks),
      ...(draft.feedback?.trim() ? { feedback: draft.feedback.trim() } : {}),
    });
    setSaving(false);
    if (res.ok && active) {
      setNotice(`Graded submission (${res.data.marksAwarded} / ${active.maxMarks}).`);
      const sRes = await fetchAssignmentSubmissions(active.id);
      if (sRes.ok) setSubmissions(sRes.data);
    } else if (!res.ok) setError(res.error);
  }

  return (
    <AppShell>
      <div className="ck-workspace-wrap">
        <div style={{ marginBottom: 14 }}>
          <div className="ck-label">LMS &amp; Coursework · {isStudent ? 'My Assignments & Submissions' : 'Post & Grade Coursework'}</div>
          <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
            Assignments
          </h1>
        </div>

        {notice && <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status"><span>{notice}</span></div>}
        {error && <div className="ck-notice ck-notice-warn" role="alert"><span>{error}</span></div>}

        {!isStudent && (
          <section className="ck-card ck-card-compact" style={{ marginBottom: 16 }}>
            <div className="ck-label">Post New Assignment</div>
            <form onSubmit={(e) => void handleCreate(e)} style={{ display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select className="ck-select" value={offeringId} onChange={(e) => setOfferingId(e.target.value)} required>
                  {offerings.map((o) => (
                    <option key={o.id} value={o.id}>{o.courseCode} ({o.sectionCode})</option>
                  ))}
                </select>
                <input className="ck-input" placeholder="Assignment title" value={title} onChange={(e) => setTitle(e.target.value)} required style={{ flex: 1, minWidth: 180 }} />
                <input className="ck-input ck-mono-id" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
                <input className="ck-input ck-mono-id" type="number" min={1} max={1000} value={maxMarks} onChange={(e) => setMaxMarks(e.target.value)} style={{ width: 82 }} title="Max marks" />
              </div>
              <textarea rows={2} className="ck-input" placeholder="Instructions for students…" value={instructions} onChange={(e) => setInstructions(e.target.value)} required style={{ padding: 10, fontFamily: 'var(--font-head)' }} />
              <div>
                <Button variant="primary" type="submit" disabled={saving || offerings.length === 0}>Post assignment</Button>
              </div>
            </form>
          </section>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.1fr)', gap: 16, alignItems: 'start' }}>
          <section className="ck-card ck-card-compact">
            <div className="ck-label">Assignments ({assignments.length})</div>
            {loading ? (
              <div className="ck-skeleton" style={{ height: 120, width: '100%' }} />
            ) : assignments.length === 0 ? (
              <p className="ck-card-context" style={{ margin: 0 }}>No assignments posted yet.</p>
            ) : (
              <div style={{ display: 'grid', gap: 8 }}>
                {assignments.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedId(a.id)}
                    style={{
                      textAlign: 'left',
                      padding: 12,
                      borderRadius: 12,
                      border: a.id === selectedId ? '2px solid var(--ink)' : 'var(--border)',
                      background: a.id === selectedId ? 'var(--ivory)' : 'var(--white)',
                      cursor: 'pointer',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                      <span className="ck-mono-id" style={{ fontSize: '0.72rem', fontWeight: 700 }}>{a.courseCode} · {a.sectionCode}</span>
                      <span className="ck-badge ck-badge-yellow">Due {a.dueDate}</span>
                    </div>
                    <div style={{ fontWeight: 700, marginTop: 4 }}>{a.title}</div>
                    <div className="ck-meta" style={{ fontSize: '0.74rem', opacity: 0.72 }}>
                      {a.maxMarks} marks · {a.submissionCount} submission(s)
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="ck-card ck-card-compact">
            {!active ? (
              <p className="ck-card-context" style={{ margin: 0 }}>Select an assignment to view instructions and submissions.</p>
            ) : (
              <div style={{ display: 'grid', gap: 12 }}>
                <div>
                  <div className="ck-label">{active.courseCode} · Max {active.maxMarks} marks · Due {active.dueDate}</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: 4 }}>{active.title}</div>
                  <p className="ck-card-context" style={{ margin: '6px 0 0', whiteSpace: 'pre-wrap' }}>{active.instructions}</p>
                </div>

                {isStudent && (
                  <form onSubmit={(e) => void handleSubmit(e)} style={{ borderTop: 'var(--border)', paddingTop: 10, display: 'grid', gap: 8 }}>
                    <div className="ck-label">Submit Work</div>
                    <textarea rows={2} className="ck-input" placeholder="Paste your answer summary or notes…" value={subContent} onChange={(e) => setSubContent(e.target.value)} required style={{ padding: 8 }} />
                    <input className="ck-input" placeholder="Optional link (Drive / GitHub URL)" value={subUrl} onChange={(e) => setSubUrl(e.target.value)} />
                    <Button variant="primary" type="submit" disabled={saving}>Submit assignment</Button>
                  </form>
                )}

                <div style={{ borderTop: 'var(--border)', paddingTop: 10, display: 'grid', gap: 8 }}>
                  <div className="ck-label">{isStudent ? 'My Submission' : 'Student Submissions'} ({submissions.length})</div>
                  {submissions.length === 0 ? (
                    <div className="ck-meta">No submissions yet.</div>
                  ) : submissions.map((s) => (
                    <div key={s.id} style={{ border: 'var(--border)', borderRadius: 12, padding: 10, background: 'var(--ivory)', display: 'grid', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <strong style={{ fontSize: '0.86rem' }}>{s.studentName}</strong>
                        <span className={s.status === 'GRADED' ? 'ck-badge ck-badge-mint' : 'ck-badge ck-badge-yellow'}>
                          {s.status}{s.marksAwarded !== null ? ` · ${s.marksAwarded}/${active.maxMarks}` : ''}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.84rem', whiteSpace: 'pre-wrap' }}>{s.content}</div>
                      {s.attachmentUrl && <div className="ck-mono-id" style={{ fontSize: '0.72rem' }}>{s.attachmentUrl}</div>}
                      {s.feedback && <div className="ck-meta" style={{ fontSize: '0.76rem' }}>Feedback: {s.feedback}</div>}
                      {!isStudent && (
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                          <input
                            type="number"
                            className="ck-input ck-mono-id"
                            placeholder="Marks"
                            min={0}
                            max={active.maxMarks}
                            value={gradeDrafts[s.id]?.marks ?? (s.marksAwarded !== null ? String(s.marksAwarded) : '')}
                            onChange={(e) => setGradeDrafts((prev) => ({ ...prev, [s.id]: { marks: e.target.value, feedback: prev[s.id]?.feedback ?? '' } }))}
                            style={{ width: 82 }}
                          />
                          <input
                            type="text"
                            className="ck-input"
                            placeholder="Feedback"
                            value={gradeDrafts[s.id]?.feedback ?? s.feedback ?? ''}
                            onChange={(e) => setGradeDrafts((prev) => ({ ...prev, [s.id]: { marks: prev[s.id]?.marks ?? '', feedback: e.target.value } }))}
                            style={{ flex: 1, minWidth: 120 }}
                          />
                          <Button variant="primary" disabled={saving} onClick={() => void handleGrade(s.id)}>Grade</Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}
