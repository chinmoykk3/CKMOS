'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import {
  deleteCourseApi,
  deleteDegreeApi,
  deleteDepartmentApi,
  fetchCourses,
  fetchDegrees,
  fetchInstitutionOverview,
  fetchStaff,
  postInstitutionJson,
  unassignHodApi,
  updateCourseApi,
  updateDegreeApi,
  updateDepartmentApi,
  type CampusView,
  type CourseAdminView,
  type DegreeAdminView,
  type DepartmentAdminView,
  type HodAdminView,
} from '@/lib/api';

const DEGREE_PRESETS = [
  { short: 'B.Tech', prefix: 'BTECH', name: 'Bachelor of Technology', years: 4 },
  { short: 'M.Tech', prefix: 'MTECH', name: 'Master of Technology', years: 2 },
  { short: 'BCA', prefix: 'BCA', name: 'Bachelor of Computer Applications', years: 3 },
  { short: 'MCA', prefix: 'MCA', name: 'Master of Computer Applications', years: 2 },
  { short: 'BBA', prefix: 'BBA', name: 'Bachelor of Business Administration', years: 3 },
  { short: 'MBA', prefix: 'MBA', name: 'Master of Business Administration', years: 2 },
  { short: 'B.Sc', prefix: 'BSC', name: 'Bachelor of Science', years: 3 },
  { short: 'M.Sc', prefix: 'MSC', name: 'Master of Science', years: 2 },
  { short: 'B.Com', prefix: 'BCOM', name: 'Bachelor of Commerce', years: 3 },
  { short: 'Ph.D', prefix: 'PHD', name: 'Doctor of Philosophy', years: 3 },
] as const;

interface SimpleStaffOption {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  departmentCode: string;
}

