'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type {
  BulkStudentImportResultDto,
  StudentSummaryDto,
} from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { bulkImportStudentsApi, fetchStudents } from '@/lib/api';
import { useAuth } from '@/lib/auth';

const DEPARTMENTS = ['', 'CSE', 'ECE', 'ME', 'MBA', 'BBA'];

const SAMPLE_CSV = [
  'registrationNumber,fullName,email,departmentCode,programmeCode,semester',
  'CKM26-CSE-2001,Ananya Iyer,ananya.iyer@example.edu,CSE,BTECH-CSE,1',
  'CKM26-ECE-2002,Rohan Kulkarni,rohan.kulkarni@example.edu,ECE,BTECH-ECE,3',
].join('\n');

export default function StudentsPage() {
  const { session } = useAuth();
  const isAdmin = session?.portal === 'admin';
  const [items, setItems] = useState<StudentSummaryDto[]>([]);
  const [search, setSearch] = useState('');
  const [department, setDepartment] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Bulk import state
  const [showImport, setShowImport] = useState(false);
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="ck-meta">Showing {items.length} loaded record(s)</span>
            {isAdmin && (
              <Button
                variant={showImport ? 'secondary' : 'primary'}
                onClick={() => setShowImport((prev) => !prev)}
              >
                {showImport ? 'Hide CSV import' : 'Import CSV'}
              </Button>
            )}
          </div>
        </div>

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
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={6}>
                      <div className="ck-skeleton" style={{ height: 20, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 28 }}>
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
