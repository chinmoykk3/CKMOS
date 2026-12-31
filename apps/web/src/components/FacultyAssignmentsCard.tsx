'use client';

import React, { useCallback, useEffect, useState } from 'react';
import type { CourseOfferingDto, StaffProfileDto } from '@ckmos/shared-types';
import { Button } from '@/components/Button';
import { useFeedback } from '@/components/FeedbackProvider';
import {
  createFacultyAssignmentApi,
  fetchFacultyAssignments,
  removeFacultyAssignmentApi,
  type FacultyAssignmentView,
} from '@/lib/api';

interface Props {
  canManage: boolean;
  staff: StaffProfileDto[];
  offerings: CourseOfferingDto[];
  onChanged?: () => void;
}

export function FacultyAssignmentsCard({ canManage, staff, offerings, onChanged }: Props) {
  const { confirm } = useFeedback();
  const [items, setItems] = useState<FacultyAssignmentView[]>([]);
  const [staffId, setStaffId] = useState('');
  const [offeringId, setOfferingId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetchFacultyAssignments();
    if (res.ok) setItems(res.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!staffId && staff.length > 0) setStaffId(staff[0].id);
    if (!offeringId && offerings.length > 0) setOfferingId(offerings[0].id);
  }, [staff, offerings, staffId, offeringId]);

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!staffId || !offeringId) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await createFacultyAssignmentApi({ staffId, courseOfferingId: offeringId });
    if (res.ok) {
      setNotice('Subject assigned successfully.');
      await load();
      onChanged?.();
    } else {
      setError(res.error);
    }
    setSaving(false);
  }

  async function handleRemove(id: string) {
    const assignment = items.find((i) => i.id === id);
    const confirmed = await confirm({
      eyebrow: 'Faculty · Remove Assignment',
      title: assignment ? `Unassign ${assignment.courseCode}?` : 'Remove assignment?',
      detail: assignment ? `${assignment.staffName} · ${assignment.courseCode} (${assignment.sectionCode})` : undefined,
      message: 'This faculty member will no longer have direct access to manage attendance or marks for this offering.',
      confirmLabel: 'Remove assignment',
      cancelLabel: 'Keep assignment',
      tone: 'danger',
    });
    if (!confirmed) return;
    setError(null);
    setNotice(null);
    const res = await removeFacultyAssignmentApi(id);
    if (res.ok) {
      setNotice('Assignment removed.');
      await load();
      onChanged?.();
    } else {
      setError(res.error);
    }
  }

  return (
    <section className="ck-card ck-card-compact" style={{ marginBottom: 20, gap: 12 }}>
      <div className="ck-label">
        {canManage ? 'Subject Assignments (Scoped to Your Role)' : 'My Assigned Subjects'}
      </div>

      {notice && (
        <div className="ck-notice" style={{ background: 'var(--mint)', marginBottom: 0 }} role="status">
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div className="ck-notice ck-notice-warn" style={{ marginBottom: 0 }} role="alert">
          <span>{error}</span>
        </div>
      )}

      {canManage && staff.length > 0 && offerings.length > 0 && (
        <form onSubmit={handleAssign} className="ck-filter-bar" style={{ marginBottom: 0 }}>
          <select className="ck-select" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.fullName} ({s.departmentCode})
              </option>
            ))}
          </select>
          <select className="ck-select" value={offeringId} onChange={(e) => setOfferingId(e.target.value)}>
            {offerings.map((o) => (
              <option key={o.id} value={o.id}>
                {o.courseCode} · {o.courseTitle} ({o.sectionCode})
              </option>
            ))}
          </select>
          <Button type="submit" variant="primary" disabled={saving}>
            {saving ? 'Assigning…' : 'Assign subject'}
          </Button>
        </form>
      )}

      <div className="ck-table-wrap">
        <table className="ck-table">
          <thead>
            <tr>
              <th>Faculty</th>
              <th>Dept</th>
              <th>Subject</th>
              <th>Section</th>
              {canManage && <th />}
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td colSpan={canManage ? 5 : 4} style={{ padding: 14 }}>
                  No subjects assigned yet.
                </td>
              </tr>
            ) : items.map((a) => (
              <tr key={a.id}>
                <td style={{ fontWeight: 600 }}>
                  {a.staffName}{' '}
                  <span className="ck-mono-id" style={{ fontSize: '0.72rem', opacity: 0.72 }}>
                    ({a.employeeCode})
                  </span>
                </td>
                <td className="ck-mono-id">{a.departmentCode}</td>
                <td className="ck-mono-id">{a.courseCode} · {a.courseTitle}</td>
                <td className="ck-mono-id">{a.sectionCode}</td>
                {canManage && (
                  <td className="num">
                    <Button variant="secondary" onClick={() => void handleRemove(a.id)}>
                      Remove
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
