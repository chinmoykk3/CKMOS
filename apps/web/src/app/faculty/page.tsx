'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type {
  CourseOfferingDto,
  DepartmentDto,
  ExamDto,
  StaffProfileDto,
} from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { StatCard } from '@/components/StatCard';
import {
  createStaffApi,
  fetchCourseOfferings,
  fetchDepartments,
  fetchExams,
  fetchStaff,
} from '@/lib/api';

export default function FacultyPage() {
  const [staff, setStaff] = useState<StaffProfileDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [offerings, setOfferings] = useState<CourseOfferingDto[]>([]);
  const [exams, setExams] = useState<ExamDto[]>([]);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Add teacher form
  const [showAdd, setShowAdd] = useState(false);
  const [employeeCode, setEmployeeCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [designation, setDesignation] = useState('Assistant Professor');
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [staffRes, deptRes, offRes, examRes] = await Promise.all([
      fetchStaff({ search: search.trim() || undefined, department: deptFilter || undefined, limit: 50 }),
      fetchDepartments(),
      fetchCourseOfferings(),
      fetchExams(),
    ]);

    if (staffRes.ok) {
      setStaff(staffRes.data.data);
    } else {
      setError(staffRes.error);
      setStaff([]);
    }
    if (deptRes.ok) {
      setDepartments(deptRes.data);
      setDepartmentId((prev) => prev || deptRes.data[0]?.id || '');
    }
    if (offRes.ok) setOfferings(offRes.data);
    if (examRes.ok) setExams(examRes.data);
    setLoading(false);
  }, [search, deptFilter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAll();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadAll]);

  async function handleAddStaff(e: React.FormEvent) {
    e.preventDefault();
    if (!employeeCode.trim() || !fullName.trim() || !email.trim() || !departmentId) {
      setError('Fill in employee code, full name, email, and department.');
      return;
    }
    setSaving(true);
    setError(null);
    setFeedback(null);
    const res = await createStaffApi({
      employeeCode: employeeCode.trim(),
      fullName: fullName.trim(),
      email: email.trim(),
      departmentId,
      designation: designation.trim(),
    });
    if (res.ok) {
      setFeedback(`Added faculty member "${res.data.fullName}" (${res.data.employeeCode}).`);
      setEmployeeCode('');
      setFullName('');
      setEmail('');
      setShowAdd(false);
      await loadAll();
    } else {
      setError(res.error);
    }
    setSaving(false);
  }

  const pendingExams = exams.filter((e) => e.status === 'DRAFT' || e.status === 'SUBMITTED').length;

  return (
    <AppShell>
      <div className="ck-bento-wrap">
        <div className="ck-hero-header">
          <div className="ck-hero-meta">
            <span className="ck-label">Faculty Workspace · Teaching &amp; Advising</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <Link href="/attendance" className="ck-btn ck-btn-primary">
                Submit attendance
              </Link>
              <Link href="/examinations" className="ck-btn ck-btn-secondary">
                Enter marks
              </Link>
            </div>
          </div>
          <h1 className="ck-headline" style={{ margin: 0 }}>
            Your teaching day at a glance.
          </h1>
        </div>

        <div className="ck-bento" style={{ marginBottom: 22 }}>
          <StatCard
            className="col-4"
            variant="dark"
            label="Active Faculty"
            value={loading ? '—' : String(staff.length)}
            context="Teachers and advisors across departments."
          />
          <StatCard
            className="col-4"
            variant="mint"
            label="Course Offerings"
            value={loading ? '—' : String(offerings.length)}
            context="Active sections ready for batch attendance."
          />
          <StatCard
            className="col-4"
            variant={pendingExams > 0 ? 'yellow' : 'white'}
            label="Pending Exams"
            value={loading ? '—' : String(pendingExams)}
            context="Exams in DRAFT or SUBMITTED state needing action."
          />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 20 }}>
          <Link href="/attendance" className="ck-btn ck-btn-secondary">
            Mark class batch
          </Link>
          <Link href="/examinations" className="ck-btn ck-btn-secondary">
            Manage marks &amp; results
          </Link>
          <Link href="/notifications" className="ck-btn ck-btn-secondary">
            Publish class notice
          </Link>
          <Link href="/students" className="ck-btn ck-btn-secondary">
            Advisee watchlist
          </Link>
          <Button variant="primary" onClick={() => setShowAdd((prev) => !prev)}>
            {showAdd ? 'Cancel' : 'Add faculty member'}
          </Button>
        </div>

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

        {showAdd && (
          <form onSubmit={handleAddStaff} className="ck-card ck-card-compact" style={{ marginBottom: 18 }}>
            <div className="ck-label">Add Teacher / Faculty Profile</div>
            <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
              <input
                type="text"
                className="ck-input"
                placeholder="Employee code (e.g. FAC-CSE-099)"
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
              />
              <input
                type="text"
                className="ck-input"
                placeholder="Full name (e.g. Dr. Riya Nair)"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
              <input
                type="email"
                className="ck-input"
                placeholder="faculty@college.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <select
                className="ck-select"
                aria-label="Department"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                className="ck-input"
                placeholder="Designation"
                value={designation}
                onChange={(e) => setDesignation(e.target.value)}
              />
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save faculty'}
              </Button>
            </div>
          </form>
        )}

        <div className="ck-label" style={{ marginBottom: 8 }}>Active Course Offerings</div>
        <div className="ck-table-wrap" style={{ marginBottom: 22 }}>
          <table className="ck-table">
            <thead>
              <tr>
                <th>Course</th>
                <th>Title</th>
                <th>Section</th>
                <th>Term</th>
                <th className="num">Capacity</th>
                <th>Quick Action</th>
              </tr>
            </thead>
            <tbody>
              {offerings.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 20 }}>
                    No course offerings found yet.
                  </td>
                </tr>
              ) : (
                offerings.map((o) => (
                  <tr key={o.id}>
                    <td className="ck-mono-id">{o.courseCode}</td>
                    <td style={{ fontWeight: 600 }}>{o.courseTitle}</td>
                    <td className="ck-mono-id">{o.sectionCode}</td>
                    <td className="ck-mono-id">{o.termCode}</td>
                    <td className="num">{o.capacity}</td>
                    <td>
                      <Link href="/attendance" className="ck-btn ck-btn-secondary">
                        Take attendance
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 10 }}>
          <div className="ck-label">Faculty &amp; Staff Directory</div>
          <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
            <input
              type="search"
              className="ck-input"
              placeholder="Search name, code, or role…"
              aria-label="Search faculty"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="ck-select"
              aria-label="Filter faculty by department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
            >
              <option value="">All departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.code}>
                  {d.code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Emp Code</th>
                <th>Faculty Member</th>
                <th>Department</th>
                <th>Designation</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={5}>
                      <div className="ck-skeleton" style={{ height: 20, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : staff.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 24 }}>
                    No faculty records matched. Run <span className="ck-mono-id">pnpm db:seed</span> or add your first teacher above.
                  </td>
                </tr>
              ) : (
                staff.map((member) => (
                  <tr key={member.id}>
                    <td className="ck-mono-id">{member.employeeCode}</td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{member.fullName}</div>
                      <div className="ck-meta" style={{ opacity: 0.72 }}>{member.email}</div>
                    </td>
                    <td className="ck-mono-id">{member.departmentCode}</td>
                    <td>{member.designation}</td>
                    <td>
                      <span className={member.isActive ? 'ck-badge ck-badge-mint' : 'ck-badge'}>
                        {member.isActive ? 'ACTIVE' : 'INACTIVE'}
                      </span>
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
