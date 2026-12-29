import type { AttendanceStatus, HeatmapPoint } from '@ckmos/shared-types';

/**
 * Counts a student as attended for PRESENT, LATE, or EXCUSED records.
 * Returns null if no records exist yet.
 */
export function computeAttendancePercent(
  counts: Partial<Record<AttendanceStatus, number>>,
): number | null {
  const present = counts.PRESENT ?? 0;
  const late = counts.LATE ?? 0;
  const excused = counts.EXCUSED ?? 0;
  const absent = counts.ABSENT ?? 0;
  const total = present + late + excused + absent;
  if (total === 0) return null;
  const attended = present + late + excused;
  return Number(((attended / total) * 100).toFixed(2));
}

/**
 * Maps daily attendance percentage (0–100) into the 5-level heatmap scale (0..4).
 */
export function attendancePercentToLevel(
  percent: number | null,
  hasRecords: boolean,
): 0 | 1 | 2 | 3 | 4 {
  if (!hasRecords || percent === null) return 0;
  if (percent >= 92) return 4;
  if (percent >= 84) return 3;
  if (percent >= 75) return 2;
  return 1;
}

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export interface DailyAttendanceInput {
  date: string; // YYYY-MM-DD
  attended: number;
  total: number;
}

export function formatHeatmapDateLabel(dateIso: string): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return dateIso;
  const [, month, day] = parts;
  return `${day} ${MONTH_SHORT[month - 1] ?? ''}`.trim();
}

export function buildAttendanceHeatmap(days: DailyAttendanceInput[]): HeatmapPoint[] {
  return days.map((d) => {
    const hasRecords = d.total > 0;
    const pct = hasRecords ? Number(((d.attended / d.total) * 100).toFixed(1)) : 0;
    const level = attendancePercentToLevel(hasRecords ? pct : null, hasRecords);
    const shortDate = formatHeatmapDateLabel(d.date);
    const label = hasRecords
      ? `${shortDate}: ${pct.toFixed(1)}% attendance (${d.attended}/${d.total})`
      : `${shortDate}: no sessions recorded`;
    return {
      date: d.date,
      value: pct,
      level,
      label,
    };
  });
}
