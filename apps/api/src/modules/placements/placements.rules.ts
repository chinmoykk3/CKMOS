export const APPLICATION_STATUSES = [
  'APPLIED',
  'SHORTLISTED',
  'OFFERED',
  'REJECTED',
  'ACCEPTED',
] as const;

export type PlacementApplicationStatus = (typeof APPLICATION_STATUSES)[number];

const ALLOWED_TRANSITIONS: Record<PlacementApplicationStatus, PlacementApplicationStatus[]> = {
  APPLIED: ['SHORTLISTED', 'OFFERED', 'REJECTED'],
  SHORTLISTED: ['OFFERED', 'REJECTED'],
  OFFERED: ['ACCEPTED', 'REJECTED'],
  ACCEPTED: [],
  REJECTED: [],
};

export function canTransitionApplicationStatus(
  from: PlacementApplicationStatus,
  to: PlacementApplicationStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function isDepartmentEligible(
  eligibleDepts: string[],
  studentDeptCode: string | null | undefined,
): boolean {
  if (eligibleDepts.length === 0) return true; // Open to all departments
  if (!studentDeptCode) return false;
  const target = studentDeptCode.trim().toUpperCase();
  return eligibleDepts.some((d) => d.trim().toUpperCase() === target);
}

export function buildDriveCode(year: number, companyName: string, suffix: string): string {
  const co = companyName.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5) || 'COMP';
  const suf = suffix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || '01';
  return `PLC${year}-${co}-${suf}`;
}