export default function DepartmentsPage() {
  const { confirm } = useFeedback();
  const [campuses, setCampuses] = useState<CampusView[]>([]);
  const [departments, setDepartments] = useState<DepartmentAdminView[]>([]);
  const [degrees, setDegrees] = useState<DegreeAdminView[]>([]);
  const [courses, setCourses] = useState<CourseAdminView[]>([]);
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

  // Inline edit state for Department & Degree
  const [editingDept, setEditingDept] = useState<DepartmentAdminView | null>(null);
  const [editDeptName, setEditDeptName] = useState('');
  const [editingDegree, setEditingDegree] = useState<DegreeAdminView | null>(null);
  const [editDegName, setEditDegName] = useState('');
  const [editDegYears, setEditDegYears] = useState('4');
  const [editingCourse, setEditingCourse] = useState<CourseAdminView | null>(null);
  const [editCourseTitle, setEditCourseTitle] = useState('');
  const [editCourseCredits, setEditCourseCredits] = useState('4');
  const [editCourseSemester, setEditCourseSemester] = useState('1');

  // Create Degree form
  const [degDeptId, setDegDeptId] = useState('');
  const [degCode, setDegCode] = useState('');
  const [degName, setDegName] = useState('');
  const [degYears, setDegYears] = useState('4');

  // Create Course / Subject form
  const [courseProgId, setCourseProgId] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [courseCredits, setCourseCredits] = useState('4');
  const [courseSemester, setCourseSemester] = useState('1');
  const [courseSection, setCourseSection] = useState('A');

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
    const [instRes, degRes, courseRes, staffRes] = await Promise.all([
      fetchInstitutionOverview(),
      fetchDegrees(),
      fetchCourses(),
      fetchStaff({ limit: 100 }),
    ]);
    if (instRes.ok) {
      setCampuses(instRes.campuses);
      setDepartments(instRes.departments);
      setHods(instRes.hods);
      setCampusId((prev) => prev || instRes.campuses[0]?.id || '');
      setHodDeptId((prev) => prev || instRes.departments[0]?.id || '');
      setDegDeptId((prev) => prev || instRes.departments[0]?.id || '');
    } else setError(instRes.error);

    if (degRes.ok) {
      setDegrees(degRes.data);
      setCourseProgId((prev) => prev || degRes.data[0]?.id || '');
    }
    if (courseRes.ok) setCourses(courseRes.data);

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
      setDegDeptId(res.data.id);
    } else setError(res.error);
  }

  function applyDegreePreset(preset: (typeof DEGREE_PRESETS)[number]) {
    const deptCodeStr = departments.find((d) => d.id === degDeptId)?.code ?? '';
    setDegCode(deptCodeStr ? `${preset.prefix}-${deptCodeStr}` : preset.prefix);
    setDegName(deptCodeStr ? `${preset.name} (${deptCodeStr})` : preset.name);
    setDegYears(String(preset.years));
  }

  async function handleCreateDegree(e: React.FormEvent) {
    e.preventDefault();
    if (!degDeptId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postInstitutionJson('degrees', {
      departmentId: degDeptId,
      code: degCode,
      name: degName,
      durationYrs: Math.min(8, Math.max(1, Number(degYears) || 4)),
    });
    setSaving(false);
    if (res.ok) {
      setDegCode('');
      setDegName('');
      setNotice(`Added degree ${res.data.code} — ${res.data.name} (${res.data.durationYrs} yrs). Now selectable when enrolling students.`);
      await load();
    } else setError(res.error);
  }

  async function handleSaveDeptEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDept) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await updateDepartmentApi(editingDept.id, { name: editDeptName.trim() });
    setSaving(false);
    if (res.ok) {
      setNotice(`Updated department ${res.data.code} → "${res.data.name}".`);
      setEditingDept(null);
      await load();
    } else setError(res.error);
  }

  async function handleDeleteDepartment(d: DepartmentAdminView) {
    const confirmed = await confirm({
      eyebrow: 'Admin · Delete Department',
      title: `Delete department ${d.code}?`,
      detail: `${d.code} · ${d.name}`,
      message: 'Unused departments can be safely removed. Departments linked to students, staff, or degrees are automatically protected.',
      confirmLabel: 'Delete department',
      cancelLabel: 'Keep department',
      tone: 'danger',
    });
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await deleteDepartmentApi(d.id);
    setSaving(false);
    if (res.ok) {
      setNotice(`Deleted unused department ${d.code}.`);
      await load();
    } else setError(res.error);
  }

  async function handleUnassignHod(h: HodAdminView) {
    const confirmed = await confirm({
      eyebrow: 'Admin · Unassign HOD',
      title: `Remove HOD role from ${h.displayName}?`,
      detail: `${h.departmentCode} · ${h.email}`,
      message: 'Their department-scoped HOD permissions will be removed, while their StaffProfile and faculty access remain intact.',
      confirmLabel: 'Unassign HOD',
      cancelLabel: 'Keep HOD',
      tone: 'danger',
    });
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await unassignHodApi(h.userId, h.departmentId);
    setSaving(false);
    if (res.ok) {
      setNotice(`Removed ${h.displayName} as HOD of ${h.departmentCode}.`);
      await load();
    } else setError(res.error);
  }

  async function handleSaveDegreeEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDegree) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await updateDegreeApi(editingDegree.id, {
      name: editDegName.trim(),
      durationYrs: Math.min(8, Math.max(1, Number(editDegYears) || editingDegree.durationYrs)),
    });
    setSaving(false);
    if (res.ok) {
      setNotice(`Updated degree ${res.data.code} → "${res.data.name}" (${res.data.durationYrs} yrs).`);
      setEditingDegree(null);
      await load();
    } else setError(res.error);
  }

  async function handleDeleteDegree(id: string, code: string) {
    const confirmed = await confirm({
      eyebrow: 'Admin · Delete Degree',
      title: `Remove degree ${code}?`,
      detail: code,
      message: 'Unused degrees can be safely removed. Degrees linked to students or courses are automatically protected.',
      confirmLabel: 'Remove degree',
      cancelLabel: 'Keep degree',
      tone: 'danger',
    });
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await deleteDegreeApi(id);
    setSaving(false);
    if (res.ok) {
      setNotice(`Removed unused degree ${code}.`);
      await load();
    } else setError(res.error);
  }

  async function handleCreateCourse(e: React.FormEvent) {
    e.preventDefault();
    if (!courseProgId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await postInstitutionJson('courses', {
      programmeId: courseProgId,
      code: courseCode,
      title: courseTitle,
      credits: Math.max(0.5, Number(courseCredits) || 4),
      semester: Math.min(12, Math.max(1, Number(courseSemester) || 1)),
      sectionCode: courseSection.trim() || 'A',
      createOffering: true,
    });
    setSaving(false);
    if (res.ok) {
      setCourseCode('');
      setCourseTitle('');
      setNotice(`Added subject ${res.data.code} — ${res.data.title} (active offering ready for faculty & attendance).`);
      await load();
    } else setError(res.error);
  }

  async function handleSaveCourseEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingCourse) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await updateCourseApi(editingCourse.id, {
      title: editCourseTitle.trim(),
      credits: Math.max(0.5, Number(editCourseCredits) || editingCourse.credits),
      semester: Math.min(12, Math.max(1, Number(editCourseSemester) || editingCourse.semester)),
    });
    setSaving(false);
    if (res.ok) {
      setNotice(`Updated subject ${res.data.code} → "${res.data.title}" (Sem ${res.data.semester} · ${res.data.credits} cr).`);
      setEditingCourse(null);
      await load();
    } else setError(res.error);
  }

  async function handleDeleteCourse(id: string, code: string) {
    const confirmed = await confirm({
      eyebrow: 'Admin · Delete Subject',
      title: `Remove subject ${code}?`,
      detail: code,
      message: 'Unused subjects can be safely removed. Subjects with attendance sessions or exams are automatically protected.',
      confirmLabel: 'Remove subject',
      cancelLabel: 'Keep subject',
      tone: 'danger',
    });
    if (!confirmed) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await deleteCourseApi(id);
    setSaving(false);
    if (res.ok) {
      setNotice(`Removed unused subject ${code}.`);
      await load();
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
              Departments, Degrees &amp; HODs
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
          <div className="ck-label">Add Degree / Programme</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {DEGREE_PRESETS.map((preset) => (
              <button
                key={preset.short}
                type="button"
                className="ck-badge"
                style={{ cursor: 'pointer', background: 'var(--ivory)' }}
                onClick={() => applyDegreePreset(preset)}
              >
                + {preset.short}
              </button>
            ))}
          </div>
          <form onSubmit={(e) => void handleCreateDegree(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="ck-select"
              aria-label="Degree department"
              value={degDeptId}
              onChange={(e) => setDegDeptId(e.target.value)}
              required
            >
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} — {d.name}
                </option>
              ))}
            </select>
            <input
              className="ck-input ck-mono-id"
              placeholder="Code (e.g. BCA-CA)"
              value={degCode}
              onChange={(e) => setDegCode(e.target.value)}
              required
              minLength={2}
              style={{ width: 150 }}
            />
            <input
              className="ck-input"
              placeholder="Degree full name"
              value={degName}
              onChange={(e) => setDegName(e.target.value)}
              required
              minLength={2}
              style={{ flex: 1, minWidth: 220 }}
            />
            <input
              className="ck-input ck-mono-id"
              type="number"
              min={1}
              max={8}
              aria-label="Duration in years"
              value={degYears}
              onChange={(e) => setDegYears(e.target.value)}
              style={{ width: 78 }}
              title="Duration in years"
            />
            <span className="ck-meta" style={{ fontSize: '0.75rem' }}>yrs</span>
            <Button variant="primary" type="submit" disabled={saving || departments.length === 0}>
              {saving ? 'Adding…' : 'Add degree'}
            </Button>
          </form>
        </section>

        <section className="ck-card ck-card-compact" style={{ marginBottom: 16 }}>
          <div className="ck-label">Degrees / Programmes ({degrees.length})</div>
          {editingDegree && (
            <form
              onSubmit={(e) => void handleSaveDegreeEdit(e)}
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}
            >
              <span className="ck-badge ck-badge-mint">{editingDegree.code}</span>
              <input
                className="ck-input"
                aria-label="Edit degree name"
                value={editDegName}
                onChange={(e) => setEditDegName(e.target.value)}
                required
                minLength={2}
                style={{ flex: 1, minWidth: 220 }}
              />
              <input
                className="ck-input ck-mono-id"
                type="number"
                min={1}
                max={8}
                aria-label="Edit degree duration"
                value={editDegYears}
                onChange={(e) => setEditDegYears(e.target.value)}
                style={{ width: 78 }}
              />
              <Button variant="primary" type="submit" disabled={saving}>
                Save
              </Button>
              <Button variant="secondary" type="button" onClick={() => setEditingDegree(null)}>
                Cancel
              </Button>
            </form>
          )}
          {degrees.length === 0 ? (
            <p className="ck-card-context" style={{ margin: 0 }}>
              No degrees added yet. Click any preset chip above (e.g. + B.Tech, + BCA, + MBA) to add one quickly.
            </p>
          ) : (
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Degree Name</th>
                    <th>Department</th>
                    <th>Duration</th>
                    <th>Students</th>
                    <th>Courses</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {degrees.map((deg) => (
                    <tr key={deg.id}>
                      <td className="ck-mono-id" style={{ fontWeight: 700 }}>{deg.code}</td>
                      <td>{deg.name}</td>
                      <td><span className="ck-badge ck-badge-mint">{deg.departmentCode}</span></td>
                      <td className="ck-mono-id">{deg.durationYrs} yrs ({deg.durationYrs * 2} sem)</td>
                      <td className="ck-mono-id">{deg.studentCount}</td>
                      <td className="ck-mono-id">{deg.courseCount}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <Button
                            variant="secondary"
                            onClick={() => {
                              setEditingDegree(deg);
                              setEditDegName(deg.name);
                              setEditDegYears(String(deg.durationYrs));
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={saving || deg.studentCount > 0 || deg.courseCount > 0}
                            onClick={() => void handleDeleteDegree(deg.id, deg.code)}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="ck-card ck-card-compact" style={{ marginBottom: 16 }}>
          <div className="ck-label">Add Course / Subject (Auto-creates Active Offering)</div>
          <form onSubmit={(e) => void handleCreateCourse(e)} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select
              className="ck-select"
              aria-label="Course degree"
              value={courseProgId}
              onChange={(e) => setCourseProgId(e.target.value)}
              required
            >
              {degrees.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.code} ({d.departmentCode})
                </option>
              ))}
            </select>
            <input
              className="ck-input ck-mono-id"
              placeholder="Code (e.g. CS301)"
              value={courseCode}
              onChange={(e) => setCourseCode(e.target.value)}
              required
              style={{ width: 130 }}
            />
            <input
              className="ck-input"
              placeholder="Subject title"
              value={courseTitle}
              onChange={(e) => setCourseTitle(e.target.value)}
              required
              style={{ flex: 1, minWidth: 200 }}
            />
            <input
              className="ck-input ck-mono-id"
              type="number"
              step="0.5"
              min={0.5}
              max={12}
              aria-label="Credits"
              value={courseCredits}
              onChange={(e) => setCourseCredits(e.target.value)}
              style={{ width: 70 }}
              title="Credits"
            />
            <span className="ck-meta" style={{ fontSize: '0.72rem' }}>cr</span>
            <input
              className="ck-input ck-mono-id"
              type="number"
              min={1}
              max={12}
              aria-label="Semester"
              value={courseSemester}
              onChange={(e) => setCourseSemester(e.target.value)}
              style={{ width: 64 }}
              title="Semester"
            />
            <span className="ck-meta" style={{ fontSize: '0.72rem' }}>sem</span>
            <input
              className="ck-input ck-mono-id"
              placeholder="Sec"
              value={courseSection}
              onChange={(e) => setCourseSection(e.target.value)}
              style={{ width: 64 }}
              title="Section"
            />
            <Button variant="primary" type="submit" disabled={saving || degrees.length === 0}>
              {saving ? 'Adding…' : 'Add subject'}
            </Button>
          </form>
        </section>

        <section className="ck-card ck-card-compact" style={{ marginBottom: 16 }}>
          <div className="ck-label">Courses / Subjects ({courses.length})</div>
          {editingCourse && (
            <form
              onSubmit={(e) => void handleSaveCourseEdit(e)}
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}
            >
              <span className="ck-badge ck-badge-mint">{editingCourse.code}</span>
              <input
                className="ck-input"
                aria-label="Edit subject title"
                value={editCourseTitle}
                onChange={(e) => setEditCourseTitle(e.target.value)}
                required
                minLength={2}
                style={{ flex: 1, minWidth: 200 }}
              />
              <input
                className="ck-input ck-mono-id"
                type="number"
                step="0.5"
                min={0.5}
                max={12}
                aria-label="Edit subject credits"
                value={editCourseCredits}
                onChange={(e) => setEditCourseCredits(e.target.value)}
                style={{ width: 72 }}
              />
              <span className="ck-meta" style={{ fontSize: '0.72rem' }}>cr</span>
              <input
                className="ck-input ck-mono-id"
                type="number"
                min={1}
                max={12}
                aria-label="Edit subject semester"
                value={editCourseSemester}
                onChange={(e) => setEditCourseSemester(e.target.value)}
                style={{ width: 66 }}
              />
              <span className="ck-meta" style={{ fontSize: '0.72rem' }}>sem</span>
              <Button variant="primary" type="submit" disabled={saving}>
                Save
              </Button>
              <Button variant="secondary" type="button" onClick={() => setEditingCourse(null)}>
                Cancel
              </Button>
            </form>
          )}
          {courses.length === 0 ? (
            <p className="ck-card-context" style={{ margin: 0 }}>No courses added yet.</p>
          ) : (
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Subject</th>
                    <th>Degree</th>
                    <th>Dept</th>
                    <th>Sem / Credits</th>
                    <th>Offerings</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {courses.map((c) => (
                    <tr key={c.id}>
                      <td className="ck-mono-id" style={{ fontWeight: 700 }}>{c.code}</td>
                      <td>{c.title}</td>
                      <td className="ck-mono-id">{c.programmeCode}</td>
                      <td><span className="ck-badge ck-badge-mint">{c.departmentCode}</span></td>
                      <td className="ck-mono-id">Sem {c.semester} · {c.credits} cr</td>
                      <td className="ck-mono-id">{c.offeringCount}</td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <Button
                            variant="secondary"
                            onClick={() => {
                              setEditingCourse(c);
                              setEditCourseTitle(c.title);
                              setEditCourseCredits(String(c.credits));
                              setEditCourseSemester(String(c.semester));
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={saving}
                            onClick={() => void handleDeleteCourse(c.id, c.code)}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="ck-card ck-card-compact" style={{ marginBottom: 16 }}>
          <div className="ck-label">Departments ({departments.length})</div>
          {editingDept && (
            <form
              onSubmit={(e) => void handleSaveDeptEdit(e)}
              style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}
            >
              <span className="ck-badge ck-badge-mint">{editingDept.code}</span>
              <input
                className="ck-input"
                aria-label="Edit department name"
                value={editDeptName}
                onChange={(e) => setEditDeptName(e.target.value)}
                required
                minLength={2}
                style={{ flex: 1, minWidth: 220 }}
              />
              <Button variant="primary" type="submit" disabled={saving}>
                Save
              </Button>
              <Button variant="secondary" type="button" onClick={() => setEditingDept(null)}>
                Cancel
              </Button>
            </form>
          )}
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
                    <th>Action</th>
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
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <Button
                            variant="secondary"
                            onClick={() => {
                              setEditingDept(d);
                              setEditDeptName(d.name);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={saving || d.studentCount > 0 || d.staffCount > 0 || d.programmeCount > 0}
                            onClick={() => void handleDeleteDepartment(d)}
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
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
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {hods.map((h) => (
                    <tr key={`${h.userId}-${h.departmentId}`}>
                      <td className="ck-mono-id" style={{ fontWeight: 600 }}>{h.employeeCode ?? '—'}</td>
                      <td>{h.displayName}</td>
                      <td><span className="ck-badge ck-badge-mint">{h.departmentCode}</span></td>
                      <td className="ck-mono-id">{h.email}</td>
                      <td>
                        <Button
                          variant="secondary"
                          disabled={saving}
                          onClick={() => void handleUnassignHod(h)}
                        >
                          Unassign
                        </Button>
                      </td>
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
