import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildSequenceScopeKey,
  computeCardValidUntilIso,
  formatAllottedId,
  holderTypeToCardSegment,
} from './id-generator';

test('formatAllottedId generates zero-padded sequential IDs for students, faculty, HOD, and cards', () => {
  assert.equal(formatAllottedId('STU', '26', 'cse', 1), 'STU26-CSE-0001');
  assert.equal(formatAllottedId('FAC', '26', 'ece', 14), 'FAC26-ECE-0014');
  assert.equal(formatAllottedId('HOD', '26', 'ai-ml', 2), 'HOD26-AIML-0002');
  assert.equal(formatAllottedId('IDC', '26', holderTypeToCardSegment('HOD'), 120), 'IDC26-HOD-0120');
});

test('buildSequenceScopeKey isolates sequences per prefix, year, and department', () => {
  assert.equal(buildSequenceScopeKey('STU', '26', 'cse'), 'STU:26:CSE');
  assert.notEqual(
    buildSequenceScopeKey('HOD', '26', 'cse'),
    buildSequenceScopeKey('FAC', '26', 'cse'),
  );
});

test('computeCardValidUntilIso sets 4-year validity for students and 5-year validity for staff/HOD', () => {
  const base = new Date('2026-12-31T00:00:00.000Z');
  assert.equal(computeCardValidUntilIso('STUDENT', base), '2030-12-31');
  assert.equal(computeCardValidUntilIso('FACULTY', base), '2031-12-31');
  assert.equal(computeCardValidUntilIso('HOD', base), '2031-12-31');
});

test('formats sequential bulk ID card ranges without collisions', () => {
  const seg = holderTypeToCardSegment('STUDENT');
  const start = 15;
  const batch = Array.from({ length: 3 }, (_, i) => formatAllottedId('IDC', '26', seg, start + i));
  assert.deepEqual(batch, ['IDC26-STU-0015', 'IDC26-STU-0016', 'IDC26-STU-0017']);
});
