import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { canPublishExamResult, evaluateGrade } from './grade-calc';

describe('examination grading and publication guard', () => {
  it('evaluates configurable grade bands and blocks out-of-range marks', () => {
    const top = evaluateGrade(94, 100);
    assert.equal(top.ok, true);
    if (top.ok) {
      assert.equal(top.letter, 'O');
      assert.equal(top.gradePoint, 10);
    }

    const fail = evaluateGrade(18, 50);
    assert.equal(fail.ok, true);
    if (fail.ok) {
      assert.equal(fail.percent, 36);
      assert.equal(fail.letter, 'F');
      assert.equal(fail.gradePoint, 0);
    }

    const high = evaluateGrade(101, 100);
    assert.equal(high.ok, false);
    const neg = evaluateGrade(-1, 100);
    assert.equal(neg.ok, false);
  });

  it('requires APPROVED status and marks entries before publication', () => {
    assert.equal(canPublishExamResult('APPROVED', 0).ok, false);
    assert.equal(canPublishExamResult('DRAFT', 40).ok, false);
    assert.equal(canPublishExamResult('SUBMITTED', 40).ok, false);
    assert.equal(canPublishExamResult('PUBLISHED', 40).ok, false);
    assert.equal(canPublishExamResult('APPROVED', 40).ok, true);
  });
});
