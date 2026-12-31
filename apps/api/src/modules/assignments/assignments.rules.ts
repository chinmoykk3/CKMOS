export function computeSubmissionStatus(dueDateIso: string, submittedDateIso: string): 'SUBMITTED' | 'LATE' {
  return submittedDateIso.slice(0, 10) > dueDateIso.slice(0, 10) ? 'LATE' : 'SUBMITTED';
}

export function isValidMarksAwarded(marks: number, maxMarks: number): boolean {
  return Number.isInteger(marks) && Number.isInteger(maxMarks) && marks >= 0 && marks <= maxMarks;
}
