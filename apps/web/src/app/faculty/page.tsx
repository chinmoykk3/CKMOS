'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type {
  CourseOfferingDto,
  DepartmentDto,
  ExamDto,
  LeaveRequestDto,
  StaffProfileDto,
  TimetableSlotDto,
} from '@ckmos/shared-types';
import { AppShell } from '@/components/AppShell';
import { Button } from '@/components/Button';
import { FacultyAssignmentsCard } from '@/components/FacultyAssignmentsCard';
import { useFeedback } from '@/components/FeedbackProvider';
import { StatCard } from '@/components/StatCard';
import { TimetableGeneratorCard } from '@/components/TimetableGeneratorCard';
import {
  createLeaveRequestApi,
  createStaffApi,
  createTimetableSlotApi,
  deleteStaffApi,
  deleteTimetableSlotApi,
  fetchCourseOfferings,
  fetchDepartments,
  fetchExams,
  fetchLeaveRequests,
  fetchStaff,
  fetchTimetable,
  updateStaffApi,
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

export default function FacultyPage() {
  const { session } = useAuth();
  const { confirm } = useFeedback();
  const isAdmin = session?.portal === 'admin';
  const isSuperAdmin = Boolean(isAdmin && session?.user.roles?.includes('SUPER_ADMIN'));
  const isHod =
    !isAdmin &&
    Boolean(session?.user.isHod || session?.user.roles?.includes('HOD'));
  const canManageAssignments = isAdmin || isHod;
  const [deletingStaffId, setDeletingStaffId] = useState<string | null>(null);
  const [editingStaff, setEditingStaff] = useState<StaffProfileDto | null>(null);
  const [editStaffName, setEditStaffName] = useState('');
  const [editStaffEmail, setEditStaffEmail] = useState('');
  const [editStaffDesignation, setEditStaffDesignation] = useState('');
  const [savingStaffEdit, setSavingStaffEdit] = useState(false);
  const [staff, setStaff] = useState<StaffProfileDto[]>([]);
  const [departments, setDepartments] = useState<DepartmentDto[]>([]);
  const [offerings, setOfferings] = useState<CourseOfferingDto[]>([]);
  const [exams, setExams] = useState<ExamDto[]>([]);
  const [timetable, setTimetable] = useState<TimetableSlotDto[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestDto[]>([]);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Leave request form
  const [leaveStaffId, setLeaveStaffId] = useState('');
  const [leaveStart, setLeaveStart] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveEnd, setLeaveEnd] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveReason, setLeaveReason] = useState('');
  const [submittingLeave, setSubmittingLeave] = useState(false);

  // Add teacher form
  const [showAdd, setShowAdd] = useState(false);
  const [autoAllotId, setAutoAllotId] = useState(true);
  const [employeeCode, setEmployeeCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [designation, setDesignation] = useState('Assistant Professor');
  const [saving, setSaving] = useState(false);

  // Timetable scheduler state (Admin / HOD)
  const [ttOfferingId, setTtOfferingId] = useState('');
  const [ttDay, setTtDay] = useState('1');
  const [ttStart, setTtStart] = useState('09:00');
  const [ttEnd, setTtEnd] = useState('10:00');
  const [ttRoom, setTtRoom] = useState('B-201');
  const [ttFacultyName, setTtFacultyName] = useState('');
  const [savingSlot, setSavingSlot] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [staffRes, deptRes, offRes, examRes, ttRes, leaveRes] = await Promise.all([
      fetchStaff({ search: search.trim() || undefined, department: deptFilter || undefined, limit: 50 }),
      fetchDepartments(),
      fetchCourseOfferings(),
      fetchExams(),
      fetchTimetable(),
      fetchLeaveRequests(),
    ]);

    if (staffRes.ok) {
      setStaff(staffRes.data.data);
      setLeaveStaffId((prev) => prev || staffRes.data.data[0]?.id || '');
      setTtFacultyName((prev) => prev || staffRes.data.data[0]?.fullName || '');
    } else {
      setError(staffRes.error);
      setStaff([]);
    }
    if (deptRes.ok) {
      setDepartments(deptRes.data);
      setDepartmentId((prev) => prev || deptRes.data[0]?.id || '');
    }
    if (offRes.ok) {
      setOfferings(offRes.data);
      setTtOfferingId((prev) => prev || offRes.data[0]?.id || '');
    }
    if (examRes.ok) setExams(examRes.data);
    if (ttRes.ok) setTimetable(ttRes.data);
    if (leaveRes.ok) setLeaveRequests(leaveRes.data);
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
    if ((!autoAllotId && !employeeCode.trim()) || !fullName.trim() || !email.trim() || !departmentId) {
      setError('Fill in full name, email, and department (plus employee code if manual ID is selected).');
      return;
    }
    setSaving(true);
    setError(null);
    setFeedback(null);
    const res = await createStaffApi({
      ...(autoAllotId ? {} : { employeeCode: employeeCode.trim() }),
      fullName: fullName.trim(),
      email: email.trim(),
      departmentId,
      designation: designation.trim(),
    });
    if (res.ok) {
      setFeedback(
        `Added faculty member "${res.data.fullName}" (Auto-ID: ${res.data.employeeCode}). A printable ID card has been issued under ID Cards.`,
      );
      setEmployeeCode('');
      setFullName('');
      setEmail('');
      setAutoAllotId(true);
      setShowAdd(false);
      await loadAll();
    } else {
      setError(res.error);
    }
    setSaving(false);
  }

  async function handleSaveStaffEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStaff || !isSuperAdmin) return;
    setSavingStaffEdit(true);
    setError(null);
    setFeedback(null);
    const res = await updateStaffApi(editingStaff.id, {
      fullName: editStaffName.trim(),
      email: editStaffEmail.trim(),
      designation: editStaffDesignation.trim(),
    });
    setSavingStaffEdit(false);
    if (res.ok) {
      setFeedback(`Updated faculty member "${res.data.fullName}" (${res.data.designation}).`);
      setEditingStaff(null);
      await loadAll();
    } else {
      setError(res.error);
    }
  }

  async function handleToggleStaffActive(member: StaffProfileDto) {
    if (!isSuperAdmin) return;
    if (member.isActive) {
      const confirmed = await confirm({
        eyebrow: 'Admin · Deactivate Faculty',
        title: `Deactivate ${member.fullName}?`,
        detail: `${member.employeeCode} · ${member.departmentCode}`,
        message: 'Their payroll, leave, and audit history remain safely preserved. You can reactivate them anytime.',
        confirmLabel: 'Deactivate',
        cancelLabel: 'Keep active',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    setDeletingStaffId(member.id);
    setError(null);
    setFeedback(null);
    const res = await updateStaffApi(member.id, { isActive: !member.isActive });
    setDeletingStaffId(null);
    if (res.ok) {
      setFeedback(
        `${res.data.fullName} marked as ${res.data.isActive ? 'ACTIVE' : 'INACTIVE'}.`,
      );
      await loadAll();
    } else {
      setError(res.error);
    }
  }

  async function handleDeleteStaff(member: StaffProfileDto) {
    if (!isSuperAdmin) return;
    const confirmed = await confirm({
      eyebrow: 'Admin · Delete Faculty',
      title: `Delete ${member.fullName}?`,
      detail: `${member.employeeCode} · ${member.departmentCode}`,
      message: 'This will permanently remove the faculty profile, revoke any active ID card, and remove subject assignments. Linked payroll slips will safely block deletion.',
      confirmLabel: 'Delete faculty',
      cancelLabel: 'Keep faculty',
      tone: 'danger',
    });
    if (!confirmed) return;

    setDeletingStaffId(member.id);
    setError(null);
    setFeedback(null);
    const res = await deleteStaffApi(member.id);
    setDeletingStaffId(null);
    if (res.ok) {
      const revokedSuffix =
        res.data.revokedIdCards > 0
          ? ` Revoked ${res.data.revokedIdCards} active ID card(s).`
          : '';
      setFeedback(
        `Deleted faculty member "${res.data.fullName}" (${res.data.employeeCode}).${revokedSuffix}`,
      );
      await loadAll();
    } else {
      setError(res.error);
    }
  }

  async function handleAddTimetableSlot(e: React.FormEvent) {
    e.preventDefault();
    if (!ttOfferingId || !ttFacultyName.trim() || !ttRoom.trim()) return;
    setSavingSlot(true);
    setError(null);
    setFeedback(null);
    const res = await createTimetableSlotApi({
      courseOfferingId: ttOfferingId,
      dayOfWeek: Number(ttDay) || 1,
      startTime: ttStart,
      endTime: ttEnd,
      room: ttRoom.trim(),
      facultyName: ttFacultyName.trim(),
    });
    setSavingSlot(false);
    if (res.ok) {
      setFeedback(`Scheduled ${res.data.courseCode} on ${DAY_LABELS[res.data.dayOfWeek]} ${res.data.startTime}–${res.data.endTime} in ${res.data.room}.`);
      await loadAll();
    } else {
      setError(res.error);
    }
  }

  async function handleDeleteTimetableSlot(id: string) {
    const slot = timetable.find((s) => s.id === id);
    const confirmed = await confirm({
      eyebrow: 'Timetable · Remove Slot',
      title: slot ? `Remove ${slot.courseCode} slot?` : 'Remove timetable slot?',
      detail: slot
        ? `${DAY_LABELS[slot.dayOfWeek] ?? slot.dayOfWeek} · ${slot.startTime}–${slot.endTime} · Room ${slot.room}`
        : undefined,
      message: slot
        ? `${slot.facultyName} will be freed up from Room ${slot.room} during this period.`
        : 'This scheduled class slot will be removed from the weekly timetable.',
      confirmLabel: 'Remove slot',
      cancelLabel: 'Keep slot',
      tone: 'danger',
    });
    if (!confirmed) return;
    setSavingSlot(true);
    setError(null);
    setFeedback(null);
    const res = await deleteTimetableSlotApi(id);
    setSavingSlot(false);
    if (res.ok) {
      setFeedback('Timetable slot removed.');
      await loadAll();
    } else {
      setError(res.error);
    }
  }

  async function handleSubmitLeave(e: React.FormEvent) {
    e.preventDefault();
    if (!leaveStaffId || !leaveReason.trim()) {
      setError('Select a faculty member and enter a leave reason.');
      return;
    }
    setSubmittingLeave(true);
    setError(null);
    setFeedback(null);
    const res = await createLeaveRequestApi({
      staffId: leaveStaffId,
      startDate: leaveStart,
      endDate: leaveEnd,
      reason: leaveReason.trim(),
    });
    if (res.ok) {
      setFeedback(`Submitted leave request for ${res.data.staffName}. Routed to HOD in Approvals Inbox.`);
      setLeaveReason('');
      await loadAll();
    } else {
      setError(res.error);
    }
    setSubmittingLeave(false);
  }

  const pendingExams = exams.filter((e) => e.status === 'DRAFT' || e.status === 'SUBMITTED').length;

  return (
    <AppShell>
      <div className="ck-bento-wrap">
        <div className="ck-hero-header">
          <div className="ck-hero-meta">
            <span className="ck-label">
              {isAdmin
                ? 'Faculty Directory · All Departments'
                : isHod
                  ? `HOD Workspace · ${session?.user.departmentCode || 'Department'} Faculty`
                  : 'Faculty Workspace · My Assigned Subjects'}
            </span>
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
            {isHod
              ? `${session?.user.departmentCode || 'Department'} faculty at a glance.`
              : isAdmin
                ? 'Faculty & teaching load.'
                : 'Your assigned subjects.'}
          </h1>
        </div>

        <div className="ck-bento" style={{ marginBottom: 22 }}>
          <StatCard
            className="col-4"
            variant="dark"
            label={isAdmin ? 'Active Faculty' : isHod ? 'Department Faculty' : 'My Profile'}
            value={loading ? '—' : String(staff.length)}
            context={
              isAdmin
                ? 'Teachers and advisors across departments.'
                : isHod
                  ? `All faculty in ${session?.user.departmentCode || 'your'} department.`
                  : 'Scoped to your assigned subjects and attendance.'
            }
          />
          <StatCard
            className="col-4"
            variant="mint"
            label={isAdmin ? 'Course Offerings' : isHod ? 'Dept Subjects' : 'Assigned Subjects'}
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
          {isAdmin && (
            <Link href="/notifications" className="ck-btn ck-btn-secondary">
              Publish class notice
            </Link>
          )}
          <Link href="/students" className="ck-btn ck-btn-secondary">
            Advisee watchlist
          </Link>
          {isAdmin && (
            <Button variant="primary" onClick={() => setShowAdd((prev) => !prev)}>
              {showAdd ? 'Cancel' : 'Add faculty member'}
            </Button>
          )}
        </div>

        <FacultyAssignmentsCard
          canManage={canManageAssignments}
          staff={staff}
          offerings={offerings}
          onChanged={() => void loadAll()}
        />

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

        {isAdmin && showAdd && (
          <form onSubmit={handleAddStaff} className="ck-card ck-card-compact" style={{ marginBottom: 18 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div className="ck-label">Add Teacher / Faculty Profile</div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={autoAllotId}
                  onChange={(e) => setAutoAllotId(e.target.checked)}
                />
                <span>Auto-allot ID &amp; issue ID card (<span className="ck-mono-id">FAC26-DEPT-0001</span>)</span>
              </label>
            </div>
            <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
              {!autoAllotId && (
                <input
                  type="text"
                  className="ck-input ck-mono-id"
                  placeholder="Manual code (e.g. FAC-CSE-099)"
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value)}
                />
              )}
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

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
          <div className="ck-label">Weekly Teaching Timetable</div>
          <Link href="/timetable" className="ck-meta" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>
            Open weekly grid / PDF &amp; CSV export →
          </Link>
        </div>
        {canManageAssignments && (
          <TimetableGeneratorCard
            isAdmin={isAdmin}
            departments={departments}
            onApplied={() => void loadAll()}
          />
        )}
        {canManageAssignments && (
          <form
            onSubmit={(e) => void handleAddTimetableSlot(e)}
            className="ck-card ck-card-compact"
            style={{ marginBottom: 12 }}
          >
            <div className="ck-label">Schedule Class Slot (Conflict-Checked)</div>
            <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
              <select
                className="ck-select"
                aria-label="Course offering"
                value={ttOfferingId}
                onChange={(e) => setTtOfferingId(e.target.value)}
              >
                {offerings.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.courseCode} ({o.sectionCode})
                  </option>
                ))}
              </select>
              <select
                className="ck-select"
                aria-label="Day of week"
                value={ttDay}
                onChange={(e) => setTtDay(e.target.value)}
              >
                {[1, 2, 3, 4, 5, 6].map((d) => (
                  <option key={d} value={d}>{DAY_LABELS[d]}</option>
                ))}
              </select>
              <input type="time" className="ck-input ck-mono-id" value={ttStart} onChange={(e) => setTtStart(e.target.value)} required />
              <input type="time" className="ck-input ck-mono-id" value={ttEnd} onChange={(e) => setTtEnd(e.target.value)} required />
              <input type="text" className="ck-input ck-mono-id" placeholder="Room" value={ttRoom} onChange={(e) => setTtRoom(e.target.value)} required style={{ width: 92 }} />
              <select
                className="ck-select"
                aria-label="Faculty name"
                value={ttFacultyName}
                onChange={(e) => setTtFacultyName(e.target.value)}
              >
                {staff.map((s) => (
                  <option key={s.id} value={s.fullName}>{s.fullName}</option>
                ))}
              </select>
              <Button type="submit" variant="primary" disabled={savingSlot || offerings.length === 0}>
                {savingSlot ? 'Scheduling…' : 'Add slot'}
              </Button>
            </div>
          </form>
        )}
        <div className="ck-table-wrap" style={{ marginBottom: 22 }}>
          <table className="ck-table">
            <thead>
              <tr>
                <th>Day</th>
                <th>Time</th>
                <th>Course</th>
                <th>Room</th>
                <th>Faculty</th>
                {canManageAssignments && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {timetable.length === 0 ? (
                <tr>
                  <td colSpan={canManageAssignments ? 6 : 5} style={{ padding: 20 }}>
                    No timetable slots found yet. Schedule one above or run <span className="ck-mono-id">pnpm db:seed</span>.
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
                      <span className="ck-mono-id">{slot.courseCode}</span> ({slot.sectionCode}) · {slot.courseTitle}
                    </td>
                    <td className="ck-mono-id">{slot.room}</td>
                    <td>{slot.facultyName}</td>
                    {canManageAssignments && (
                      <td>
                        <Button variant="secondary" disabled={savingSlot} onClick={() => void handleDeleteTimetableSlot(slot.id)}>
                          Remove
                        </Button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <form onSubmit={handleSubmitLeave} className="ck-card ck-card-compact" style={{ marginBottom: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
            <div className="ck-label">Faculty Leave Requests (Routed to HOD Approval)</div>
            <Link href="/approvals" className="ck-meta" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>
              Open Approvals Inbox →
            </Link>
          </div>
          <div className="ck-filter-bar" style={{ marginBottom: leaveRequests.length > 0 ? 10 : 0 }}>
            <select
              className="ck-select"
              aria-label="Faculty member"
              value={leaveStaffId}
              onChange={(e) => setLeaveStaffId(e.target.value)}
            >
              {staff.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.departmentCode})
                </option>
              ))}
            </select>
            <input
              type="date"
              className="ck-input"
              aria-label="Leave start date"
              value={leaveStart}
              onChange={(e) => setLeaveStart(e.target.value)}
            />
            <input
              type="date"
              className="ck-input"
              aria-label="Leave end date"
              value={leaveEnd}
              onChange={(e) => setLeaveEnd(e.target.value)}
            />
            <input
              type="text"
              className="ck-input"
              aria-label="Leave reason"
              placeholder="Reason (e.g. Conference)"
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              style={{ flex: 1, minWidth: 180 }}
            />
            <Button type="submit" variant="primary" disabled={submittingLeave}>
              {submittingLeave ? 'Submitting…' : 'Request leave'}
            </Button>
          </div>

          {leaveRequests.length > 0 && (
            <div className="ck-table-wrap">
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Faculty</th>
                    <th>Dates</th>
                    <th>Reason</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {leaveRequests.map((lr) => (
                    <tr key={lr.id}>
                      <td style={{ fontWeight: 600 }}>
                        {lr.staffName} <span className="ck-mono-id">({lr.departmentCode})</span>
                      </td>
                      <td className="ck-mono-id">
                        {lr.startDate} → {lr.endDate}
                      </td>
                      <td>{lr.reason}</td>
                      <td>
                        <span
                          className={
                            lr.status === 'APPROVED'
                              ? 'ck-badge ck-badge-mint'
                              : lr.status === 'PENDING'
                                ? 'ck-badge ck-badge-yellow'
                                : 'ck-badge'
                          }
                        >
                          {lr.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </form>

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

        {isSuperAdmin && editingStaff && (
          <form
            onSubmit={(e) => void handleSaveStaffEdit(e)}
            className="ck-card ck-card-compact"
            style={{ marginBottom: 14 }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <div className="ck-label">
                Admin · Edit Faculty ({editingStaff.employeeCode})
              </div>
              <Button type="button" variant="secondary" onClick={() => setEditingStaff(null)}>
                Cancel
              </Button>
            </div>
            <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
              <input
                type="text"
                className="ck-input"
                aria-label="Faculty full name"
                value={editStaffName}
                onChange={(e) => setEditStaffName(e.target.value)}
                required
              />
              <input
                type="email"
                className="ck-input"
                aria-label="Faculty email"
                value={editStaffEmail}
                onChange={(e) => setEditStaffEmail(e.target.value)}
                required
              />
              <input
                type="text"
                className="ck-input"
                aria-label="Faculty designation"
                value={editStaffDesignation}
                onChange={(e) => setEditStaffDesignation(e.target.value)}
                required
              />
              <Button type="submit" variant="primary" disabled={savingStaffEdit}>
                {savingStaffEdit ? 'Saving…' : 'Save changes'}
              </Button>
            </div>
          </form>
        )}

        <div className="ck-table-wrap">
          <table className="ck-table">
            <thead>
              <tr>
                <th>Emp Code</th>
                <th>Faculty Member</th>
                <th>Department</th>
                <th>Designation</th>
                <th>Status</th>
                {isSuperAdmin && <th>Action</th>}
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={idx}>
                    <td colSpan={isSuperAdmin ? 6 : 5}>
                      <div className="ck-skeleton" style={{ height: 20, width: '100%', borderRadius: 6 }} />
                    </td>
                  </tr>
                ))
              ) : staff.length === 0 ? (
                <tr>
                  <td colSpan={isSuperAdmin ? 6 : 5} style={{ padding: 24 }}>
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
                    {isSuperAdmin && (
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <Button
                            variant="secondary"
                            onClick={() => {
                              setEditingStaff(member);
                              setEditStaffName(member.fullName);
                              setEditStaffEmail(member.email);
                              setEditStaffDesignation(member.designation);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={deletingStaffId === member.id}
                            onClick={() => void handleToggleStaffActive(member)}
                          >
                            {member.isActive ? 'Deactivate' : 'Reactivate'}
                          </Button>
                          <Button
                            variant="secondary"
                            disabled={deletingStaffId === member.id}
                            onClick={() => void handleDeleteStaff(member)}
                          >
                            {deletingStaffId === member.id ? 'Working…' : 'Delete'}
                          </Button>
                        </div>
                      </td>
                    )}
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
