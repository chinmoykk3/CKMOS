import type { AuthActor } from './rbac.policy';

export type AccessTier = 'admin' | 'hod' | 'faculty' | 'student';

const TENANT_WIDE_ROLES = new Set([
  'SUPER_ADMIN',
  'REGISTRAR',
  'AUDITOR',
  'EXAM_CONTROLLER',
  'FINANCE_OFFICER',
  'ADMISSION_OFFICER',
]);

export function resolveAccessTier(actor: AuthActor | undefined): AccessTier {
  if (!actor) return 'admin';
  if (actor.roles.some((r) => TENANT_WIDE_ROLES.has(r))) return 'admin';
  if (actor.roles.includes('HOD')) return 'hod';
  if (actor.roles.includes('FACULTY')) return 'faculty';
  return 'student';
}

/**
 * Strictly checks for the SUPER_ADMIN role (excludes REGISTRAR, HOD, FACULTY, STUDENT, etc.).
 */
export function isSuperAdmin(actor: AuthActor | undefined): boolean {
  if (!actor) return false;
  return actor.roles.includes('SUPER_ADMIN');
}

export function getActorDepartmentIds(actor: AuthActor | undefined): string[] {
  if (!actor) return [];
  return actor.scopes
    .filter((s) => s.scopeType === 'DEPARTMENT' && Boolean(s.scopeId))
    .map((s) => s.scopeId);
}

/**
 * Checks whether an actor may access/manage a course offering given its departmentId
 * and the set of offering IDs explicitly assigned to the faculty member.
 */
export function canAccessCourseOffering(params: {
  actor: AuthActor | undefined;
  offeringId: string;
  offeringDepartmentId: string;
  assignedOfferingIds: Set<string>;
}): boolean {
  const tier = resolveAccessTier(params.actor);
  if (tier === 'admin') return true;
  if (tier === 'hod') {
    const deptIds = getActorDepartmentIds(params.actor);
    return deptIds.includes(params.offeringDepartmentId);
  }
  if (tier === 'faculty') {
    return params.assignedOfferingIds.has(params.offeringId);
  }
  return false;
}
