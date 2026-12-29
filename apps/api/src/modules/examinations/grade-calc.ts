import type { GradeBand, ResultPublicationStatus } from '@ckmos/shared-types';

/**
 * Default configurable 10-point grading scale (override per institution policy in production).
 */
export const DEFAULT_GRADE_BANDS: GradeBand[] = [
  { minPercent: 90, letter: 'O', gradePoint: 10 },
  { minPercent: 80, letter: 'A+', gradePoint: 9 },
  { minPercent: 70, letter: 'A', gradePoint: 8 },
  { minPercent: 60, letter: 'B+', gradePoint: 7 },
  { minPercent: 50, letter: 'B', gradePoint: 6 },
  { minPercent: 40, letter: 'C', gradePoint: 5 },
  { minPercent: 0, letter: 'F', gradePoint: 0 },
];

export function evaluateGrade(
  marksObtained: number,
  maxMarks: number,
  bands: GradeBand[] = DEFAULT_GRADE_BANDS,
):
  | { ok: true; percent: number; letter: string; gradePoint: number }
  | { ok: false; code: string; message: string } {
  if (!Number.isFinite(maxMarks) || maxMarks <= 0) {
    return {
      ok: false,
      code: 'INVALID_MAX_MARKS',
      message: 'maxMarks must be a positive number.',
    };
  }
  if (!Number.isFinite(marksObtained) || marksObtained < 0 || marksObtained > maxMarks) {
    return {
      ok: false,
      code: 'MARKS_OUT_OF_RANGE',
      message: `marksObtained must be between 0 and ${maxMarks}.`,
    };
  }

  const percent = Number(((marksObtained / maxMarks) * 100).toFixed(2));
  const sorted = [...bands].sort((a, b) => b.minPercent - a.minPercent);
  const matched = sorted.find((b) => percent >= b.minPercent) ?? { letter: 'F', gradePoint: 0 };

  return {
    ok: true,
    percent,
    letter: matched.letter,
    gradePoint: matched.gradePoint,
  };
}

/**
 * Enforces explicit workflow transition before results can be published.
 */
export function canPublishExamResult(
  currentStatus: ResultPublicationStatus,
  marksEntryCount: number,
): { ok: true } | { ok: false; code: string; message: string } {
  if (marksEntryCount <= 0) {
    return {
      ok: false,
      code: 'NO_MARKS_ENTERED',
      message: 'Cannot publish results before marks are submitted.',
    };
  }
  if (currentStatus === 'PUBLISHED') {
    return {
      ok: false,
      code: 'RESULT_ALREADY_PUBLISHED',
      message: 'Results for this exam have already been published.',
    };
  }
  if (currentStatus !== 'APPROVED') {
    return {
      ok: false,
      code: 'RESULT_APPROVAL_REQUIRED',
      message: `Exam results must be APPROVED before publication (current status: ${currentStatus}).`,
    };
  }
  return { ok: true };
}
