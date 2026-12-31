'use client';

import React, { useState } from 'react';
import type { DepartmentDto, ProgrammeDto } from '@ckmos/shared-types';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import { promoteStudentsApi, type BulkPromotionResult } from '@/lib/api';

interface Props {
  departments: DepartmentDto[];
  programmes: ProgrammeDto[];
  onApplied: () => void;
}

export function PromoteStudentsCard({ departments, programmes, onApplied }: Props) {
  const { confirm, toast } = useFeedback();
  const [departmentId, setDepartmentId] = useState('');
  const [programmeId, setProgrammeId] = useState('');
  const [currentSemester, setCurrentSemester] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BulkPromotionResult | null>(null);

  const selectedDeptCode = departments.find((d) => d.id === departmentId)?.code ?? '';
  const progChoices = programmes.filter(
    (p) => !selectedDeptCode || p.departmentCode === selectedDeptCode,
  );

  function buildPayload(dryRun: boolean) {
    return {
      ...(departmentId ? { departmentId } : {}),
      ...(programmeId ? { programmeId } : {}),
      ...(currentSemester ? { currentSemester: Number(currentSemester) } : {}),
      dryRun,
    };
  }

  async function runPreview() {
    setLoading(true);
    setError(null);
    const res = await promoteStudentsApi(buildPayload(true));
    setLoading(false);
    if (res.ok) {
      setResult(res.data);
      toast(
        `Preview ready: ${res.data.promotedCount} promote · ${res.data.graduatedCount} graduate · ${res.data.skippedCount} skip.`,
        'info',
        'Promotion dry run',
      );
    } else {
      setError(res.error);
    }
  }

  async function runApply() {
    if (!result) return;
    const totalAffected = result.promotedCount + result.graduatedCount;
    if (totalAffected === 0) return;

    const confirmed = await confirm({
      eyebrow: 'Admin · Bulk Semester Promotion',
      title: `Promote ${totalAffected} student(s)?`,
      detail: `${result.promotedCount} advance sem · ${result.graduatedCount} graduate · ${result.skippedCount} skip`,
      message:
        'Active students will move to the next semester, and final-semester students will be marked GRADUATED. This batch action is logged in the Audit Log.',
      confirmLabel: 'Apply promotion',
      cancelLabel: 'Cancel',
      tone: 'danger',
    });
    if (!confirmed) return;

    setLoading(true);
    setError(null);
    const res = await promoteStudentsApi(buildPayload(false));
    setLoading(false);
    if (res.ok) {
      setResult(res.data);
      toast(
        `Promoted ${res.data.promotedCount} student(s) and graduated ${res.data.graduatedCount}.`,
        'success',
        'Batch promotion applied',
      );
      onApplied();
    } else {
      setError(res.error);
    }
  }

  return (
    <section className="ck-card ck-card-compact" style={{ marginBottom: 18, gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div className="ck-label">Admin · Bulk Semester Promotion (Dry-Run First)</div>
        <span className="ck-meta">Final-semester students automatically graduate</span>
      </div>

      <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
        <select
          className="ck-select"
          aria-label="Promotion department scope"
          value={departmentId}
          onChange={(e) => {
            setDepartmentId(e.target.value);
            setProgrammeId('');
            setResult(null);
          }}
        >
          <option value="">All departments</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.code} — {d.name}
            </option>
          ))}
        </select>

        <select
          className="ck-select"
          aria-label="Promotion programme scope"
          value={programmeId}
          onChange={(e) => {
            setProgrammeId(e.target.value);
            setResult(null);
          }}
        >
          <option value="">All programmes</option>
          {progChoices.map((p) => (
            <option key={p.id} value={p.id}>
              {p.code}
            </option>
          ))}
        </select>

        <select
          className="ck-select"
          aria-label="Current semester filter"
          value={currentSemester}
          onChange={(e) => {
            setCurrentSemester(e.target.value);
            setResult(null);
          }}
        >
          <option value="">All active semesters</option>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((sem) => (
            <option key={sem} value={String(sem)}>
              Semester {sem}
            </option>
          ))}
        </select>

        <Button variant="secondary" disabled={loading} onClick={() => void runPreview()}>
          {loading ? 'Checking…' : 'Preview promotion'}
        </Button>

        {result && result.dryRun && result.promotedCount + result.graduatedCount > 0 && (
          <Button variant="primary" disabled={loading} onClick={() => void runApply()}>
            Apply ({result.promotedCount + result.graduatedCount})
          </Button>
        )}
      </div>

      {error && (
        <div className="ck-notice ck-notice-warn" style={{ marginBottom: 0 }} role="alert">
          <span>{error}</span>
        </div>
      )}

      {result && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="ck-badge ck-badge-mint">
              Promote: {result.promotedCount}
            </span>
            <span className="ck-badge ck-badge-yellow">
              Graduate: {result.graduatedCount}
            </span>
            <span className="ck-badge">
              Skip: {result.skippedCount}
            </span>
            <span className="ck-meta">
              {result.dryRun ? 'Dry-run preview' : 'Applied to database'} · {result.totalEvaluated} evaluated
            </span>
          </div>

          {result.preview.length > 0 && (
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Reg ID</th>
                    <th>Student</th>
                    <th>Programme</th>
                    <th>Action</th>
                    <th>Change</th>
                  </tr>
                </thead>
                <tbody>
                  {result.preview.map((row) => (
                    <tr key={row.studentId}>
                      <td className="ck-mono-id">{row.registrationNumber}</td>
                      <td style={{ fontWeight: 600 }}>{row.fullName}</td>
                      <td className="ck-mono-id">{row.programmeCode}</td>
                      <td>
                        <span
                          className={
                            row.action === 'PROMOTE'
                              ? 'ck-badge ck-badge-mint'
                              : row.action === 'GRADUATE'
                                ? 'ck-badge ck-badge-yellow'
                                : 'ck-badge'
                          }
                        >
                          {row.action}
                        </span>
                      </td>
                      <td className="ck-meta">
                        {row.action === 'PROMOTE'
                          ? `Sem ${row.currentSemester} → Sem ${row.nextSemester}`
                          : row.action === 'GRADUATE'
                            ? `Sem ${row.currentSemester} → GRADUATED`
                            : row.reason}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {result.hasMorePreview && (
            <div className="ck-meta">Showing first 40 of {result.totalEvaluated} student(s).</div>
          )}
        </div>
      )}
    </section>
  );
}
