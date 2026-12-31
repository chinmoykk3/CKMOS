export type PromotionAction = 'PROMOTE' | 'GRADUATE' | 'SKIP';

export interface PromotionCandidate {
  id: string;
  registrationNumber: string;
  fullName: string;
  departmentCode: string;
  programmeCode: string;
  programmeDurationYrs: number;
  semester: number;
  status: string;
}

export interface PromotionDecision {
  studentId: string;
  registrationNumber: string;
  fullName: string;
  departmentCode: string;
  programmeCode: string;
  currentSemester: number;
  nextSemester: number;
  currentStatus: string;
  nextStatus: string;
  action: PromotionAction;
  reason: string;
}

export interface BulkPromotionPlan {
  totalEvaluated: number;
  toPromote: PromotionDecision[];
  toGraduate: PromotionDecision[];
  skipped: PromotionDecision[];
}

export function maxSemesterForDuration(durationYrs: number): number {
  const safeYears = Number.isFinite(durationYrs) && durationYrs > 0 ? Math.floor(durationYrs) : 4;
  return Math.max(2, Math.min(12, safeYears * 2));
}

export function computeStudentPromotion(candidate: PromotionCandidate): PromotionDecision {
  const maxSem = maxSemesterForDuration(candidate.programmeDurationYrs);

  if (candidate.status !== 'ACTIVE') {
    return {
      studentId: candidate.id,
      registrationNumber: candidate.registrationNumber,
      fullName: candidate.fullName,
      departmentCode: candidate.departmentCode,
      programmeCode: candidate.programmeCode,
      currentSemester: candidate.semester,
      nextSemester: candidate.semester,
      currentStatus: candidate.status,
      nextStatus: candidate.status,
      action: 'SKIP',
      reason: `Status is ${candidate.status} (only ACTIVE students are promoted).`,
    };
  }

  if (candidate.semester >= maxSem) {
    return {
      studentId: candidate.id,
      registrationNumber: candidate.registrationNumber,
      fullName: candidate.fullName,
      departmentCode: candidate.departmentCode,
      programmeCode: candidate.programmeCode,
      currentSemester: candidate.semester,
      nextSemester: candidate.semester,
      currentStatus: candidate.status,
      nextStatus: 'GRADUATED',
      action: 'GRADUATE',
      reason: `Reached final semester (${candidate.semester}/${maxSem}).`,
    };
  }

  return {
    studentId: candidate.id,
    registrationNumber: candidate.registrationNumber,
    fullName: candidate.fullName,
    departmentCode: candidate.departmentCode,
    programmeCode: candidate.programmeCode,
    currentSemester: candidate.semester,
    nextSemester: candidate.semester + 1,
    currentStatus: candidate.status,
    nextStatus: 'ACTIVE',
    action: 'PROMOTE',
    reason: `Advances from Sem ${candidate.semester} to Sem ${candidate.semester + 1}.`,
  };
}

export function planBulkPromotion(candidates: PromotionCandidate[]): BulkPromotionPlan {
  const toPromote: PromotionDecision[] = [];
  const toGraduate: PromotionDecision[] = [];
  const skipped: PromotionDecision[] = [];

  for (const candidate of candidates) {
    const decision = computeStudentPromotion(candidate);
    if (decision.action === 'PROMOTE') toPromote.push(decision);
    else if (decision.action === 'GRADUATE') toGraduate.push(decision);
    else skipped.push(decision);
  }

  return {
    totalEvaluated: candidates.length,
    toPromote,
    toGraduate,
    skipped,
  };
}
