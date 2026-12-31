'use client';

import React, { useState } from 'react';
import type { DepartmentDto } from '@ckmos/shared-types';
import { Button } from '@/components/Button';
import { autoGenerateTimetableApi, type AutoTimetableResult } from '@/lib/api';

const DAY_LABELS: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

interface Props {
  isAdmin: boolean;
  departments: DepartmentDto[];
  onApplied: () => void;
}

export function TimetableGeneratorCard({ isAdmin, departments, onApplied }: Props) {
  const [roomsRaw, setRoomsRaw] = useState('B-101, B-102, B-201, C-301');
  const [sessionsPerCourse, setSessionsPerCourse] = useState('3');
  const [startHour, setStartHour] = useState('9');
  const [endHour, setEndHour] = useState('16');
  const [includeSat, setIncludeSat] = useState(false);
  const [lunchBreak, setLunchBreak] = useState(true);
  const [departmentCode, setDepartmentCode] = useState('');
  const [replaceExisting, setReplaceExisting] = useState(true);

  const [preview, setPreview] = useState<AutoTimetableResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function run(dryRun: boolean) {
    const rooms = roomsRaw
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);
    if (rooms.length === 0) {
      setError('Enter at least one classroom (comma-separated, e.g. B-101, B-102).');
      return;
    }
    const sHour = Number(startHour) || 9;
    const eHour = Number(endHour) || 16;
    if (eHour <= sHour) {
      setError('End hour must be later than start hour.');
      return;
    }

    setRunning(true);
    setError(null);
    setNotice(null);

    const res = await autoGenerateTimetableApi({
      rooms,
      days: includeSat ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5],
      sessionsPerCourse: Math.min(6, Math.max(1, Number(sessionsPerCourse) || 3)),
      startHour: sHour,
      endHour: eHour,
      slotMinutes: 60,
      lunchHour: lunchBreak ? 13 : null,
      departmentCode: isAdmin && departmentCode ? departmentCode : undefined,
      replaceExisting,
      dryRun,
    });

    setRunning(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setPreview(res.data);
    if (!dryRun) {
      setNotice(
        `Applied ${res.data.stats.placedSessions} conflict-free class slot(s) across ${res.data.stats.offeringsConsidered} subject offering(s).`,
      );
      onApplied();
    }
  }

  return (
    <section className="ck-card ck-card-compact" style={{ marginBottom: 14, gap: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div className="ck-label">Automatic Scheduler · Zero-Clash Engine</div>
          <div style={{ fontSize: '0.84rem', opacity: 0.78, marginTop: 2 }}>
            Automatically assigns rooms, days, and periods with zero room, faculty, or section double-booking.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button variant="secondary" disabled={running} onClick={() => void run(true)}>
            {running ? 'Generating…' : 'Preview schedule'}
          </Button>
          <Button variant="primary" disabled={running} onClick={() => void run(false)}>
            {running ? 'Applying…' : 'Generate & apply'}
          </Button>
        </div>
      </div>

      <div className="ck-filter-bar" style={{ marginBottom: 0 }}>
        <input
          type="text"
          className="ck-input ck-mono-id"
          aria-label="Rooms (comma-separated)"
          placeholder="Rooms: B-101, B-102, B-201"
          value={roomsRaw}
          onChange={(e) => setRoomsRaw(e.target.value)}
          style={{ flex: 1, minWidth: 220 }}
        />
        {isAdmin && (
          <select
            className="ck-select"
            aria-label="Department scope"
            value={departmentCode}
            onChange={(e) => setDepartmentCode(e.target.value)}
          >
            <option value="">Scope: All Depts</option>
            {departments.map((d) => (
              <option key={d.id} value={d.code}>{d.code}</option>
            ))}
          </select>
        )}
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem' }}>
          <span>Classes/wk</span>
          <input
            type="number"
            min={1}
            max={6}
            className="ck-input ck-mono-id"
            value={sessionsPerCourse}
            onChange={(e) => setSessionsPerCourse(e.target.value)}
            style={{ width: 62 }}
          />
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem' }}>
          <span>Hours</span>
          <input
            type="number"
            min={6}
            max={18}
            className="ck-input ck-mono-id"
            value={startHour}
            onChange={(e) => setStartHour(e.target.value)}
            style={{ width: 60 }}
          />
          <span>–</span>
          <input
            type="number"
            min={8}
            max={22}
            className="ck-input ck-mono-id"
            value={endHour}
            onChange={(e) => setEndHour(e.target.value)}
            style={{ width: 60 }}
          />
        </label>
      </div>

      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: '0.8rem' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={includeSat} onChange={(e) => setIncludeSat(e.target.checked)} />
          Include Saturday
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={lunchBreak} onChange={(e) => setLunchBreak(e.target.checked)} />
          Reserve lunch break (13:00–14:00)
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
          <input type="checkbox" checked={replaceExisting} onChange={(e) => setReplaceExisting(e.target.checked)} />
          Replace existing slots in scope
        </label>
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

      {preview && (
        <div style={{ display: 'grid', gap: 10, borderTop: 'var(--border)', paddingTop: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <span className="ck-badge ck-badge-mint">
              {preview.dryRun ? 'PREVIEW' : 'APPLIED'} · {preview.stats.placedSessions}/{preview.stats.requestedSessions} placed
            </span>
            <span className="ck-badge">
              {preview.stats.offeringsConsidered} offerings
            </span>
            {preview.stats.unplacedSessions > 0 && (
              <span className="ck-badge ck-badge-yellow">
                {preview.stats.unplacedSessions} unplaced (add more rooms/hours)
              </span>
            )}
          </div>

          {preview.generated.length > 0 && (
            <div className="ck-table-wrap" style={{ maxHeight: 280, overflowY: 'auto' }}>
              <table className="ck-table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Time</th>
                    <th>Subject</th>
                    <th>Room</th>
                    <th>Faculty</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.generated.map((slot, idx) => (
                    <tr key={`${slot.courseOfferingId}-${slot.dayOfWeek}-${slot.startTime}-${idx}`}>
                      <td><span className="ck-badge">{DAY_LABELS[slot.dayOfWeek] ?? slot.dayOfWeek}</span></td>
                      <td className="ck-mono-id">{slot.startTime}–{slot.endTime}</td>
                      <td>
                        <span className="ck-mono-id" style={{ fontWeight: 700 }}>{slot.courseCode}</span>{' '}
                        ({slot.departmentCode}-{slot.sectionCode})
                      </td>
                      <td className="ck-mono-id">{slot.room}</td>
                      <td>{slot.facultyName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {preview.unplaced.length > 0 && (
            <div style={{ fontSize: '0.78rem', background: 'var(--yellow)', border: 'var(--border)', borderRadius: 12, padding: 10 }}>
              <strong>Unplaced sessions:</strong>{' '}
              {preview.unplaced.map((u) => `${u.courseCode} (${u.sectionCode}) #${u.sessionNumber}`).join(', ')}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
