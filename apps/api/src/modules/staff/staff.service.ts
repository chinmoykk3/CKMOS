import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type {
  LeaveRequestDto,
  PaginatedResponse,
  StaffProfileDto,
  TimetableSlotDto,
} from '@ckmos/shared-types';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { IdCardService } from '../institution/id-card.service';
import type { AuthActor } from '../auth/rbac.policy';
import { getActorDepartmentIds, resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import { FacultyAssignmentService } from './faculty-assignment.service';
import {
  CreateLeaveRequestDto,
  CreateStaffDto,
  ListStaffQueryDto,
  UpdateStaffDto,
} from './dto/staff.dto';

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
    private readonly assignments: FacultyAssignmentService,
    private readonly idCards: IdCardService,
  ) {}

  async list(
    query: ListStaffQueryDto,
    actor?: AuthActor,
  ): Promise<PaginatedResponse<StaffProfileDto>> {
    const tenant = await this.tenants.resolveActiveTenant(query.tenant);
    const { limit, cursor } = parseCursorPagination(query.limit, query.cursor);
    const search = query.search?.trim();
    const deptCode = query.department?.trim().toUpperCase();
    const tier = resolveAccessTier(actor);
    const deptIds = getActorDepartmentIds(actor);

    if (tier === 'faculty' && !actor?.staffId) {
      return { data: [], pagination: { nextCursor: null, hasMore: false, limit } };
    }

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.staffProfile.findMany({
        where: {
          tenantId: tenant.id,
          ...(tier === 'hod'
            ? { departmentId: { in: deptIds } }
            : tier === 'faculty'
              ? { id: actor?.staffId }
              : deptCode
                ? { department: { code: deptCode } }
                : {}),
          ...(search
            ? {
                OR: [
                  { fullName: { contains: search, mode: 'insensitive' } },
                  { employeeCode: { contains: search, mode: 'insensitive' } },
                  { email: { contains: search, mode: 'insensitive' } },
                  { designation: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: { department: { select: { code: true, name: true } } },
        orderBy: [{ employeeCode: 'asc' }, { id: 'asc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      const page = buildCursorPage(rows, limit);
      return {
        data: page.data.map((s) => ({
          id: s.id,
          employeeCode: s.employeeCode,
          fullName: s.fullName,
          email: s.email,
          departmentCode: s.department.code,
          departmentName: s.department.name,
          designation: s.designation,
          isActive: s.isActive,
          createdAt: s.createdAt.toISOString(),
        })),
        pagination: page.pagination,
      };
    });
  }

  async create(
    dto: CreateStaffDto,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<StaffProfileDto> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const dept = await tx.department.findFirst({
        where: { id: dto.departmentId, tenantId: tenant.id },
        select: { id: true, code: true },
      });
      if (!dept) {
        throw new NotFoundException({
          code: 'DEPARTMENT_NOT_FOUND',
          message: 'Department was not found in this institution.',
        });
      }

      const employeeCode = dto.employeeCode?.trim()
        ? dto.employeeCode.trim().toUpperCase()
        : await this.idCards.nextAllottedId(tx, tenant.id, 'FAC', dept.code);

      const dup = await tx.staffProfile.findUnique({
        where: {
          tenantId_employeeCode: { tenantId: tenant.id, employeeCode },
        },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictException({
          code: 'DUPLICATE_EMPLOYEE_CODE',
          message: `Employee code "${employeeCode}" already exists in this institution.`,
        });
      }

      const created = await tx.staffProfile.create({
        data: {
          tenantId: tenant.id,
          employeeCode,
          fullName: dto.fullName.trim(),
          email: dto.email.trim().toLowerCase(),
          departmentId: dto.departmentId,
          designation: dto.designation.trim(),
        },
        include: { department: { select: { code: true, name: true } } },
      });

      const idCard = await this.idCards.issueIdCard(
        tx,
        tenant.id,
        {
          holderType: 'FACULTY',
          holderId: created.id,
          holderCode: created.employeeCode,
          holderName: created.fullName,
          holderEmail: created.email,
          departmentCode: created.department.code,
          designationOrProgramme: created.designation,
        },
        actorId,
      );

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'STAFF_CREATED',
        entityType: 'StaffProfile',
        entityId: created.id,
        metadata: {
          employeeCode: created.employeeCode,
          designation: created.designation,
          cardNumber: idCard.cardNumber,
          autoAllottedId: !dto.employeeCode?.trim(),
        },
        requestId,
      });

      return {
        id: created.id,
        employeeCode: created.employeeCode,
        fullName: created.fullName,
        email: created.email,
        departmentCode: created.department.code,
        departmentName: created.department.name,
        designation: created.designation,
        isActive: created.isActive,
        createdAt: created.createdAt.toISOString(),
      };
    });
  }

  async listTimetable(
    actor?: AuthActor,
    tenantSlug?: string,
  ): Promise<TimetableSlotDto[]> {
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
      let studentProgrammeId: string | null = null;
      let studentDepartmentId: string | null = null;

      if (tier === 'student') {
        if (!actor?.studentId) return [];
        const student = await tx.student.findFirst({
          where: { id: actor.studentId, tenantId: tenant.id },
          select: { programmeId: true, departmentId: true },
        });
        if (!student) return [];
        studentProgrammeId = student.programmeId;
        studentDepartmentId = student.departmentId;
      }

      const baseWhere = {
        tenantId: tenant.id,
        ...(tier === 'hod'
          ? { courseOffering: { course: { programme: { departmentId: { in: deptIds } } } } }
          : tier === 'faculty'
            ? { courseOfferingId: { in: Array.from(assignedIds) } }
            : tier === 'student' && studentProgrammeId
              ? { courseOffering: { course: { programmeId: studentProgrammeId } } }
              : {}),
      };

      let rows = await tx.timetableSlot.findMany({
        where: baseWhere,
        include: {
          courseOffering: {
            include: {
              course: { select: { code: true, title: true } },
              section: { select: { code: true } },
            },
          },
        },
        orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
        take: 300,
      });

      // Fallback to department-wide classes when a student's programme has no slots assigned yet
      if (tier === 'student' && rows.length === 0 && studentDepartmentId) {
        rows = await tx.timetableSlot.findMany({
          where: {
            tenantId: tenant.id,
            courseOffering: { course: { programme: { departmentId: studentDepartmentId } } },
          },
          include: {
            courseOffering: {
              include: {
                course: { select: { code: true, title: true } },
                section: { select: { code: true } },
              },
            },
          },
          orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
          take: 300,
        });
      }

      return rows.map((slot) => ({
        id: slot.id,
        courseOfferingId: slot.courseOfferingId,
        courseCode: slot.courseOffering.course.code,
        courseTitle: slot.courseOffering.course.title,
        sectionCode: slot.courseOffering.section.code,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
        facultyName: slot.facultyName,
      }));
    });
  }

  async listLeaveRequests(
    actor?: AuthActor,
    tenantSlug?: string,
  ): Promise<LeaveRequestDto[]> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    const deptIds = getActorDepartmentIds(actor);

    if (tier === 'faculty' && !actor?.staffId) {
      return [];
    }

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.leaveRequest.findMany({
        where: {
          tenantId: tenant.id,
          ...(tier === 'hod'
            ? { staff: { departmentId: { in: deptIds } } }
            : tier === 'faculty'
              ? { staffId: actor?.staffId }
              : {}),
        },
        include: {
          staff: {
            include: { department: { select: { code: true } } },
          },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });

      return rows.map((r) => ({
        id: r.id,
        staffId: r.staffId,
        staffName: r.staff.fullName,
        departmentCode: r.staff.department.code,
        startDate: r.startDate.toISOString().slice(0, 10),
        endDate: r.endDate.toISOString().slice(0, 10),
        reason: r.reason,
        status: r.status as LeaveRequestDto['status'],
        approvalRequestId: r.approvalRequestId,
        createdAt: r.createdAt.toISOString(),
      }));
    });
  }

  async createLeaveRequest(
    dto: CreateLeaveRequestDto,
    actor?: AuthActor,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<LeaveRequestDto> {
    const actorId = actor?.userId;
    const tier = resolveAccessTier(actor);
    const deptIds = getActorDepartmentIds(actor);

    if (tier === 'faculty' && actor?.staffId && dto.staffId !== actor.staffId) {
      throw new ForbiddenException({
        code: 'LEAVE_SELF_ONLY',
        message: 'Faculty members can only submit leave requests for their own profile.',
      });
    }

    const start = new Date(`${dto.startDate.slice(0, 10)}T00:00:00.000Z`);
    const end = new Date(`${dto.endDate.slice(0, 10)}T00:00:00.000Z`);
    if (end < start) {
      throw new BadRequestException({
        code: 'INVALID_LEAVE_DATES',
        message: 'endDate must be on or after startDate.',
      });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const member = await tx.staffProfile.findFirst({
        where: { id: dto.staffId, tenantId: tenant.id },
        include: { department: { select: { code: true } } },
      });
      if (!member) {
        throw new NotFoundException({
          code: 'STAFF_NOT_FOUND',
          message: 'Faculty member was not found in this institution.',
        });
      }
      if (tier === 'hod' && !deptIds.includes(member.departmentId)) {
        throw new ForbiddenException({
          code: 'DEPARTMENT_SCOPE_MISMATCH',
          message: 'HODs can only submit leave requests for faculty in their own department.',
        });
      }

      const approval = await tx.approvalRequest.create({
        data: {
          tenantId: tenant.id,
          subject: `Leave request: ${member.fullName} (${dto.startDate.slice(0, 10)} to ${dto.endDate.slice(0, 10)})`,
          approverRole: 'HOD',
          scopeType: 'DEPARTMENT',
          scopeId: member.departmentId,
          status: 'PENDING',
          requestedById: actorId,
        },
      });

      const created = await tx.leaveRequest.create({
        data: {
          tenantId: tenant.id,
          staffId: member.id,
          startDate: start,
          endDate: end,
          reason: dto.reason.trim(),
          status: 'PENDING',
          approvalRequestId: approval.id,
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'FACULTY_LEAVE_REQUESTED',
        entityType: 'LeaveRequest',
        entityId: created.id,
        metadata: {
          staffCode: member.employeeCode,
          startDate: dto.startDate.slice(0, 10),
          endDate: dto.endDate.slice(0, 10),
          approvalRequestId: approval.id,
        },
        requestId,
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: tenant.id,
          eventType: 'leave.requested',
          correlationId: requestId || created.id,
          payload: {
            leaveRequestId: created.id,
            staffId: member.id,
            departmentCode: member.department.code,
            startDate: dto.startDate.slice(0, 10),
            endDate: dto.endDate.slice(0, 10),
          },
        },
      });

      return {
        id: created.id,
        staffId: member.id,
        staffName: member.fullName,
        departmentCode: member.department.code,
        startDate: created.startDate.toISOString().slice(0, 10),
        endDate: created.endDate.toISOString().slice(0, 10),
        reason: created.reason,
        status: created.status as LeaveRequestDto['status'],
        approvalRequestId: approval.id,
        createdAt: created.createdAt.toISOString(),
      };
    });
  }

  async update(
    id: string,
    dto: UpdateStaffDto,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<StaffProfileDto> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.staffProfile.findFirst({
        where: { id, tenantId: tenant.id },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'STAFF_NOT_FOUND',
          message: 'Faculty member was not found in this institution.',
        });
      }

      if (dto.departmentId) {
        const dept = await tx.department.findFirst({
          where: { id: dto.departmentId, tenantId: tenant.id },
          select: { id: true },
        });
        if (!dept) {
          throw new NotFoundException({
            code: 'DEPARTMENT_NOT_FOUND',
            message: 'Department was not found in this institution.',
          });
        }
      }

      const data: Record<string, unknown> = {};
      if (dto.fullName !== undefined) data.fullName = dto.fullName.trim();
      if (dto.email !== undefined) data.email = dto.email.trim().toLowerCase();
      if (dto.departmentId !== undefined) data.departmentId = dto.departmentId;
      if (dto.designation !== undefined) data.designation = dto.designation.trim();
      if (dto.isActive !== undefined) data.isActive = dto.isActive;

      if (Object.keys(data).length === 0) {
        throw new BadRequestException({
          code: 'NO_CHANGES_SUPPLIED',
          message: 'Provide at least one faculty field to update.',
        });
      }

      const updated = await tx.staffProfile.update({
        where: { id: existing.id },
        data,
        include: { department: { select: { code: true, name: true } } },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'STAFF_UPDATED',
        entityType: 'StaffProfile',
        entityId: updated.id,
        metadata: {
          employeeCode: updated.employeeCode,
          changedFields: Object.keys(data),
          previousActive: existing.isActive,
          nextActive: updated.isActive,
        },
        requestId,
      });

      return {
        id: updated.id,
        employeeCode: updated.employeeCode,
        fullName: updated.fullName,
        email: updated.email,
        departmentCode: updated.department.code,
        departmentName: updated.department.name,
        designation: updated.designation,
        isActive: updated.isActive,
        createdAt: updated.createdAt.toISOString(),
      };
    });
  }

  async remove(
    id: string,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<{ id: string; employeeCode: string; fullName: string; deleted: true; revokedIdCards: number }> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const member = await tx.staffProfile.findFirst({
        where: { id, tenantId: tenant.id },
      });
      if (!member) {
        throw new NotFoundException({
          code: 'STAFF_NOT_FOUND',
          message: 'Faculty member was not found in this institution.',
        });
      }

      const payrollRows = await tx.$queryRaw<Array<{ count: number }>>`
        SELECT COUNT(*)::int AS count FROM "PayrollSlip"
        WHERE "tenantId" = ${tenant.id} AND "staffId" = ${member.id}
      `;
      const payrollCount = payrollRows[0]?.count ?? 0;
      if (payrollCount > 0) {
        throw new ConflictException({
          code: 'STAFF_HAS_PAYROLL',
          message: `Cannot delete ${member.employeeCode} (${member.fullName}) because ${payrollCount} payroll slip(s) are linked. Payroll history is retained for audit.`,
        });
      }

      const revokedIdCards = await tx.$executeRaw`
        UPDATE "IdCard"
        SET "status" = 'REVOKED'
        WHERE "tenantId" = ${tenant.id}
          AND "holderType" IN ('FACULTY', 'HOD')
          AND "holderId" = ${member.id}
          AND "status" = 'ACTIVE'
      `;

      await tx.staffProfile.delete({ where: { id: member.id } });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'STAFF_DELETED',
        entityType: 'StaffProfile',
        entityId: member.id,
        metadata: {
          employeeCode: member.employeeCode,
          fullName: member.fullName,
          email: member.email,
          revokedIdCards,
        },
        requestId,
      });

      return {
        id: member.id,
        employeeCode: member.employeeCode,
        fullName: member.fullName,
        deleted: true,
        revokedIdCards,
      };
    });
  }
}
