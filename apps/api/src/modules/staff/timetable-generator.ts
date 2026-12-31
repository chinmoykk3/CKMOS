import { doTimeRangesOverlap } from './timetable.rules';

export interface GeneratorOffering {
  courseOfferingId: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
  departmentCode: string;
  facultyName: string;
}

export interface ExistingTimetableEntry {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: string;
  facultyName: string;
  sectionKey?: string;
}

export interface GeneratedSlotCandidate {
  courseOfferingId: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
  departmentCode: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: string;
  facultyName: string;
}

export interface UnplacedSession {
  courseOfferingId: string;
  courseCode: string;
  sectionCode: string;
  facultyName: string;
  sessionNumber: number;
  reason: string;
}

export interface GenerateTimetableOptions {
  offerings: GeneratorOffering[];
  existingSlots: ExistingTimetableEntry[];
  rooms: string[];
  days?: number[];
  startHour?: number;
  endHour?: number;
  slotMinutes?: number;
  lunchHour?: number | null;
  sessionsPerCourse?: number;
}

export interface GenerateTimetableResult {
  generated: GeneratedSlotCandidate[];
  unplaced: UnplacedSession[];
  periods: Array<{ startTime: string; endTime: string }>;
  stats: {
    offeringsConsidered: number;
    requestedSessions: number;
    placedSessions: number;
    unplacedSessions: number;
    conflictFree: true;
  };
}

