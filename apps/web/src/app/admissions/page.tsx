'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  fetchAdmissionApplications,
  submitAdmissionApplicationApi,
  transitionAdmissionStatusApi,
  type AdmissionApplicationView,
  type AdmissionStatusView,
} from '@/lib/api';

const REQUIRED_FALLBACK = ['HIGH_SCHOOL_MARKSHEET', 'ID_PROOF', 'TRANSFER_CERTIFICATE'];

function statusBadge(status: AdmissionStatusView): string {
  if (status === 'APPROVED' || status === 'ENROLLED') return 'ck-badge ck-badge-mint';
  if (status === 'DOCUMENTS_PENDING' || status === 'REJECTED') return 'ck-badge ck-badge-yellow';
  return 'ck-badge';
}

function nextActions(status: AdmissionStatusView): AdmissionStatusView[] {
  switch (status) {
    case 'SUBMITTED':
      return ['UNDER_REVIEW', 'DOCUMENTS_PENDING', 'REJECTED'];
    case 'DOCUMENTS_PENDING':
      return ['UNDER_REVIEW', 'REJECTED'];
    case 'UNDER_REVIEW':
      return ['APPROVED', 'DOCUMENTS_PENDING', 'REJECTED'];
    case 'APPROVED':
      return ['ENROLLED', 'REJECTED'];
    default:
      return [];
  }
}

export default function AdmissionsPage() {
  const [apps, setApps] = useState<AdmissionApplicationView[]>([]);
  const [requiredDocs, setRequiredDocs] = useState<string[]>(REQUIRED_FALLBACK);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [dept, setDept] = useState('CSE');
  const [programme, setProgramme] = useState('BTECH-CSE');
  const [checkedDocs, setCheckedDocs] = useState<string[]>(['ID_PROOF']);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchAdmissionApplications(statusFilter || undefined);
    if (res.ok) {
      setApps(res.data.data);
      setRequiredDocs(res.data.requiredDocuments);
    } else {
      setError(res.error);
    }
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleDoc(code: string) {
    setCheckedDocs((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code],
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      setError('Enter applicant name and email.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setFeedback(null);
    const res = await submitAdmissionApplicationApi({
      applicantName: name.trim(),
      applicantEmail: email.trim(),
      departmentCode: dept,
      programmeCode: programme.trim(),
      submittedDocs: checkedDocs,
    });
    if (res.ok) {
      setFeedback(
        `Submitted ${res.data.applicationNo} (${res.data.status}). Emitted admission.submitted outbox event.`,
      );
      setName('');
      setEmail('');
      await load();
    } else {
      setError(res.error);
    }
    setSubmitting(false);
  }

  async function handleTransition(id: string, next: AdmissionStatusView) {
    setError(null);
    setFeedback(null);
    const res = await transitionAdmissionStatusApi(id, next);
    if (res.ok) {
      setFeedback(`Updated ${res.data.applicationNo} → ${res.data.status}.`);
      await load();
    } else {
      setError(res.error);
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
            <div className="ck-label">Admissions · Admin Only · Workflow Integrated</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Applications intake
            </h1>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <select
              className="ck-select"
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All statuses</option>
              <option value="SUBMITTED">SUBMITTED</option>
              <option value="DOCUMENTS_PENDING">DOCUMENTS_PENDING</option>
              <option value="UNDER_REVIEW">UNDER_REVIEW</option>
              <option value="APPROVED">APPROVED</option>
              <option value="ENROLLED">ENROLLED</option>
              <option value="REJECTED">REJECTED</option>
            </select>
            <Button variant="secondary" onClick={() => void load()}>
              Refresh
            </Button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="ck-card ck-card-compact" style={{ marginBottom: 18, gap: 10 }}>
          <div className="ck-label">New Application (Triggers admission.submitted Outbox Event)</div>
          <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
            <input
              type="text"
              className="ck-input"
              placeholder="Applicant full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              style={{ flex: 1, minWidth: 180 }}
            />
            <input
              type="email"
              className="ck-input"
              placeholder="applicant@example.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ flex: 1, minWidth: 200 }}
            />
            <select className="ck-select" value={dept} onChange={(e) => setDept(e.target.value)}>
              <option value="CSE">CSE</option>
              <option value="ECE">ECE</option>
              <option value="ME">ME</option>
              <option value="MBA">MBA</option>
              <option value="BBA">BBA</option>
            </select>
            <input
              type="text"
              className="ck-input"
              placeholder="Programme code"
              value={programme}
              onChange={(e) => setProgramme(e.target.value)}
              style={{ width: 140 }}
            />
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Submitting…' : 'Submit application'}
            </Button>
          </div>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="ck-meta" style={{ opacity: 0.78 }}>Documents received:</span>
            {requiredDocs.map((doc) => (
              <label key={doc} className="ck-meta" style={{ display: 'flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={checkedDocs.includes(doc)}
                  onChange={() => toggleDoc(doc)}
                />
                {doc}
              </label>
            ))}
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
          </div>
        )}

        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>App No.</th>
                <th>Applicant</th>
                <th>Programme</th>
                <th>Status</th>
                <th>Missing Docs</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6}>
                    <div className="ck-skeleton" style={{ height: 24, width: '100%', borderRadius: 6 }} />
                  </td>
                </tr>
              ) : apps.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 24 }}>
                    No admission applications yet. Submit the first application above.
                  </td>
                </tr>
              ) : (
                apps.map((app) => (
                  <tr key={app.id}>
                    <td className="ck-mono-id">{app.applicationNo}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{app.applicantName}</div>
                      <div className="ck-meta" style={{ fontSize: '0.72rem', opacity: 0.75 }}>{app.applicantEmail}</div>
                    </td>
                    <td className="ck-mono-id">{app.departmentCode} · {app.programmeCode}</td>
                    <td>
                      <span className={statusBadge(app.status)}>{app.status}</span>
                    </td>
                    <td>
                      {app.missingDocs.length === 0 ? (
                        <span className="ck-badge ck-badge-mint">Complete</span>
                      ) : (
                        <span className="ck-meta" style={{ fontSize: '0.72rem' }}>
                          {app.missingDocs.join(', ')}
                        </span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {nextActions(app.status).map((next) => (
                          <Button
                            key={next}
                            variant={next === 'APPROVED' || next === 'ENROLLED' ? 'primary' : 'secondary'}
                            onClick={() => void handleTransition(app.id, next)}
                          >
                            {next.replace('_', ' ')}
                          </Button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
