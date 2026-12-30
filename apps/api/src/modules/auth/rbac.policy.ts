import type { RoleTemplate, ScopeType } from '@ckmos/shared-types';

export type CkmosPermission =
  | 'overview:read'
  | 'student:read'
  | 'student:write'
  | 'student:bulk_import'
  | 'attendance:read'
  | 'attendance:write'
  | 'finance:read'
  | 'finance:invoice_generate'
  | 'finance:payment_verify'
  | 'finance:refund'
  | 'exam:read'
  | 'exam:marks_write'
  | 'exam:result_publish'
  | 'webhook:manage'
  | 'workflow:manage'
  | 'audit:read'
  | 'tenant:manage';

export interface ActorScope {
  scopeType: ScopeType;
  scopeId: string;
}

export interface AuthActor {
  userId: string;
  oidcSubject: string;
  email: string;
  displayName: string;
  tenantId: string;
  roles: RoleTemplate[];
  scopes: ActorScope[];
  studentId?: string;
  staffId?: string;
}

export interface ResourceContext {
  tenantId: string;
  campusId?: string;
  departmentId?: string;
  programmeId?: string;
  courseOfferingId?: string;
  studentId?: string;
}

/**
 * Default permission matrix for role templates.
 * Note: PLATFORM_OPERATOR is intentionally excluded from tenant student/academic/finance records.
 */
export const ROLE_PERMISSION_MATRIX: Record<RoleTemplate, CkmosPermission[]> = {
  PLATFORM_OPERATOR: ['tenant:manage', 'audit:read'],
  SUPER_ADMIN: [
    'overview:read',
    'student:read',
    'student:write',
    'student:bulk_import',
    'attendance:read',
    'attendance:write',
    'finance:read',
    'finance:invoice_generate',
    'finance:payment_verify',
    'finance:refund',
    'exam:read',
    'exam:marks_write',
    'exam:result_publish',
    'webhook:manage',
    'workflow:manage',
    'audit:read',
    'tenant:manage',
  ],
  REGISTRAR: [
    'overview:read',
    'student:read',
    'student:write',
    'student:bulk_import',
    'attendance:read',
    'exam:read',
    'workflow:manage',
    'audit:read',
  ],
  HOD: [
    'overview:read',
    'student:read',
    'attendance:read',
    'attendance:write',
    'exam:read',
    'workflow:manage',
  ],
  FACULTY: [
    'overview:read',
    'student:read',
    'attendance:read',
    'attendance:write',
    'exam:read',
    'exam:marks_write',
  ],
  EXAM_CONTROLLER: [
    'overview:read',
    'student:read',
    'exam:read',
    'exam:marks_write',
    'exam:result_publish',
    'audit:read',
  ],
  FINANCE_OFFICER: [
    'overview:read',
    'student:read',
    'finance:read',
    'finance:invoice_generate',
    'finance:payment_verify',
    'finance:refund',
    'audit:read',
  ],
  ADMISSION_OFFICER: ['overview:read', 'student:read', 'student:write', 'student:bulk_import'],
  HR_OFFICER: ['overview:read'],
  LIBRARIAN: ['overview:read', 'student:read'],
  HOSTEL_WARDEN: ['overview:read', 'student:read'],
  TRANSPORT_MANAGER: ['overview:read', 'student:read'],
  STUDENT: ['overview:read', 'student:read', 'attendance:read', 'finance:read', 'exam:read'],
  GUARDIAN: ['overview:read', 'attendance:read', 'finance:read', 'exam:read'],
  AUDITOR: ['overview:read', 'student:read', 'attendance:read', 'finance:read', 'exam:read', 'audit:read'],
};

export function hasPermission(actor: AuthActor, permission: CkmosPermission): boolean {
  return actor.roles.some((role) => ROLE_PERMISSION_MATRIX[role]?.includes(permission));
}

export function hasAllPermissions(actor: AuthActor, required: CkmosPermission[]): boolean {
  return required.every((perm) => hasPermission(actor, perm));
}

/**
 * Enforces tenant isolation + contextual scope checks (campus, department, programme, student self-access).
 */
export function hasScopeAccess(actor: AuthActor, resource: ResourceContext): boolean {
  // Absolute tenant boundary — never allow cross-tenant access
  if (actor.tenantId !== resource.tenantId) {
    return false;
  }

  // Tenant-wide roles with explicit TENANT scope grant (or SUPER_ADMIN/REGISTRAR/AUDITOR)
  if (actor.scopes.some((s) => s.scopeType === 'TENANT' && s.scopeId === resource.tenantId)) {
    return true;
  }

  // Student self-record check
  if (
    actor.roles.length === 1 &&
    actor.roles[0] === 'STUDENT' &&
    actor.studentId &&
    resource.studentId
  ) {
    return actor.studentId === resource.studentId;
  }

  return actor.scopes.some((scope) => {
    switch (scope.scopeType) {
      case 'CAMPUS':
        return Boolean(resource.campusId && scope.scopeId === resource.campusId);
      case 'DEPARTMENT':
        return Boolean(resource.departmentId && scope.scopeId === resource.departmentId);
      case 'PROGRAMME':
        return Boolean(resource.programmeId && scope.scopeId === resource.programmeId);
      case 'COURSE_OFFERING':
        return Boolean(
          resource.courseOfferingId && scope.scopeId === resource.courseOfferingId,
        );
      case 'STUDENT':
        return Boolean(resource.studentId && scope.scopeId === resource.studentId);
      default:
        return false;
    }
  });
}
