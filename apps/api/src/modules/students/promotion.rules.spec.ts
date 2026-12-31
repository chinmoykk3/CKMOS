import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeStudentPromotion,
  maxSemesterForDuration,
  planBulkPromotion,
} from './promotion.rules';

test('maxSemesterForDuration converts degree years to bounded semesters', () => {
  assert.equal(maxSemesterForDuration(4), 8);
  assert.equal(maxSemesterForDuration(3), 6);
  assert.equal(maxSemesterForDuration(2), 4);
  assert.equal(maxSemesterForDuration(8), 12);
  assert.equal(maxSemesterForDuration(0), 8);
});

test('computeStudentPromotion advances active students and graduates final semester', () => {
  const promoted = computeStudentPromotion({
    id: 's1',
    registrationNumber: 'STU26-CSE-0001',
    fullName: 'Ananya Iyer',
    departmentCode: 'CSE',
    programmeCode: 'BTECH-CSE',
    programmeDurationYrs: 4,
    semester: 3,
    status: 'ACTIVE',
  });
  assert.equal(promoted.action, 'PROMOTE');
  assert.equal(promoted.nextSemester, 4);
  assert.equal(promoted.nextStatus, 'ACTIVE');

  const graduated = computeStudentPromotion({
    id: 's2',
    registrationNumber: 'STU26-MCA-0002',
    fullName: 'Rohan Mehta',
    departmentCode: 'CSE',
    programmeCode: 'MCA',
    programmeDurationYrs: 2,
    semester: 4,
    status: 'ACTIVE',
  });
  assert.equal(graduated.action, 'GRADUATE');
  assert.equal(graduated.nextSemester, 4);
  assert.equal(graduated.nextStatus, 'GRADUATED');

  const skipped = computeStudentPromotion({
    id: 's3',
    registrationNumber: 'STU26-CSE-0003',
    fullName: 'Dev Patel',
    departmentCode: 'CSE',
    programmeCode: 'BTECH-CSE',
    programmeDurationYrs: 4,
    semester: 2,
    status: 'SUSPENDED',
  });
  assert.equal(skipped.action, 'SKIP');
  assert.equal(skipped.nextSemester, 2);
});

test('planBulkPromotion partitions promote, graduate, and skip buckets accurately', () => {
  const plan = planBulkPromotion([
    {
      id: '1',
      registrationNumber: 'A1',
      fullName: 'One',
      departmentCode: 'CSE',
      programmeCode: 'BCA',
      programmeDurationYrs: 3,
      semester: 1,
      status: 'ACTIVE',
    },
    {
      id: '2',
      registrationNumber: 'A2',
      fullName: 'Two',
      departmentCode: 'CSE',
      programmeCode: 'BCA',
      programmeDurationYrs: 3,
      semester: 6,
      status: 'ACTIVE',
    },
    {
      id: '3',
      registrationNumber: 'A3',
      fullName: 'Three',
      departmentCode: 'CSE',
      programmeCode: 'BCA',
      programmeDurationYrs: 3,
      semester: 6,
      status: 'GRADUATED',
    },
  ]);

  assert.equal(plan.totalEvaluated, 3);
  assert.equal(plan.toPromote.length, 1);
  assert.equal(plan.toGraduate.length, 1);
  assert.equal(plan.skipped.length, 1);
});
