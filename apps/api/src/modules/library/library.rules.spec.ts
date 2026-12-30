import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canIssueBook,
  computeDueDateIso,
  computeLibraryFinePaise,
  computeOverdueDays,
} from './library.rules';

test('computeOverdueDays returns zero for early or on-time returns', () => {
  assert.equal(computeOverdueDays('2026-12-15', '2026-12-10'), 0);
  assert.equal(computeOverdueDays('2026-12-15', '2026-12-15'), 0);
  assert.equal(computeOverdueDays('2026-12-15', '2026-12-19'), 4);
});

test('computeLibraryFinePaise calculates integer paise fines without floats', () => {
  assert.equal(computeLibraryFinePaise('2026-12-15', '2026-12-15'), 0n);
  assert.equal(computeLibraryFinePaise('2026-12-15', '2026-12-18'), 3000n); // 3 days * ₹10
  assert.equal(computeLibraryFinePaise('2026-12-15', '2026-12-20', 2500n), 12500n);
});

test('canIssueBook and computeDueDateIso enforce copy availability and date math', () => {
  assert.equal(canIssueBook(1), true);
  assert.equal(canIssueBook(0), false);
  assert.equal(canIssueBook(-1), false);
  assert.equal(computeDueDateIso('2026-12-01', 14), '2026-12-15');
});
