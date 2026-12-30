import { Injectable } from '@nestjs/common';
import type {
  CourseOfferingDto,
  DepartmentDto,
  ProgrammeDto,
} from '@ckmos/shared-types';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthActor } from '../auth/rbac.policy';
import { getActorDepartmentIds, resolveAccessTier } from '../auth/scope-filter';
import { FacultyAssignmentService } from '../staff/faculty-assignment.service';
import { TenantService } from '../tenancy/tenant.service';

@Injectable()
export class AcademicsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly assignments: FacultyAssignmentService,
  ) {}

  async listDepartments(tenantSlug?: string): Promise<DepartmentDto[]> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, (tx) =>
      tx.department.findMany({
        where: { tenantId: tenant.id },
        select: { id: true, code: true, name: true },
        orderBy: { code: 'asc' },
      }),
    );
  }

  async listProgrammes(tenantSlug?: string): Promise<ProgrammeDto[]> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.programme.findMany({
        where: { tenantId: tenant.id },
        include: { department: { select: { code: true } } },
        orderBy: { code: 'asc' },
      });
      return rows.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        departmentCode: p.department.code,
        durationYrs: p.durationYrs,
      }));
    });
  }

  async listCourseOfferings(
    actor?: AuthActor,
    tenantSlug?: string,
  ): Promise<CourseOfferingDto[]> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    const deptIds = getActorDepartmentIds(actor);
    const assignedIds =
      tier === 'faculty'
        ? await this.assignments.getAssignedOfferingIdsForStaff(tenant.id, actor?.staffId)
        : new Set<string>();

    if (tier === 'faculty' && assignedIds.size === 0) {
      return [];
    }

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.courseOffering.findMany({
        where: {
          tenantId: tenant.id,
          ...(tier === 'hod'
            ? { course: { programme: { departmentId: { in: deptIds } } } }
            : tier === 'faculty'
              ? { id: { in: Array.from(assignedIds) } }
              : {}),
        },
        include: {
          course: { select: { code: true, title: true } },
          term: { select: { code: true } },
          section: { select: { code: true } },
        },
        orderBy: [{ course: { code: 'asc' } }, { section: { code: 'asc' } }],
        take: 100,
      });
      return rows.map((o) => ({
        id: o.id,
        courseCode: o.course.code,
        courseTitle: o.course.title,
        termCode: o.term.code,
        sectionCode: o.section.code,
        capacity: o.capacity,
      }));
    });
  }
}
