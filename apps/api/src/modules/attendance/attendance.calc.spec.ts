import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  attendancePercentToLevel,
  buildAttendanceHeatmap,
  computeAttendancePercent,
  formatHeatmapDateLabel,
} from './attendance.calc';

describe('attendance calculations and heatmap bucketing', () => {
  it('computes attendance percent safely including excused and late', () => {
    assert.equal(computeAttendancePercent({}), null);
    assert.equal(
      computeAttendancePercent({ PRESENT: 8, LATE: 1, EXCUSED: 1, ABSENT: 0 }),
      100,
    );
    assert.equal(
      computeAttendancePercent({ PRESENT: 7, ABSENT: 3 }),
      70,
    );
    assert.equal(
      computeAttendancePercent({ PRESENT: 2, ABSENT: 1 }),
      66.67,
    );
  });

  it('maps percentages into the 5-level green heatmap ramp', () => {
    assert.equal(attendancePercentToLevel(null, false), 0);
    assert.equal(attendancePercentToLevel(60, true), 1);
    assert.equal(attendancePercentToLevel(75, true), 2);
    assert.equal(attendancePercentToLevel(88, true), 3);
    assert.equal(attendancePercentToLevel(95, true), 4);
  });

  it('builds accessible heatmap points with readable date labels', () => {
    assert.equal(formatHeatmapDateLabel('2026-03-12'), '12 Mar');
    const points = buildAttendanceHeatmap([
      { date: '2026-03-11', attended: 0, total: 0 },
      { date: '2026-03-12', attended: 57, total: 60 },
    ]);
    assert.equal(points[0].level, 0);
    assert.equal(points[0].label, '11 Mar: no sessions recorded');
    assert.equal(points[1].level, 4);
    assert.equal(points[1].label, '12 Mar: 95.0% attendance (57/60)');
  });
});
