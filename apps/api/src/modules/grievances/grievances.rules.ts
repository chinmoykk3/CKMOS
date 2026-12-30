export const GRIEVANCE_CATEGORIES = [
  'ACADEMIC',
  'EXAM',
  'FINANCE',
  'HOSTEL',
  'TRANSPORT',
  'IT',
  'GENERAL',
] as const;

export const GRIEVANCE_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;

export const GRIEVANCE_STATUSES = [
  'OPEN',
  'IN_REVIEW',
  'ESCALATED',
  'RESOLVED',
  'CLOSED',
] as const;

export type GrievanceCategory = (typeof GRIEVANCE_CATEGORIES)[number];
export type GrievancePriority = (typeof GRIEVANCE_PRIORITIES)[number];
export type GrievanceStatus = (typeof GRIEVANCE_STATUSES)[number];

const ALLOWED_TRANSITIONS: Record<GrievanceStatus, GrievanceStatus[]> = {
  OPEN: ['IN_REVIEW', 'ESCALATED', 'RESOLVED', 'CLOSED'],
  IN_REVIEW: ['ESCALATED', 'RESOLVED', 'CLOSED'],
  ESCALATED: ['IN_REVIEW', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['IN_REVIEW', 'CLOSED'],
  CLOSED: [],
};

export function canTransitionGrievanceStatus(
  from: GrievanceStatus,
  to: GrievanceStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function buildTicketNumber(
  year: number,
  category: string,
  suffix: string,
): string {
  const cat = category.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3) || 'GEN';
  const suf = suffix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || '000001';
  return `GRV${year}-${cat}-${suf}`;
}

export function defaultAssigneeRoleForCategory(category: GrievanceCategory): string {
  switch (category) {
    case 'EXAM':
      return 'EXAM_CONTROLLER';
    case 'FINANCE':
      return 'FINANCE_OFFICER';
    case 'ACADEMIC':
      return 'HOD';
    default:
      return 'REGISTRAR';
  }
}
