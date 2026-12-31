import assert from 'node:assert/strict';
import { test } from 'node:test';
import { doTimeRangesOverlap } from './timetable.rules';
import { buildDailyPeriods, generateConflictFreeTimetable } from './timetable-generator';

test('buildDailyPeriods skips the lunch break hour cleanly', () => {
  const periods = buildDailyPeriods(9, 16, 60, 13);
  assert.deepEqual(
    periods.map((p) => `${p.startTime}-${p.endTime}`),
    ['09:00-10:00', '10:00-11:00', '11:00-12:00', '12:00-13:00', '14:00-15:00', '15:00-16:00'],
  );
});

test('generateConflictFreeTimetable eliminates room, faculty, and section clashes and spreads days', () => {
  const result = generateConflictFreeTimetable({
    offerings: [
      { courseOfferingId: 'o1', courseCode: 'CS101', courseTitle: 'Algorithms', sectionCode: 'A', departmentCode: 'CSE', facultyName: 'Dr. Rao' },
      { courseOfferingId: 'o2', courseCode: 'CS102', courseTitle: 'DBMS', sectionCode: 'A', departmentCode: 'CSE', facultyName: 'Dr. Rao' },
      { courseOfferingId: 'o3', courseCode: 'CS103', courseTitle: 'OS', sectionCode: 'B', departmentCode: 'CSE', facultyName: 'Dr. Sen' },
    ],
    existingSlots: [
      { dayOfWeek: 1, startTime: '09:00', endTime: '10:00', room: 'R1', facultyName: 'Dr. Rao', sectionKey: 'CSE::A' },
    ],
    rooms: ['R1', 'R2'],
    days: [1, 2, 3, 4, 5],
    startHour: 9,
    endHour: 13,
    slotMinutes: 60,
    lunchHour: null,
    sessionsPerCourse: 3,
  });

  assert.equal(result.stats.placedSessions, 9);
  assert.equal(result.stats.unplacedSessions, 0);

  // Every pair of generated slots must be conflict-free on room, faculty, and section
  for (let i = 0; i < result.generated.length; i += 1) {
    const a = result.generated[i];
    assert.ok(!(a.dayOfWeek === 1 && a.startTime === '09:00' && (a.room === 'R1' || a.facultyName === 'Dr. Rao')));
    for (let j = i + 1; j < result.generated.length; j += 1) {
      const b = result.generated[j];
      if (a.dayOfWeek !== b.dayOfWeek) continue;
      if (!doTimeRangesOverlap(a.startTime, a.endTime, b.startTime, b.endTime)) continue;
      assert.notEqual(a.room, b.room, `Room clash: ${a.room}`);
      assert.notEqual(a.facultyName, b.facultyName, `Faculty clash: ${a.facultyName}`);
      assert.notEqual(
        `${a.departmentCode}::${a.sectionCode}`,
        `${b.departmentCode}::${b.sectionCode}`,
        `Section clash: ${a.sectionCode}`,
      );
    }
  }

  // Each subject with 3 sessions/week should land on 3 distinct days
  const cs101Days = new Set(result.generated.filter((s) => s.courseCode === 'CS101').map((s) => s.dayOfWeek));
  assert.equal(cs101Days.size, 3);
});

test('generateConflictFreeTimetable reports unplaced sessions cleanly when capacity runs out', () => {
  const result = generateConflictFreeTimetable({
    offerings: [
      { courseOfferingId: 'o1', courseCode: 'CS101', courseTitle: 'Intro', sectionCode: 'A', departmentCode: 'CSE', facultyName: 'Dr. A' },
      { courseOfferingId: 'o2', courseCode: 'CS102', courseTitle: 'Math', sectionCode: 'B', departmentCode: 'CSE', facultyName: 'Dr. B' },
    ],
    existingSlots: [],
    rooms: ['R1'],
    days: [1],
    startHour: 9,
    endHour: 10,
    slotMinutes: 60,
    lunchHour: null,
    sessionsPerCourse: 1,
  });

  assert.equal(result.stats.placedSessions, 1);
  assert.equal(result.stats.unplacedSessions, 1);
  assert.match(result.unplaced[0].reason, /conflict-free/);
});
