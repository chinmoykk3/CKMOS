import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { IsInt, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import type {
  LeaveRequestDto,
  PaginatedResponse,
  StaffProfileDto,
  TimetableSlotDto,
} from '@ckmos/shared-types';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { getActorDepartmentIds, resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import {
  CreateLeaveRequestDto,
  CreateStaffDto,
  ListStaffQueryDto,
} from './dto/staff.dto';
import { FacultyAssignmentService } from './faculty-assignment.service';
import { StaffService } from './staff.service';
import { doTimeRangesOverlap, isValidTimeRange } from './timetable.rules';

class CreateAssignmentDto {
  @IsString()
  staffId!: string;

  @IsString()
  courseOfferingId!: string;
}

class CreateTimetableSlotDto {
  @IsString()
  courseOfferingId!: string;

  @IsInt()
  @Min(1)
  @Max(6)
  dayOfWeek!: number;

  @IsString()
  startTime!: string;

  @IsString()
  endTime!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  room!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  facultyName!: string;
}

@ApiTags('staff')
@ApiBearerAuth()
@Controller('staff')
export class StaffController {
  constructor(
    private readonly staff: StaffService,
    private readonly assignments: FacultyAssignmentService,
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('overview:read')
  list(
    @Query() query: ListStaffQueryDto,
    @CurrentActor() actor: AuthActor | undefined,
  ): Promise<PaginatedResponse<StaffProfileDto>> {
    return this.staff.list(query, actor);
  }

  @Post()
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  create(
    @Body() dto: CreateStaffDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<StaffProfileDto> {
    return this.staff.create(dto, actor?.userId, req.requestId, tenant);
  }

  @Get('timetable')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  listTimetable(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenant?: string,
  ): Promise<TimetableSlotDto[]> {
    return this.staff.listTimetable(actor, tenant);
  }

  @Post('timetable')
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  async createTimetableSlot(
    @Body() dto: CreateTimetableSlotDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tier = resolveAccessTier(actor);
    if (tier !== 'admin' && tier !== 'hod') {
      throw new ForbiddenException({
        code: 'TIMETABLE_MANAGE_RESTRICTED',
        message: 'Only administrators and HODs can schedule timetable slots.',
      });
    }
    if (!isValidTimeRange(dto.startTime, dto.endTime)) {
      throw new BadRequestException({
        code: 'INVALID_TIME_RANGE',
        message: 'Use 24-hour HH:MM format with endTime after startTime.',
      });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const deptIds = getActorDepartmentIds(actor);
    const cleanRoom = dto.room.trim().toUpperCase();
    const cleanFaculty = dto.facultyName.trim();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const offering = await tx.courseOffering.findFirst({
        where: { id: dto.courseOfferingId, tenantId: tenant.id },
        include: {
          course: { select: { code: true, title: true, programme: { select: { departmentId: true } } } },
          section: { select: { code: true } },
        },
      });
      if (!offering) {
        throw new NotFoundException({ code: 'COURSE_OFFERING_NOT_FOUND', message: 'Course offering not found.' });
      }
      if (tier === 'hod' && !deptIds.includes(offering.course.programme.departmentId)) {
        throw new ForbiddenException({
          code: 'DEPARTMENT_SCOPE_MISMATCH',
          message: 'HODs can only schedule timetable slots within their own department.',
        });
      }

      const sameDaySlots = await tx.timetableSlot.findMany({
        where: { tenantId: tenant.id, dayOfWeek: dto.dayOfWeek },
        include: { courseOffering: { include: { course: { select: { code: true } } } } },
      });

      const roomConflict = sameDaySlots.find(
        (s) =>
          s.room.toUpperCase() === cleanRoom &&
          doTimeRangesOverlap(s.startTime, s.endTime, dto.startTime, dto.endTime),
      );
      if (roomConflict) {
        throw new ConflictException({
          code: 'ROOM_TIME_CONFLICT',
          message: `Room ${cleanRoom} is already booked (${roomConflict.startTime}–${roomConflict.endTime}, ${roomConflict.courseOffering.course.code}).`,
        });
      }

      const facultyConflict = sameDaySlots.find(
        (s) =>
          s.facultyName.toLowerCase() === cleanFaculty.toLowerCase() &&
          doTimeRangesOverlap(s.startTime, s.endTime, dto.startTime, dto.endTime),
      );
      if (facultyConflict) {
        throw new ConflictException({
          code: 'FACULTY_TIME_CONFLICT',
          message: `${cleanFaculty} already has a class (${facultyConflict.startTime}–${facultyConflict.endTime}, ${facultyConflict.courseOffering.course.code}).`,
        });
      }

      const created = await tx.timetableSlot.create({
        data: {
          tenantId: tenant.id,
          courseOfferingId: offering.id,
          dayOfWeek: dto.dayOfWeek,
          startTime: dto.startTime.trim(),
          endTime: dto.endTime.trim(),
          room: cleanRoom,
          facultyName: cleanFaculty,
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'TIMETABLE_SLOT_CREATED',
        entityType: 'TimetableSlot',
        entityId: created.id,
        metadata: { courseCode: offering.course.code, dayOfWeek: dto.dayOfWeek, room: cleanRoom },
        requestId: req.requestId,
      });

      return {
        id: created.id,
        courseOfferingId: offering.id,
        courseCode: offering.course.code,
        courseTitle: offering.course.title,
        sectionCode: offering.section.code,
        dayOfWeek: created.dayOfWeek,
        startTime: created.startTime,
        endTime: created.endTime,
        room: created.room,
        facultyName: created.facultyName,
      };
    });
  }

  @Delete('timetable/:id')
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  async deleteTimetableSlot(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tier = resolveAccessTier(actor);
    if (tier !== 'admin' && tier !== 'hod') {
      throw new ForbiddenException({
        code: 'TIMETABLE_MANAGE_RESTRICTED',
        message: 'Only administrators and HODs can remove timetable slots.',
      });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const deptIds = getActorDepartmentIds(actor);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const slot = await tx.timetableSlot.findFirst({
        where: { id, tenantId: tenant.id },
        include: { courseOffering: { include: { course: { include: { programme: true } } } } },
      });
      if (!slot) throw new NotFoundException({ code: 'TIMETABLE_SLOT_NOT_FOUND', message: 'Timetable slot not found.' });
      if (tier === 'hod' && !deptIds.includes(slot.courseOffering.course.programme.departmentId)) {
        throw new ForbiddenException({
          code: 'DEPARTMENT_SCOPE_MISMATCH',
          message: 'HODs can only remove timetable slots within their own department.',
        });
      }
      await tx.timetableSlot.delete({ where: { id: slot.id } });
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'TIMETABLE_SLOT_DELETED',
        entityType: 'TimetableSlot',
        entityId: slot.id,
        requestId: req.requestId,
      });
      return { id: slot.id, deleted: true };
    });
  }

  @Get('leave-requests')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  listLeaveRequests(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenant?: string,
  ): Promise<LeaveRequestDto[]> {
    return this.staff.listLeaveRequests(actor, tenant);
  }

  @Post('leave-requests')
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  createLeaveRequest(
    @Body() dto: CreateLeaveRequestDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<LeaveRequestDto> {
    return this.staff.createLeaveRequest(dto, actor, req.requestId, tenant);
  }

  @Get('assignments')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listAssignments(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.assignments.listAssignments(tenant.id, actor);
  }

  @Post('assignments')
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  async createAssignment(
    @Body() dto: CreateAssignmentDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tier = resolveAccessTier(actor);
    if (tier !== 'admin' && tier !== 'hod') {
      throw new ForbiddenException({
        code: 'ASSIGNMENT_RESTRICTED',
        message: 'Only administrators and HODs can assign subjects to faculty.',
      });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const deptIds = getActorDepartmentIds(actor);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [member, offering] = await Promise.all([
        tx.staffProfile.findFirst({
          where: { id: dto.staffId, tenantId: tenant.id },
          select: { id: true, departmentId: true, fullName: true },
        }),
        tx.courseOffering.findFirst({
          where: { id: dto.courseOfferingId, tenantId: tenant.id },
          select: { id: true, course: { select: { code: true, programme: { select: { departmentId: true } } } } },
        }),
      ]);

      if (!member) {
        throw new NotFoundException({ code: 'STAFF_NOT_FOUND', message: 'Faculty member not found.' });
      }
      if (!offering) {
        throw new NotFoundException({ code: 'COURSE_OFFERING_NOT_FOUND', message: 'Course offering not found.' });
      }

      if (
        tier === 'hod' &&
        (!deptIds.includes(member.departmentId) || !deptIds.includes(offering.course.programme.departmentId))
      ) {
        throw new ForbiddenException({
          code: 'DEPARTMENT_SCOPE_MISMATCH',
          message: 'HODs can only assign subjects and faculty within their own department.',
        });
      }

      const existing = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "FacultyAssignment"
        WHERE "tenantId" = ${tenant.id}
          AND "staffId" = ${member.id}
          AND "courseOfferingId" = ${offering.id}
        LIMIT 1
      `;
      if (existing.length > 0) {
        throw new BadRequestException({
          code: 'DUPLICATE_ASSIGNMENT',
          message: 'This subject is already assigned to that faculty member.',
        });
      }

      const inserted = await tx.$queryRaw<Array<{ id: string }>>`
        INSERT INTO "FacultyAssignment"
          ("tenantId", "staffId", "courseOfferingId", "assignedById")
        VALUES
          (${tenant.id}, ${member.id}, ${offering.id}, ${actor?.userId ?? null})
        RETURNING "id"
      `;

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'FACULTY_SUBJECT_ASSIGNED',
        entityType: 'FacultyAssignment',
        entityId: inserted[0].id,
        metadata: { staffId: member.id, staffName: member.fullName, courseCode: offering.course.code },
        requestId: req.requestId,
      });

      return { id: inserted[0].id, staffId: member.id, courseOfferingId: offering.id };
    });
  }

  @Delete('assignments/:id')
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  async removeAssignment(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tier = resolveAccessTier(actor);
    if (tier !== 'admin' && tier !== 'hod') {
      throw new ForbiddenException({
        code: 'ASSIGNMENT_RESTRICTED',
        message: 'Only administrators and HODs can remove faculty subject assignments.',
      });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const deptIds = getActorDepartmentIds(actor);

    const removed = await this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.$queryRaw<
        Array<{ id: string; staffId: string; departmentId: string }>
      >`
        SELECT fa."id", fa."staffId", sp."departmentId"
        FROM "FacultyAssignment" fa
        JOIN "StaffProfile" sp ON sp."id" = fa."staffId"
        WHERE fa."id" = ${id} AND fa."tenantId" = ${tenant.id}
        LIMIT 1
      `;
      if (!existing[0]) {
        throw new NotFoundException({ code: 'ASSIGNMENT_NOT_FOUND', message: 'Assignment not found.' });
      }
      if (tier === 'hod' && !deptIds.includes(existing[0].departmentId)) {
        throw new ForbiddenException({
          code: 'DEPARTMENT_SCOPE_MISMATCH',
          message: 'HODs can only remove assignments within their own department.',
        });
      }

      await tx.$executeRaw`
        DELETE FROM "FacultyAssignment" WHERE "id" = ${id} AND "tenantId" = ${tenant.id}
      `;
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'FACULTY_SUBJECT_UNASSIGNED',
        entityType: 'FacultyAssignment',
        entityId: id,
        requestId: req.requestId,
      });
      return true;
    });

    return { ok: removed, id };
  }
}