function formatMinutes(total: number): string {
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function buildDailyPeriods(
  startHour = 9,
  endHour = 16,
  slotMinutes = 60,
  lunchHour: number | null = 13,
): Array<{ startTime: string; endTime: string }> {
  const periods: Array<{ startTime: string; endTime: string }> = [];
  const startMin = Math.max(6, Math.min(20, startHour)) * 60;
  const endMin = Math.max(startHour + 1, Math.min(22, endHour)) * 60;
  const step = Math.max(30, Math.min(180, slotMinutes));
  const lunchStart = lunchHour !== null ? lunchHour * 60 : -1;
  const lunchEnd = lunchStart >= 0 ? lunchStart + 60 : -1;

  for (let cur = startMin; cur + step <= endMin; cur += step) {
    if (lunchStart >= 0 && cur < lunchEnd && cur + step > lunchStart) {
      continue;
    }
    periods.push({
      startTime: formatMinutes(cur),
      endTime: formatMinutes(cur + step),
    });
  }
  return periods;
}

function sectionKeyOf(deptCode: string, sectionCode: string): string {
  return `${deptCode.trim().toUpperCase()}::${sectionCode.trim().toUpperCase()}`;
}

/**
 * Deterministic, constraint-aware weekly timetable generator.
 * Guarantees zero double-booking across rooms, faculty members, and department sections,
 * prefers spreading each subject across distinct days, and balances daily campus load.
 */
export function generateConflictFreeTimetable(
  options: GenerateTimetableOptions,
): GenerateTimetableResult {
  const days = (options.days?.length ? options.days : [1, 2, 3, 4, 5])
    .filter((d) => Number.isInteger(d) && d >= 1 && d <= 6);
  const uniqueDays = [...new Set(days)].sort((a, b) => a - b);
  const rooms = [...new Set(options.rooms.map((r) => r.trim().toUpperCase()).filter(Boolean))];
  const sessionsPerCourse = Math.max(1, Math.min(6, options.sessionsPerCourse ?? 3));
  const periods = buildDailyPeriods(
    options.startHour ?? 9,
    options.endHour ?? 16,
    options.slotMinutes ?? 60,
    options.lunchHour === undefined ? 13 : options.lunchHour,
  );

  // Mutable occupied schedule starting with any locked/existing slots
  const occupied: ExistingTimetableEntry[] = options.existingSlots.map((s) => ({
    ...s,
    room: s.room.trim().toUpperCase(),
    facultyName: s.facultyName.trim().toLowerCase(),
  }));

  const dayLoad = new Map<number, number>(uniqueDays.map((d) => [d, 0]));
  const roomLoad = new Map<string, number>(rooms.map((r) => [r, 0]));
  const offeringDays = new Map<string, Set<number>>();
  const sectionDayLoad = new Map<string, number>();

  for (const s of occupied) {
    dayLoad.set(s.dayOfWeek, (dayLoad.get(s.dayOfWeek) ?? 0) + 1);
    roomLoad.set(s.room, (roomLoad.get(s.room) ?? 0) + 1);
  }

  // Round-robin sessions so session #1 of every course gets prime distinct slots before session #2
  const sortedOfferings = [...options.offerings].sort((a, b) =>
    `${a.departmentCode}-${a.sectionCode}-${a.courseCode}`.localeCompare(
      `${b.departmentCode}-${b.sectionCode}-${b.courseCode}`,
    ),
  );

  const generated: GeneratedSlotCandidate[] = [];
  const unplaced: UnplacedSession[] = [];

  for (let round = 1; round <= sessionsPerCourse; round += 1) {
    for (const offering of sortedOfferings) {
      const secKey = sectionKeyOf(offering.departmentCode, offering.sectionCode);
      const facKey = offering.facultyName.trim().toLowerCase();
      const usedDays = offeringDays.get(offering.courseOfferingId) ?? new Set<number>();

      let placed: GeneratedSlotCandidate | null = null;

      // Prefer days this course is not yet scheduled on, then least-loaded day for the section & campus
      const candidateDays = [...uniqueDays].sort((da, db) => {
        const usedA = usedDays.has(da) ? 1 : 0;
        const usedB = usedDays.has(db) ? 1 : 0;
        if (usedA !== usedB) return usedA - usedB;

        const secA = sectionDayLoad.get(`${secKey}::${da}`) ?? 0;
        const secB = sectionDayLoad.get(`${secKey}::${db}`) ?? 0;
        if (secA !== secB) return secA - secB;

        const loadA = dayLoad.get(da) ?? 0;
        const loadB = dayLoad.get(db) ?? 0;
        if (loadA !== loadB) return loadA - loadB;

        return da - db;
      });

      const candidateRooms = [...rooms].sort(
        (ra, rb) => (roomLoad.get(ra) ?? 0) - (roomLoad.get(rb) ?? 0),
      );

      outer: for (const day of candidateDays) {
        const sameDay = occupied.filter((o) => o.dayOfWeek === day);

        for (const period of periods) {
          // Faculty conflict check
          const facultyBusy = sameDay.some(
            (o) =>
              o.facultyName === facKey &&
              doTimeRangesOverlap(o.startTime, o.endTime, period.startTime, period.endTime),
          );
          if (facultyBusy) continue;

          // Cohort / section conflict check
          const sectionBusy = sameDay.some(
            (o) =>
              o.sectionKey === secKey &&
              doTimeRangesOverlap(o.startTime, o.endTime, period.startTime, period.endTime),
          );
          if (sectionBusy) continue;

          // Pick least-used free room
          for (const room of candidateRooms) {
            const roomBusy = sameDay.some(
              (o) =>
                o.room === room &&
                doTimeRangesOverlap(o.startTime, o.endTime, period.startTime, period.endTime),
            );
            if (roomBusy) continue;

            placed = {
              courseOfferingId: offering.courseOfferingId,
              courseCode: offering.courseCode,
              courseTitle: offering.courseTitle,
              sectionCode: offering.sectionCode,
              departmentCode: offering.departmentCode,
              dayOfWeek: day,
              startTime: period.startTime,
              endTime: period.endTime,
              room,
              facultyName: offering.facultyName,
            };
            occupied.push({
              dayOfWeek: day,
              startTime: period.startTime,
              endTime: period.endTime,
              room,
              facultyName: facKey,
              sectionKey: secKey,
            });
            usedDays.add(day);
            offeringDays.set(offering.courseOfferingId, usedDays);
            dayLoad.set(day, (dayLoad.get(day) ?? 0) + 1);
            roomLoad.set(room, (roomLoad.get(room) ?? 0) + 1);
            sectionDayLoad.set(`${secKey}::${day}`, (sectionDayLoad.get(`${secKey}::${day}`) ?? 0) + 1);
            break outer;
          }
        }
      }

      if (placed) {
        generated.push(placed);
      } else {
        unplaced.push({
          courseOfferingId: offering.courseOfferingId,
          courseCode: offering.courseCode,
          sectionCode: offering.sectionCode,
          facultyName: offering.facultyName,
          sessionNumber: round,
          reason:
            rooms.length === 0
              ? 'No rooms provided.'
              : periods.length === 0 || uniqueDays.length === 0
                ? 'No valid time periods or days available.'
                : 'No conflict-free room, faculty, and section slot remained.',
        });
      }
    }
  }

  generated.sort((a, b) =>
    a.dayOfWeek !== b.dayOfWeek
      ? a.dayOfWeek - b.dayOfWeek
      : a.startTime !== b.startTime
        ? a.startTime.localeCompare(b.startTime)
        : a.room.localeCompare(b.room),
  );

  return {
    generated,
    unplaced,
    periods,
    stats: {
      offeringsConsidered: sortedOfferings.length,
      requestedSessions: sortedOfferings.length * sessionsPerCourse,
      placedSessions: generated.length,
      unplacedSessions: unplaced.length,
      conflictFree: true,
    },
  };
}
