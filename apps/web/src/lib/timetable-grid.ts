import type { TimetableSlotDto } from '@ckmos/shared-types';

export const DAY_COLUMNS = [
  { day: 1, short: 'Mon', full: 'Monday' },
  { day: 2, short: 'Tue', full: 'Tuesday' },
  { day: 3, short: 'Wed', full: 'Wednesday' },
  { day: 4, short: 'Thu', full: 'Thursday' },
  { day: 5, short: 'Fri', full: 'Friday' },
  { day: 6, short: 'Sat', full: 'Saturday' },
] as const;

export const DAY_NAME_MAP: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
};

export interface TimetablePeriodRow {
  key: string;
  startTime: string;
  endTime: string;
  cells: Record<number, TimetableSlotDto[]>;
}

export interface TimetableStats {
  totalClasses: number;
  uniqueCourses: number;
  uniqueRooms: number;
  uniqueFaculty: number;
  peakDayLabel: string;
  peakDayCount: number;
}

const TONE_CLASSES = [
  'ck-tt-tone-mint',
  'ck-tt-tone-yellow',
  'ck-tt-tone-ivory',
  'ck-tt-tone-blue',
] as const;

export function subjectToneClass(courseCode: string): string {
  let hash = 0;
  for (let i = 0; i < courseCode.length; i += 1) {
    hash = (hash * 31 + courseCode.charCodeAt(i)) >>> 0;
  }
  return TONE_CLASSES[hash % TONE_CLASSES.length];
}

export function buildTimetableMatrix(
  slots: TimetableSlotDto[],
  includeSaturday = true,
): { days: Array<{ day: number; short: string; full: string }>; rows: TimetablePeriodRow[] } {
  const hasSaturday = slots.some((s) => s.dayOfWeek === 6);
  const days = includeSaturday || hasSaturday ? [...DAY_COLUMNS] : DAY_COLUMNS.slice(0, 5);

  const rowMap = new Map<string, TimetablePeriodRow>();

  for (const slot of slots) {
    const key = `${slot.startTime}-${slot.endTime}`;
    let row = rowMap.get(key);
    if (!row) {
      row = {
        key,
        startTime: slot.startTime,
        endTime: slot.endTime,
        cells: {},
      };
      for (const d of DAY_COLUMNS) row.cells[d.day] = [];
      rowMap.set(key, row);
    }
    if (!row.cells[slot.dayOfWeek]) row.cells[slot.dayOfWeek] = [];
    row.cells[slot.dayOfWeek].push(slot);
  }

  const rows = Array.from(rowMap.values()).sort((a, b) => {
    const startCmp = a.startTime.localeCompare(b.startTime);
    return startCmp !== 0 ? startCmp : a.endTime.localeCompare(b.endTime);
  });

  for (const row of rows) {
    for (const d of DAY_COLUMNS) {
      row.cells[d.day]?.sort((a, b) => a.room.localeCompare(b.room));
    }
  }

  return { days, rows };
}

export function computeTimetableStats(slots: TimetableSlotDto[]): TimetableStats {
  const courses = new Set<string>();
  const rooms = new Set<string>();
  const faculty = new Set<string>();
  const dayCounts = new Map<number, number>();

  for (const slot of slots) {
    courses.add(`${slot.courseCode}::${slot.sectionCode}`);
    rooms.add(slot.room.toUpperCase());
    faculty.add(slot.facultyName);
    dayCounts.set(slot.dayOfWeek, (dayCounts.get(slot.dayOfWeek) ?? 0) + 1);
  }

  let peakDay = 0;
  let peakCount = 0;
  for (const [day, count] of dayCounts.entries()) {
    if (count > peakCount) {
      peakDay = day;
      peakCount = count;
    }
  }

  return {
    totalClasses: slots.length,
    uniqueCourses: courses.size,
    uniqueRooms: rooms.size,
    uniqueFaculty: faculty.size,
    peakDayLabel: peakDay > 0 ? DAY_NAME_MAP[peakDay] ?? `Day ${peakDay}` : '—',
    peakDayCount: peakCount,
  };
}

function escapeCsvCell(value: string): string {
  const normalized = value.replace(/\r?\n/g, ' ');
  if (/[",]/.test(normalized)) {
    return `"${normalized.replace(/"/g, '""')}"`;
  }
  return normalized;
}

export function buildTimetableCsv(slots: TimetableSlotDto[]): string {
  const sorted = [...slots].sort((a, b) => {
    if (a.dayOfWeek !== b.dayOfWeek) return a.dayOfWeek - b.dayOfWeek;
    const tCmp = a.startTime.localeCompare(b.startTime);
    if (tCmp !== 0) return tCmp;
    return a.room.localeCompare(b.room);
  });

  const header = ['Day', 'Start Time', 'End Time', 'Course Code', 'Section', 'Course Title', 'Room', 'Faculty'];
  const lines = [header.join(',')];

  for (const slot of sorted) {
    lines.push(
      [
        DAY_NAME_MAP[slot.dayOfWeek] ?? String(slot.dayOfWeek),
        slot.startTime,
        slot.endTime,
        slot.courseCode,
        slot.sectionCode,
        slot.courseTitle,
        slot.room,
        slot.facultyName,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }

  // UTF-8 BOM ensures Excel opens names/symbols cleanly
  return `\uFEFF${lines.join('\r\n')}`;
}
