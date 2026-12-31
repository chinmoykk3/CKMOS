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
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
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
import { getActorDepartmentIds, isSuperAdmin, resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import {
  CreateLeaveRequestDto,
  CreateStaffDto,
  ListStaffQueryDto,
  UpdateStaffDto,
} from './dto/staff.dto';
import { FacultyAssignmentService } from './faculty-assignment.service';
import { StaffService } from './staff.service';
import {
  generateConflictFreeTimetable,
  type GeneratorOffering,
} from './timetable-generator';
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

class AutoGenerateTimetableDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @IsString({ each: true })
  rooms!: string[];

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(6)
  @IsInt({ each: true })
  days?: number[];

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(6)
  sessionsPerCourse?: number;

  @IsOptional()
  @IsInt()
  @Min(6)
  @Max(18)
  startHour?: number;

  @IsOptional()
  @IsInt()
  @Min(8)
  @Max(22)
  endHour?: number;

  @IsOptional()
  @IsInt()
  @Min(30)
  @Max(180)
  slotMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(11)
  @Max(16)
  lunchHour?: number | null;

  @IsOptional()
  @IsString()
  departmentCode?: string;

  @IsOptional()
  @IsBoolean()
  replaceExisting?: boolean;

  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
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

  /**
   * Automatically generates a conflict-free weekly timetable across rooms, faculty, and sections.
   * Defaults to dryRun=true so admins/HODs can preview before committing to PostgreSQL.
   */
  @Post('timetable/generate')
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  async autoGenerateTimetable(
    @Body() dto: AutoGenerateTimetableDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tier = resolveAccessTier(actor);
    if (tier !== 'admin' && tier !== 'hod') {
      throw new ForbiddenException({
        code: 'TIMETABLE_GENERATE_RESTRICTED',
        message: 'Only administrators and HODs can auto-generate timetables.',
      });
    }
    const startHour = dto.startHour ?? 9;
    const endHour = dto.endHour ?? 16;
    if (endHour <= startHour) {
      throw new BadRequestException({
        code: 'INVALID_TIME_RANGE',
        message: 'endHour must be greater than startHour.',
      });
    }

    const dryRun = dto.dryRun ?? true;
    const replaceExisting = dto.replaceExisting ?? false;
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const deptIds = getActorDepartmentIds(actor);
    const deptFilter = dto.departmentCode?.trim().toUpperCase();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [allOfferings, allStaff, assignedRows, existingRows] = await Promise.all([
        tx.courseOffering.findMany({
          where: {
            tenantId: tenant.id,
            ...(tier === 'hod'
              ? { course: { programme: { departmentId: { in: deptIds } } } }
              : deptFilter
                ? { course: { programme: { department: { code: deptFilter } } } }
                : {}),
          },
          include: {
            course: {
              include: {
                programme: { include: { department: { select: { id: true, code: true } } } },
              },
            },
            section: { select: { code: true } },
          },
          orderBy: { createdAt: 'asc' },
        }),
        tx.staffProfile.findMany({
          where: { tenantId: tenant.id, isActive: true },
          include: { department: { select: { id: true, code: true } } },
          orderBy: { employeeCode: 'asc' },
        }),
        tx.$queryRawUnsafe<Array<{ courseOfferingId: string; fullName: string }>>(
          `SELECT fa."courseOfferingId", sp."fullName"
           FROM "FacultyAssignment" fa
           JOIN "StaffProfile" sp ON sp."id" = fa."staffId"
           WHERE fa."tenantId" = $1`,
          tenant.id,
        ),
        tx.timetableSlot.findMany({
          where: { tenantId: tenant.id },
          include: {
            courseOffering: {
              include: {
                course: {
                  include: {
                    programme: { include: { department: { select: { id: true, code: true } } } },
                  },
                },
                section: { select: { code: true } },
              },
            },
          },
        }),
      ]);

      if (allOfferings.length === 0) {
        throw new BadRequestException({
          code: 'NO_OFFERINGS_FOUND',
          message: 'No active course offerings matched this scope. Add subjects under Depts & Degrees first.',
        });
      }

      const assignedMap = new Map<string, string>();
      for (const row of assignedRows) {
        if (!assignedMap.has(row.courseOfferingId)) {
          assignedMap.set(row.courseOfferingId, row.fullName);
        }
      }

      // Track load per faculty for fair fallback assignment when an offering has no FacultyAssignment yet
      const staffLoad = new Map<string, number>();
      const generatorOfferings: GeneratorOffering[] = allOfferings.map((o) => {
        const deptId = o.course.programme.department.id;
        const deptCode = o.course.programme.department.code;
        let facultyName = assignedMap.get(o.id);
        if (!facultyName) {
          const deptStaff = allStaff.filter((s) => s.department.id === deptId);
          const pool = deptStaff.length > 0 ? deptStaff : allStaff;
          if (pool.length > 0) {
            const chosen = [...pool].sort(
              (a, b) => (staffLoad.get(a.fullName) ?? 0) - (staffLoad.get(b.fullName) ?? 0),
            )[0];
            facultyName = chosen.fullName;
          } else {
            facultyName = `${deptCode} Faculty`;
          }
        }
        staffLoad.set(facultyName, (staffLoad.get(facultyName) ?? 0) + 1);
        return {
          courseOfferingId: o.id,
          courseCode: o.course.code,
          courseTitle: o.course.title,
          sectionCode: o.section.code,
          departmentCode: deptCode,
          facultyName,
        };
      });

      const targetOfferingIds = new Set(allOfferings.map((o) => o.id));
      const slotsToKeep = replaceExisting
        ? existingRows.filter((s) => !targetOfferingIds.has(s.courseOfferingId))
        : existingRows;

      const plan = generateConflictFreeTimetable({
        offerings: generatorOfferings,
        existingSlots: slotsToKeep.map((s) => ({
          dayOfWeek: s.dayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          room: s.room,
          facultyName: s.facultyName,
          sectionKey: `${s.courseOffering.course.programme.department.code.toUpperCase()}::${s.courseOffering.section.code.toUpperCase()}`,
        })),
        rooms: dto.rooms,
        days: dto.days,
        sessionsPerCourse: dto.sessionsPerCourse ?? 3,
        startHour,
        endHour,
        slotMinutes: dto.slotMinutes ?? 60,
        lunchHour: dto.lunchHour === undefined ? 13 : dto.lunchHour,
      });

      if (!dryRun) {
        if (replaceExisting) {
          await tx.timetableSlot.deleteMany({
            where: { tenantId: tenant.id, courseOfferingId: { in: [...targetOfferingIds] } },
          });
        }
        if (plan.generated.length > 0) {
          await tx.timetableSlot.createMany({
            data: plan.generated.map((s) => ({
              tenantId: tenant.id,
              courseOfferingId: s.courseOfferingId,
              dayOfWeek: s.dayOfWeek,
              startTime: s.startTime,
              endTime: s.endTime,
              room: s.room,
              facultyName: s.facultyName,
            })),
            skipDuplicates: true,
          });
        }

        await this.audit.record(tx, {
          tenantId: tenant.id,
          actorId: actor?.userId,
          action: 'TIMETABLE_AUTO_GENERATED',
          entityType: 'TimetableSlot',
          entityId: tenant.id,
          metadata: {
            replaceExisting,
            placedSessions: plan.stats.placedSessions,
            unplacedSessions: plan.stats.unplacedSessions,
            rooms: dto.rooms.length,
            departmentFilter: deptFilter ?? (tier === 'hod' ? 'HOD_DEPT' : 'ALL'),
          },
          requestId: req.requestId,
        });
      }

      return {
        dryRun,
        replaceExisting,
        ...plan,
      };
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

  @Patch(':id')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateStaffDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<StaffProfileDto> {
    if (actor && !isSuperAdmin(actor)) {
      throw new ForbiddenException({
        code: 'SUPER_ADMIN_ONLY',
        message: 'Only administrators can update faculty records.',
      });
    }
    return this.staff.update(id, dto, actor?.userId, req.requestId, tenant);
  }

  @Delete(':id')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  remove(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    if (actor && !isSuperAdmin(actor)) {
      throw new ForbiddenException({
        code: 'SUPER_ADMIN_ONLY',
        message: 'Only administrators can delete faculty records.',
      });
    }
    return this.staff.remove(id, actor?.userId, req.requestId, tenant);
  }
}
