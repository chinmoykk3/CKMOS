import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  AttendanceSessionSummaryDto,
  AttendanceStatus,
  PaginatedResponse,
} from '@ckmos/shared-types';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthActor } from '../auth/rbac.policy';
import {
  canAccessCourseOffering,
  getActorDepartmentIds,
  resolveAccessTier,
} from '../auth/scope-filter';
import { FacultyAssignmentService } from '../staff/faculty-assignment.service';
import { TenantService } from '../tenancy/tenant.service';
import { computeAttendancePercent } from './attendance.calc';
import {
  ListAttendanceSessionsQueryDto,
  SubmitBatchAttendanceDto,
} from './dto/attendance.dto';

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
    private readonly assignments: FacultyAssignmentService,
  ) {}

  /**
   * Submits an entire class session (up to 150 students) in one atomic transaction,
   * updates denormalized student attendance rollups with one grouped query,
   * and records an audit event plus transactional outbox event ("attendance.updated").
   */
  async submitBatch(
    dto: SubmitBatchAttendanceDto,
    actor?: AuthActor,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<AttendanceSessionSummaryDto> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    const assignedIds =
      tier === 'faculty'
        ? await this.assignments.getAssignedOfferingIdsForStaff(tenant.id, actor?.staffId)
        : new Set<string>();
    const sessionDate = new Date(`${dto.sessionDate.slice(0, 10)}T00:00:00.000Z`);
    const uniqueStudentIds = Array.from(new Set(dto.records.map((r) => r.studentId)));

    if (uniqueStudentIds.length !== dto.records.length) {
      throw new BadRequestException({
        code: 'DUPLICATE_STUDENT_IN_BATCH',
        message: 'Each student may appear only once in a single attendance session batch.',
      });
    }

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const offering = await tx.courseOffering.findFirst({
        where: { id: dto.courseOfferingId, tenantId: tenant.id },
        select: { id: true, course: { select: { programme: { select: { departmentId: true } } } } },
      });
      if (!offering) {
        throw new NotFoundException({
          code: 'COURSE_OFFERING_NOT_FOUND',
          message: 'Course offering was not found in this institution.',
        });
      }

      if (
        !canAccessCourseOffering({
          actor,
          offeringId: offering.id,
          offeringDepartmentId: offering.course.programme.departmentId,
          assignedOfferingIds: assignedIds,
        })
      ) {
        throw new ForbiddenException({
          code: 'SUBJECT_NOT_ASSIGNED',
          message:
            tier === 'hod'
              ? 'HODs can only manage attendance for subjects within their own department.'
              : 'You can only submit attendance for subjects assigned to you.',
        });
      }

      const existing = await tx.attendanceSession.findUnique({
        where: {
          tenantId_courseOfferingId_sessionDate_slotNumber: {
            tenantId: tenant.id,
            courseOfferingId: dto.courseOfferingId,
            sessionDate,
            slotNumber: dto.slotNumber,
          },
        },
        select: { id: true },
      });
      if (existing) {
        throw new ConflictException({
          code: 'DUPLICATE_ATTENDANCE_SESSION',
          message: `Attendance for ${dto.sessionDate.slice(0, 10)} slot ${dto.slotNumber} was already submitted.`,
        });
      }

      const validStudents = await tx.student.findMany({
        where: { tenantId: tenant.id, id: { in: uniqueStudentIds } },
        select: { id: true },
      });
      if (validStudents.length !== uniqueStudentIds.length) {
        throw new BadRequestException({
          code: 'INVALID_STUDENT_IDS',
          message: 'One or more student IDs do not belong to this institution.',
        });
      }

      const session = await tx.attendanceSession.create({
        data: {
          tenantId: tenant.id,
          courseOfferingId: dto.courseOfferingId,
          sessionDate,
          slotNumber: dto.slotNumber,
        },
      });

      await tx.attendanceRecord.createMany({
        data: dto.records.map((entry) => ({
          tenantId: tenant.id,
          sessionId: session.id,
          studentId: entry.studentId,
          status: entry.status,
        })),
      });

      // Single grouped rollup query for affected students (avoids N+1 queries)
      const grouped = await tx.attendanceRecord.groupBy({
        by: ['studentId', 'status'],
        where: { tenantId: tenant.id, studentId: { in: uniqueStudentIds } },
        _count: { _all: true },
      });

      const countsByStudent = new Map<string, Partial<Record<AttendanceStatus, number>>>();
      for (const row of grouped) {
        const bucket = countsByStudent.get(row.studentId) ?? {};
        bucket[row.status as AttendanceStatus] = row._count._all;
        countsByStudent.set(row.studentId, bucket);
      }

      for (const studentId of uniqueStudentIds) {
        const pct = computeAttendancePercent(countsByStudent.get(studentId) ?? {});
        await tx.student.update({
          where: { id: studentId },
          data: { attendancePercent: pct },
        });
      }

      const statusCounts: Record<AttendanceStatus, number> = {
        PRESENT: 0,
        ABSENT: 0,
        EXCUSED: 0,
        LATE: 0,
      };
      for (const entry of dto.records) {
        statusCounts[entry.status] += 1;
      }
      const sessionPercent = computeAttendancePercent(statusCounts) ?? 0;

      await this.audit.record(tx, {
        tenantId: tenant.id,
        action: 'ATTENDANCE_SESSION_SUBMITTED',
        entityType: 'AttendanceSession',
        entityId: session.id,
        metadata: {
          courseOfferingId: dto.courseOfferingId,
          sessionDate: dto.sessionDate.slice(0, 10),
          slotNumber: dto.slotNumber,
          recordCount: dto.records.length,
        },
        requestId,
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: tenant.id,
          eventType: 'attendance.updated',
          correlationId: requestId || session.id,
          payload: {
            sessionId: session.id,
            courseOfferingId: dto.courseOfferingId,
            sessionDate: dto.sessionDate.slice(0, 10),
            studentCount: uniqueStudentIds.length,
            attendancePercent: sessionPercent,
          },
        },
      });

      return {
        id: session.id,
        courseOfferingId: session.courseOfferingId,
        sessionDate: dto.sessionDate.slice(0, 10),
        slotNumber: session.slotNumber,
        totalCount: dto.records.length,
        presentCount: statusCounts.PRESENT,
        absentCount: statusCounts.ABSENT,
        excusedCount: statusCounts.EXCUSED,
        lateCount: statusCounts.LATE,
        attendancePercent: sessionPercent,
        createdAt: session.createdAt.toISOString(),
      };
    });
  }

  async listSessions(
    query: ListAttendanceSessionsQueryDto,
    actor?: AuthActor,
  ): Promise<PaginatedResponse<AttendanceSessionSummaryDto>> {
    const tenant = await this.tenants.resolveActiveTenant(query.tenant);
    const { limit, cursor } = parseCursorPagination(query.limit, query.cursor);
    const tier = resolveAccessTier(actor);
    const deptIds = getActorDepartmentIds(actor);
    const assignedIds =
      tier === 'faculty'
        ? await this.assignments.getAssignedOfferingIdsForStaff(tenant.id, actor?.staffId)
        : new Set<string>();

    if (tier === 'faculty' && assignedIds.size === 0) {
      return {
        data: [],
        pagination: { nextCursor: null, hasMore: false, limit },
      };
    }

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const sessions = await tx.attendanceSession.findMany({
        where: {
          tenantId: tenant.id,
          ...(tier === 'hod'
            ? { courseOffering: { course: { programme: { departmentId: { in: deptIds } } } } }
            : tier === 'faculty'
              ? { courseOfferingId: { in: Array.from(assignedIds) } }
              : {}),
        },
        orderBy: [{ sessionDate: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      const page = buildCursorPage(sessions, limit);
      const ids = page.data.map((s) => s.id);
      const grouped =
        ids.length > 0
          ? await tx.attendanceRecord.groupBy({
              by: ['sessionId', 'status'],
              where: { tenantId: tenant.id, sessionId: { in: ids } },
              _count: { _all: true },
            })
          : [];

      const countsBySession = new Map<string, Record<AttendanceStatus, number>>();
      for (const row of grouped) {
        const bucket = countsBySession.get(row.sessionId) ?? {
          PRESENT: 0,
          ABSENT: 0,
          EXCUSED: 0,
          LATE: 0,
        };
        bucket[row.status as AttendanceStatus] = row._count._all;
        countsBySession.set(row.sessionId, bucket);
      }

      return {
        data: page.data.map((s) => {
          const counts = countsBySession.get(s.id) ?? {
            PRESENT: 0,
            ABSENT: 0,
            EXCUSED: 0,
            LATE: 0,
          };
          const total = counts.PRESENT + counts.ABSENT + counts.EXCUSED + counts.LATE;
          return {
            id: s.id,
            courseOfferingId: s.courseOfferingId,
            sessionDate: s.sessionDate.toISOString().slice(0, 10),
            slotNumber: s.slotNumber,
            totalCount: total,
            presentCount: counts.PRESENT,
            absentCount: counts.ABSENT,
            excusedCount: counts.EXCUSED,
            lateCount: counts.LATE,
            attendancePercent: computeAttendancePercent(counts) ?? 0,
            createdAt: s.createdAt.toISOString(),
          };
        }),
        pagination: page.pagination,
      };
    });
  }
}
