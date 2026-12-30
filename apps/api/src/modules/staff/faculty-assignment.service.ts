import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthActor } from '../auth/rbac.policy';
import {
  getActorDepartmentIds,
  resolveAccessTier,
} from '../auth/scope-filter';

export interface FacultyAssignmentView {
  id: string;
  staffId: string;
  staffName: string;
  employeeCode: string;
  departmentCode: string;
  courseOfferingId: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
  createdAt: string;
}

@Injectable()
export class FacultyAssignmentService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Returns the set of courseOfferingIds explicitly assigned to the given staff member.
   */
  async getAssignedOfferingIdsForStaff(
    tenantId: string,
    staffId: string | undefined,
  ): Promise<Set<string>> {
    if (!staffId) return new Set();
    const rows = await this.prisma.withTenant(tenantId, (tx) =>
      tx.$queryRaw<Array<{ courseOfferingId: string }>>`
        SELECT "courseOfferingId"
        FROM "FacultyAssignment"
        WHERE "tenantId" = ${tenantId} AND "staffId" = ${staffId}
      `,
    );
    return new Set(rows.map((r) => r.courseOfferingId));
  }

  async listAssignments(
    tenantId: string,
    actor: AuthActor | undefined,
  ): Promise<FacultyAssignmentView[]> {
    const tier = resolveAccessTier(actor);
    const deptIds = getActorDepartmentIds(actor);

    const rows = await this.prisma.withTenant(tenantId, (tx) =>
      tx.$queryRaw<
        Array<{
          id: string;
          staffId: string;
          staffName: string;
          employeeCode: string;
          departmentId: string;
          departmentCode: string;
          courseOfferingId: string;
          courseCode: string;
          courseTitle: string;
          sectionCode: string;
          createdAt: Date;
        }>
      >`
        SELECT
          fa."id",
          fa."staffId",
          sp."fullName" AS "staffName",
          sp."employeeCode",
          sp."departmentId",
          d."code" AS "departmentCode",
          fa."courseOfferingId",
          c."code" AS "courseCode",
          c."title" AS "courseTitle",
          sec."code" AS "sectionCode",
          fa."createdAt"
        FROM "FacultyAssignment" fa
        JOIN "StaffProfile" sp ON sp."id" = fa."staffId"
        JOIN "Department" d ON d."id" = sp."departmentId"
        JOIN "CourseOffering" co ON co."id" = fa."courseOfferingId"
        JOIN "Course" c ON c."id" = co."courseId"
        JOIN "Section" sec ON sec."id" = co."sectionId"
        WHERE fa."tenantId" = ${tenantId}
        ORDER BY d."code" ASC, sp."fullName" ASC, c."code" ASC
      `,
    );

    return rows
      .filter((r) => {
        if (tier === 'admin') return true;
        if (tier === 'hod') return deptIds.includes(r.departmentId);
        if (tier === 'faculty') return Boolean(actor?.staffId && r.staffId === actor.staffId);
        return false;
      })
      .map((r) => ({
        id: r.id,
        staffId: r.staffId,
        staffName: r.staffName,
        employeeCode: r.employeeCode,
        departmentCode: r.departmentCode,
        courseOfferingId: r.courseOfferingId,
        courseCode: r.courseCode,
        courseTitle: r.courseTitle,
        sectionCode: r.sectionCode,
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      }));
  }
}
