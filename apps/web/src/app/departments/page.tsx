'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import {
  fetchInstitutionOverview,
  fetchStaff,
  postInstitutionJson,
  type CampusView,
  type DepartmentAdminView,
  type HodAdminView,
} from '@/lib/api';

interface SimpleStaffOption {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  departmentCode: string;
}

export default function DepartmentsPage() {
  const [campuses, setCampuses] = useState<CampusView[]>([]);
  const [departments, setDepartments] = useState<DepartmentAdminView[]>([]);
  const [hods, setHods] = useState<HodAdminView[]>([]);
  const [staffOptions, setStaffOptions] = useState<SimpleStaffOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create Department form
  const [deptCode, setDeptCode] = useState('');
  const [deptName, setDeptName] = useState('');
  const [campusId, setCampusId] = useState('');

  // Create / Assign HOD form
  const [hodMode, setHodMode] = useState<'new' | 'promote'>('new');
  const [hodDeptId, setHodDeptId] = useState('');
  const [existingStaffId, setExistingStaffId] = useState('');
  const [hodName, setHodName] = useState('');
  const [hodEmail, setHodEmail] = useState('');
  const [hodDesignation, setHodDesignation] = useState('Head of Department');
  const [hodPassword, setHodPassword] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [instRes, staffRes] = await Promise.all([
      fetchInstitutionOverview(),
      fetchStaff({ limit: 100 }),
    ]);
    if (instRes.ok) {
      setCampuses(instRes.campuses);
      setDepartments(instRes.departments);
      setHods(instRes.hods);
      setCampusId((prev) => prev || instRes.campuses[0]?.id || '');
      setHodDeptId((prev) => prev || instRes.departments[0]?.id || '');
    } else setError(instRes.error);

    if (staffRes.ok) {
      setStaffOptions(
        staffRes.data.data.map((s) => ({
          id: s.id,
          employeeCode: s.employeeCode,
          fullName: s.fullName,
          email: s.email,
          departmentCode: s.departmentCode,
        })),
      );
      setExistingStaffId((prev) => prev || staffRes.data.data[0]?.id || '');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleCreateDepartment(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postInstitutionJson('departments', {
      code: deptCode,
      name: deptName,
      ...(campusId ? { campusId } : {}),
    });
    setSaving(false);
    if (res.ok) {
      setDeptCode('');
      setDeptName('');
      setNotice(`Created department ${res.data.code} — ${res.data.name}.`);
      await load();
      setHodDeptId(res.data.id);
    } else setError(res.error);
  }

  async function handleAssignHod(e: React.FormEvent) {
    e.preventDefault();
    if (!hodDeptId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const payload: Record<string, unknown> = {
      departmentId: hodDeptId,
      designation: hodDesignation,
      ...(hodPassword.trim() ? { password: hodPassword.trim() } : {}),
    };
    if (hodMode === 'promote') {
      payload.existingStaffId = existingStaffId;
    } else {
      payload.fullName = hodName;
      payload.email = hodEmail;
    }
    const res = await postInstitutionJson('hods', payload);
    setSaving(false);
    if (res.ok) {
      setHodName('');
      setHodEmail('');
      setHodPassword('');
      setNotice(
        `HOD assigned to ${res.data.departmentCode}: ${res.data.displayName} (ID: ${res.data.employeeCode} · Card: ${res.data.idCard?.cardNumber}).`,
      );
      await load();
    } else setError(res.error);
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
            marginBottom: 14,
          }}
        >
          <div>
            <div className="ck-label">Institution Admin · Departments, HODs &amp; Auto IDs</div>
            <h1 style={{ margin: '4px 0 0', fontSize: '1.75rem', letterSpacing: '-0.02em' }}>
              Departments &amp; HODs
            </h1>
          </div>
          <Link href="/id-cards" className="ck-btn ck-btn-secondary">
            Open ID Cards
          </Link>
        </div>

        {notice && (
          <div className="ck-notice" style={{ background: 'var(--mint)' }} role="status">
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="ck-notice ck-notice-warn" role="alert">
            <span>{error}</span>
          </div>
        )}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: 16,
            marginBottom: 16,
          }}
        >
          <section className="ck-card ck-card-compact">
            <div className="ck-label">Create Department</div>
            <form onSubmit={(e) => void handleCreateDepartment(e)} style={{ display: 'grid', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="ck-input ck-mono-id"
                  placeholder="Code (e.g. AIML)"
                  value={deptCode}
                  onChange={(e) => setDeptCode(e.target.value)}
                  required
                  minLength={2}
                  style={{ width: 130 }}
                />
                <input
                  className="ck-input"
                  placeholder="Department name"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  required
                  minLength={2}
                  style={{ flex: 1 }}
                />
              </div>
              {campuses.length > 0 && (
                <select
                  className="ck-select"
                  aria-label="Select campus"
                  value={campusId}
                  onChange={(e) => setCampusId(e.target.value)}
                >
                  {campuses.map((c) => (
                    <option key={c.id} value={c.id}>
                      Campus: {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              )}
              <div>
                <Button variant="primary" type="submit" disabled={saving}>
                  {saving ? 'Saving…' : 'Create department'}
                </Button>
              </div>
            </form>
          </section>

          <section className="ck-card ck-card-compact">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div className="ck-label">Create or Assign HOD</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className={hodMode === 'new' ? 'ck-badge ck-badge-mint' : 'ck-badge'}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setHodMode('new')}
                >
                  New HOD
                </button>
                <button
                  type="button"
                  className={hodMode === 'promote' ? 'ck-badge ck-badge-mint' : 'ck-badge'}
                  style={{ cursor: 'pointer' }}
                  onClick={() => setHodMode('promote')}
                >
                  Promote Staff
                </button>
              </div>
            </div>
            <form onSubmit={(e) => void handleAssignHod(e)} style={{ display: 'grid', gap: 8 }}>
              <select
                className="ck-select"
                aria-label="Select department for HOD"
                value={hodDeptId}
                onChange={(e) => setHodDeptId(e.target.value)}
                required
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>

              {hodMode === 'new' ? (
                <>
                  <input
                    className="ck-input"
                    placeholder="HOD full name"
                    value={hodName}
                    onChange={(e) => setHodName(e.target.value)}
                    required
                  />
                  <input
                    className="ck-input"
                    type="email"
                    placeholder="HOD institutional email"
                    value={hodEmail}
                    onChange={(e) => setHodEmail(e.target.value)}
                    required
                  />
                </>
              ) : (
                <select
                  className="ck-select"
                  aria-label="Select existing staff member"
                  value={existingStaffId}
                  onChange={(e) => setExistingStaffId(e.target.value)}
                  required
                >
                  {staffOptions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.employeeCode} · {s.departmentCode})
                    </option>
                  ))}
                </select>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  className="ck-input"
                  placeholder="Designation"
                  value={hodDesignation}
                  onChange={(e) => setHodDesignation(e.target.value)}
                  style={{ flex: 1 }}
                />
                <input
                  className="ck-input"
                  type="password"
                  placeholder="Login password (optional)"
                  value={hodPassword}
                  onChange={(e) => setHodPassword(e.target.value)}
                  minLength={6}
                  style={{ flex: 1 }}
                />
              </div>
              <span className="ck-meta" style={{ fontSize: '0.75rem', opacity: 0.72 }}>
                Automatically allots sequential HOD ID (<span className="ck-mono-id">HOD26-DEPT-0001</span>) and issues a printable Digital ID Card.
              </span>
              <div>
                <Button variant="primary" type="submit" disabled={saving || departments.length === 0}>
                  {saving ? 'Assigning…' : hodMode === 'new' ? 'Create HOD & issue ID card' : 'Promote to HOD & issue ID card'}
                </Button>
              </div>
            </form>
          </section>
        </div>

        <section className="ck-card ck-card-compact" style={{ marginBottom: 16 }}>
          <div className="ck-label">Departments ({departments.length})</div>
          {loading ? (
            <div className="ck-skeleton" style={{ height: 120, width: '100%' }} />
          ) : (
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Department</th>
                    <th>Campus</th>
                    <th>Assigned HOD</th>
                    <th>Students</th>
                    <th>Faculty</th>
                  </tr>
                </thead>
                <tbody>
                  {departments.map((d) => (
                    <tr key={d.id}>
                      <td className="ck-mono-id" style={{ fontWeight: 700 }}>{d.code}</td>
                      <td>{d.name}</td>
                      <td className="ck-mono-id">{d.campusCode}</td>
                      <td>
                        {d.hod ? (
                          <div>
                            <div style={{ fontWeight: 600 }}>{d.hod.displayName}</div>
                            <div className="ck-mono-id" style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                              {d.hod.email}
                            </div>
                          </div>
                        ) : (
                          <span className="ck-badge ck-badge-yellow">Unassigned</span>
                        )}
                      </td>
                      <td className="ck-mono-id">{d.studentCount}</td>
                      <td className="ck-mono-id">{d.staffCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="ck-card ck-card-compact">
          <div className="ck-label">Active HOD Accounts ({hods.length})</div>
          {hods.length === 0 ? (
            <p className="ck-card-context" style={{ margin: 0 }}>
              No HODs assigned yet. Use the form above to create or promote one.
            </p>
          ) : (
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>ID Code</th>
                    <th>Name</th>
                    <th>Department</th>
                    <th>Email</th>
                  </tr>
                </thead>
                <tbody>
                  {hods.map((h) => (
                    <tr key={`${h.userId}-${h.departmentId}`}>
                      <td className="ck-mono-id" style={{ fontWeight: 600 }}>{h.employeeCode ?? '—'}</td>
                      <td>{h.displayName}</td>
                      <td><span className="ck-badge ck-badge-mint">{h.departmentCode}</span></td>
                      <td className="ck-mono-id">{h.email}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
