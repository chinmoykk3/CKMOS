'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type {
  BulkStudentImportResultDto,
  DepartmentDto,
  ProgrammeDto,
  StudentSummaryDto,
} from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import { PromoteStudentsCard } from '@/components/PromoteStudentsCard';
import {
  bulkImportStudentsApi,
  createStudentApi,
  deleteStudentApi,
  fetchDepartments,
  fetchProgrammes,
  fetchStudents,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';

const DEPARTMENTS = ['', 'CSE', 'ECE', 'ME', 'MBA', 'BBA'];

const SAMPLE_CSV = [
  'registrationNumber,fullName,email,departmentCode,programmeCode,semester',
  'CKM26-CSE-2001,Ananya Iyer,ananya.iyer@example.edu,CSE,BTECH-CSE,1',
  'CKM26-ECE-2002,Rohan Kulkarni,rohan.kulkarni@example.edu,ECE,BTECH-ECE,3',
].join('\n');

export default function StudentsPage() {
  const { session } = useAuth();
  const { confirm } = useFeedback();
  const isAdmin = session?.portal === 'admin';
  const isSuperAdmin = Boolean(isAdmin && session?.user.roles?.includes('SUPER_ADMIN'));
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [items, setItems] = useState<StudentSummaryDto[]>([]);
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add student state (auto-allots ID + ID card by default)
  const [showAddStudent, setShowAddStudent] = useState(false);
  const [autoAllotStudentId, setAutoAllotStudentId] = useState(true);
  const [newRegNo, setNewRegNo] = useState('');
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDeptId, setNewDeptId] = useState('');
  const [newProgId, setNewProgId] = useState('');
  const [newSemester, setNewSemester] = useState('1');
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [programmes, setProgrammes] = useState<ProgrammeDto[]>([]);
  const [creatingStudent, setCreatingStudent] = useState(false);
  const [createNotice, setCreateNotice] = useState<string | null>(null);

  // Bulk import state
  const [showImport, setShowImport] = useState(false);
  const [showPromote, setShowPromote] = useState(false);
  const [csvContent, setCsvContent] = useState('');
  const [importResult, setImportResult] = useState<BulkStudentImportResultDto | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

  const loadPage = useCallback(
    async (opts: { reset: boolean; cursor?: string | null }) => {
      if (opts.reset) {
        setLoading(true);
        setError(null);
      } else {
        setLoadingMore(true);
      }

      const res = await fetchStudents({
        search: search.trim() || undefined,
        department: department || undefined,
        cursor: opts.reset ? null : opts.cursor,
        limit: 25,
      });

      if (res.ok) {
        setItems((prev) => (opts.reset ? res.data.data : [...prev, ...res.data.data]));
        setNextCursor(res.data.pagination.nextCursor);
        setHasMore(res.data.pagination.hasMore);
        setError(null);
      } else {
        setError(res.error);
        if (opts.reset) setItems([]);
      }

      setLoading(false);
      setLoadingMore(false);
    },
    [search, department],
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadPage({ reset: true });
    }, 200);
    return () => clearTimeout(timer);
  }, [loadPage]);

  useEffect(() => {
    if (!isAdmin) return;
    void Promise.all([fetchDepartments(), fetchProgrammes()]).then(([dRes, pRes]) => {
      if (dRes.ok) {
        setDepartments(dRes.data);
        setNewDeptId((prev) => prev || dRes.data[0]?.id || '');
      }
      if (pRes.ok) {
        setProgrammes(pRes.data);
        setNewProgId((prev) => prev || pRes.data[0]?.id || '');
      }
    });
  }, [isAdmin]);

  const selectedDeptCode = departments.find((d) => d.id === newDeptId)?.code ?? '';
  const deptProgrammes = programmes.filter((p) => !selectedDeptCode || p.departmentCode === selectedDeptCode);
  const progChoices = deptProgrammes.length > 0 ? deptProgrammes : programmes;

  async function handleCreateStudent(e: React.FormEvent) {
    e.preventDefault();
    if ((!autoAllotStudentId && !newRegNo.trim()) || !newName.trim() || !newEmail.trim() || !newDeptId || !newProgId) {
      setError('Fill in student name, email, department, and programme.');
      return;
    }
    setCreatingStudent(true);
    setError(null);
    setCreateNotice(null);
    const res = await createStudentApi({
      ...(autoAllotStudentId ? {} : { registrationNumber: newRegNo.trim() }),
      fullName: newName.trim(),
      email: newEmail.trim(),
      departmentId: newDeptId,
      programmeId: newProgId,
      semester: Math.min(12, Math.max(1, Number(newSemester) || 1)),
    });
    setCreatingStudent(false);
    if (res.ok) {
      setCreateNotice(
        `Created student "${res.data.fullName}" (Allotted ID: ${res.data.registrationNumber}). Digital ID Card issued automatically.`,
      );
      setNewRegNo('');
      setNewName('');
      setNewEmail('');
      setAutoAllotStudentId(true);
      setShowAddStudent(false);
      await loadPage({ reset: true });
    } else {
      setError(res.error);
    }
  }

  async function handleDeleteStudent(student: StudentSummaryDto) {
    if (!isSuperAdmin) return;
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

    setDeletingId(student.id);
    setError(null);
    setCreateNotice(null);
    const res = await deleteStudentApi(student.id);
    setDeletingId(null);
    if (res.ok) {
      const revokedSuffix =
        res.data.revokedIdCards > 0
          ? ` Revoked ${res.data.revokedIdCards} active ID card(s).`
          : '';
      setCreateNotice(
        `Deleted student "${res.data.fullName}" (${res.data.registrationNumber}).${revokedSuffix}`,
      );
      await loadPage({ reset: true });
    } else {
      setError(res.error);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setCsvContent(text);
    setImportResult(null);
    setImportError(null);
    setImportFeedback(null);
  }

  function handleDownloadTemplate() {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ckmos-students-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  }

  async function runImport(dryRun: boolean) {
    if (!csvContent.trim()) {
      setImportError('Upload a .csv file or paste CSV rows before running validation.');
      return;
    }
    setImporting(true);
    setImportError(null);
    setImportFeedback(null);

    const res = await bulkImportStudentsApi({ csvContent, dryRun });
    if (res.ok) {
      setImportResult(res.data);
      if (!dryRun) {
        setImportFeedback(
          `Imported ${res.data.createdCount} student(s). Skipped ${res.data.skippedDuplicateCount} duplicate(s).`,
        );
        await loadPage({ reset: true });
      }
    } else {
      setImportError(res.error);
    }
    setImporting(false);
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
            <div className="ck-label">People · Cursor Paginated</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Student directory
            </h1>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="ck-meta">Showing {items.length} loaded record(s)</span>
            {isAdmin && (
              <>
                <Button
                  variant={showAddStudent ? 'secondary' : 'primary'}
                  onClick={() => {
                    setShowAddStudent((prev) => !prev);
                    setShowImport(false);
                    setShowPromote(false);
                  }}
                >
                  {showAddStudent ? 'Cancel' : 'Add student'}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShowImport((prev) => !prev);
                    setShowAddStudent(false);
                    setShowPromote(false);
                  }}
                >
                  {showImport ? 'Hide CSV import' : 'Import CSV'}
                </Button>
                {isSuperAdmin && (
                  <Button
                    variant={showPromote ? 'primary' : 'secondary'}
                    onClick={() => {
                      setShowPromote((prev) => !prev);
                      setShowAddStudent(false);
                      setShowImport(false);
                    }}
                  >
                    {showPromote ? 'Hide promotion' : 'Promote batch'}
                  </Button>
                )}
              </>
            )}
          </div>
        </div>

        {createNotice && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <span>{createNotice}</span>
            <Link href="/id-cards" className="ck-btn ck-btn-secondary">
              View ID Card
            </Link>
          </div>
        )}

        {isSuperAdmin && showPromote && (
          <PromoteStudentsCard
            departments={departments}
            programmes={programmes}
            onApplied={() => void loadPage({ reset: true })}
          />
        )}

        {isAdmin && showAddStudent && (
          <form onSubmit={(e) => void handleCreateStudent(e)} className="ck-card ck-card-compact" style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div className="ck-label">Enroll New Student</div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={autoAllotStudentId}
                  onChange={(e) => setAutoAllotStudentId(e.target.checked)}
                />
                <span>Auto-allot ID &amp; issue ID card (<span className="ck-mono-id">STU26-DEPT-0001</span>)</span>
              </label>
            </div>
            <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
              {!autoAllotStudentId && (
                <input
                  type="text"
                  className="ck-input ck-mono-id"
                  placeholder="Manual reg no (e.g. CKM26-CSE-999)"
                  value={newRegNo}
                  onChange={(e) => setNewRegNo(e.target.value)}
                />
              )}
              <input
                type="text"
                className="ck-input"
                placeholder="Full name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
              />
              <input
                type="email"
                className="ck-input"
                placeholder="student@college.edu"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                required
              />
              <select
                className="ck-select"
                aria-label="Department"
                value={newDeptId}
                onChange={(e) => {
                  const nextDeptId = e.target.value;
                  setNewDeptId(nextDeptId);
                  const code = departments.find((d) => d.id === nextDeptId)?.code;
                  const match = programmes.find((p) => p.departmentCode === code);
                  if (match) setNewProgId(match.id);
                }}
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
              <select
                className="ck-select"
                aria-label="Programme"
                value={newProgId}
                onChange={(e) => setNewProgId(e.target.value)}
              >
                {progChoices.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code}
                  </option>
                ))}
              </select>
              <input
                type="number"
                className="ck-input ck-mono-id"
                min={1}
                max={12}
                aria-label="Semester"
                value={newSemester}
                onChange={(e) => setNewSemester(e.target.value)}
                style={{ width: 82 }}
              />
              <Button type="submit" variant="primary" disabled={creatingStudent}>
                {creatingStudent ? 'Creating…' : 'Enroll & issue ID'}
              </Button>
            </div>
          </form>
        )}

        {isAdmin && showImport && (
          <section className="ck-card ck-card-compact" style={{ marginBottom: 18 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <div className="ck-label">Bulk CSV Import (Dry-Run First · Up to 5,000 Rows)</div>
              <Button variant="secondary" onClick={handleDownloadTemplate}>
                Download template
              </Button>
            </div>

            <div className="ck-filter-bar" style={{ marginBottom: 8 }}>
              <input
                type="file"
                accept=".csv,text/csv"
                aria-label="Upload student CSV file"
                onChange={(e) => void handleFileChange(e)}
                className="ck-meta"
              />
              <Button
                variant="secondary"
                onClick={() => {
                  setCsvContent(SAMPLE_CSV);
                  setImportResult(null);
                  setImportError(null);
                }}
              >
                Load sample CSV
              </Button>
            </div>

            <textarea
              rows={5}
              value={csvContent}
              onChange={(e) => {
                setCsvContent(e.target.value);
                setImportResult(null);
              }}
              placeholder="registrationNumber,fullName,email,departmentCode,programmeCode,semester"
              aria-label="CSV content"
              className="ck-mono-id"
              style={{
                width: '100%',
                border: 'var(--border)',
                borderRadius: 12,
                padding: 12,
                background: 'var(--ivory)',
                color: 'var(--ink)',
                resize: 'vertical',
              }}
            />

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <Button
                variant="secondary"
                disabled={importing}
                onClick={() => void runImport(true)}
              >
                {importing ? 'Validating…' : 'Preview dry run'}
              </Button>
              {importResult && importResult.dryRun && importResult.validCount > 0 && (
                <Button
                  variant="primary"
                  disabled={importing}
                  onClick={() => void runImport(false)}
                >
                  Import {importResult.validCount} valid student(s)
                </Button>
              )}
            </div>

            {importFeedback && (
              <div className="ck-notice" style={{ background: 'var(--mint)', marginBottom: 0 }} role="status">
                <span>{importFeedback}</span>
              </div>
            )}

            {importError && (
              <div className="ck-notice ck-notice-warn" style={{ marginBottom: 0 }} role="alert">
                <span>{importError}</span>
              </div>
            )}

            {importResult && (
              <div>
                <div className="ck-meta" style={{ marginBottom: 8 }}>
                  {importResult.dryRun ? 'Dry-run summary:' : 'Import complete:'}{' '}
                  {importResult.totalRows} row(s) · {importResult.validCount} valid ·{' '}
                  {importResult.skippedDuplicateCount} duplicate(s) · {importResult.errorCount} error(s)
                </div>

                {importResult.errors.length > 0 && (
                  <div className="ck-table-wrap">
                    <table className="ck-table">
                      <thead>
                        <tr>
                          <th className="num">Row</th>
                          <th>Reg ID</th>
                          <th>Code</th>
                          <th>Message</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importResult.errors.map((err, i) => (
                          <tr key={`${err.rowNumber}-${err.code}-${i}`}>
                            <td className="num">{err.rowNumber}</td>
                            <td className="ck-mono-id">{err.registrationNumber ?? '—'}</td>
                            <td>
                              <span className="ck-badge ck-badge-yellow">{err.code}</span>
                            </td>
                            <td>{err.message}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        <div className="ck-filter-bar">
          <input
            type="search"
            className="ck-input"
            placeholder="Search name, email, or reg no…"
            aria-label="Search students"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ minWidth: 240 }}
          />
          {isAdmin ? (
            <select
              className="ck-select"
              aria-label="Filter by department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
            >
              {DEPARTMENTS.map((code) => (
                <option key={code || 'ALL'} value={code}>
                  {code ? `Department: ${code}` : 'All departments'}
                </option>
              ))}
            </select>
          ) : (
            <span className="ck-badge ck-badge-mint">
              Scoped to {session?.user.departmentCode || 'your department'}
            </span>
          )}
          <Button variant="secondary" onClick={() => void loadPage({ reset: true })}>
            Refresh
          </Button>
        </div>

        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
            <Button variant="secondary" onClick={() => void loadPage({ reset: true })}>
              Retry
            </Button>
          </div>
        )}

        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Reg ID</th>
                <th>Student</th>
                <th>Dept / Programme</th>
                <th className="num">Sem</th>
                <th className="num">Attendance</th>
                <th>Status</th>
                {isSuperAdmin && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={isSuperAdmin ? 7 : 6}>
                      <div className="ck-skeleton" style={{ height: 20, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 7 : 6} style={{ padding: 28 }}>
                    {error
                      ? 'Start the API and PostgreSQL, then select Refresh.'
                      : 'No students matched this filter. Clear filters or import your first student batch.'}
                  </td>
                </tr>
              ) : (
                items.map((s) => {
                  const lowAttendance = s.attendancePercent !== null && s.attendancePercent < 75;
                  return (
                    <tr key={s.id}>
                      <td className="ck-mono-id">
                        <Link
                          href={`/students/${s.id}`}
                          style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}
                        >
                          {s.registrationNumber}
                        </Link>
                      </td>
                      <td>
                        <Link href={`/students/${s.id}`} style={{ fontWeight: 600 }}>
                          {s.fullName}
                        </Link>
                        <div className="ck-meta" style={{ opacity: 0.72 }}>{s.email}</div>
                      </td>
                      <td>
                        <span className="ck-mono-id">{s.departmentCode}</span> · {s.programmeCode}
                      </td>
                      <td className="num">{s.semester}</td>
                      <td className="num">
                        {s.attendancePercent !== null ? (
                          <span className={lowAttendance ? 'ck-badge ck-badge-yellow' : 'ck-badge ck-badge-mint'}>
                            {s.attendancePercent.toFixed(1)}%
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td>
                        <span className="ck-badge">{s.status}</span>
                      </td>
                      {isSuperAdmin && (
                        <td>
                          <Button
                            variant="secondary"
                            disabled={deletingId === s.id}
                            onClick={() => void handleDeleteStudent(s)}
                          >
                            {deletingId === s.id ? 'Deleting…' : 'Delete'}
                          </Button>
                        </td>
                      )}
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
              onClick={() => void loadPage({ reset: false, cursor: nextCursor })}
            >
              {loadingMore ? 'Loading next page…' : 'Load next 25 students'}
            </Button>
          </div>
        )}
      </div>
    </AppShell>
  );
}
