import {
  BadRequestException,
  Body,
  Controller,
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
import { IsDateString, IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { getActorDepartmentIds, resolveAccessTier } from '../auth/scope-filter';
import { FacultyAssignmentService } from '../staff/faculty-assignment.service';
import { TenantService } from '../tenancy/tenant.service';
import { computeSubmissionStatus, isValidMarksAwarded } from './assignments.rules';

class CreateAssignmentDto {
  @IsString()
  courseOfferingId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  instructions!: string;

  @IsDateString()
  dueDate!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  maxMarks?: number;
}

class SubmitAssignmentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(3000)
  content!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  attachmentUrl?: string;
}

class GradeSubmissionDto {
  @IsInt()
  @Min(0)
  @Max(1000)
  marksAwarded!: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  feedback?: string;
}

function toIsoDay(val: Date | string): string {
  return val instanceof Date ? val.toISOString().slice(0, 10) : String(val).slice(0, 10);
}

@ApiTags('assignments')
@ApiBearerAuth()
@Controller('assignments')
export class AssignmentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
    private readonly facultyAssignments: FacultyAssignmentService,
  ) {}

  @Get()
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async list(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    const deptIds = getActorDepartmentIds(actor);
    const assignedIds =
      tier === 'faculty'
        ? await this.facultyAssignments.getAssignedOfferingIdsForStaff(tenant.id, actor?.staffId)
        : new Set<string>();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          courseOfferingId: string;
          courseCode: string;
          courseTitle: string;
          sectionCode: string;
          departmentId: string;
          title: string;
          instructions: string;
          dueDate: Date | string;
          maxMarks: number;
          createdByName: string;
          submissionCount: bigint | number | string;
        }>
      >(
        `SELECT a."id",a."courseOfferingId",c."code" AS "courseCode",c."title" AS "courseTitle",
                s."code" AS "sectionCode",p."departmentId",
                a."title",a."instructions",a."dueDate",a."maxMarks",a."createdByName",
                (SELECT count(*) FROM "AssignmentSubmission" sub WHERE sub."assignmentId" = a."id") AS "submissionCount"
         FROM "Assignment" a
         JOIN "CourseOffering" co ON co."id" = a."courseOfferingId"
         JOIN "Course" c ON c."id" = co."courseId"
         JOIN "Programme" p ON p."id" = c."programmeId"
         JOIN "Section" s ON s."id" = co."sectionId"
         WHERE a."tenantId" = $1
         ORDER BY a."dueDate" ASC, a."createdAt" DESC
         LIMIT 150`,
        tenant.id,
      );

      const filtered = rows.filter((r) => {
        if (tier === 'faculty') return assignedIds.has(r.courseOfferingId);
        if (tier === 'hod') return deptIds.includes(r.departmentId);
        return true;
      });

      return {
        data: filtered.map((r) => ({
          id: r.id,
          courseOfferingId: r.courseOfferingId,
          courseCode: r.courseCode,
          courseTitle: r.courseTitle,
          sectionCode: r.sectionCode,
          title: r.title,
          instructions: r.instructions,
          dueDate: toIsoDay(r.dueDate),
          maxMarks: Number(r.maxMarks),
          createdByName: r.createdByName,
          submissionCount: Number(r.submissionCount ?? 0),
        })),
      };
    });
  }

  @Post()
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  async create(
    @Body() dto: CreateAssignmentDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tier = resolveAccessTier(actor);
    if (tier === 'student') {
      throw new ForbiddenException({ code: 'STUDENT_FORBIDDEN', message: 'Students cannot create assignments.' });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const deptIds = getActorDepartmentIds(actor);
    const assignedIds =
      tier === 'faculty'
        ? await this.facultyAssignments.getAssignedOfferingIdsForStaff(tenant.id, actor?.staffId)
        : new Set<string>();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const offering = await tx.courseOffering.findFirst({
        where: { id: dto.courseOfferingId, tenantId: tenant.id },
        include: { course: { include: { programme: true } } },
      });
      if (!offering) throw new NotFoundException({ code: 'COURSE_OFFERING_NOT_FOUND', message: 'Course offering not found.' });
      if (tier === 'faculty' && !assignedIds.has(offering.id)) {
        throw new ForbiddenException({ code: 'SUBJECT_NOT_ASSIGNED', message: 'Faculty can only post assignments for assigned subjects.' });
      }
      if (tier === 'hod' && !deptIds.includes(offering.course.programme.departmentId)) {
        throw new ForbiddenException({ code: 'DEPARTMENT_SCOPE_MISMATCH', message: 'HODs can only post assignments within their own department.' });
      }

      const dueIso = dto.dueDate.slice(0, 10);
      const maxMarks = dto.maxMarks ?? 100;
      const inserted = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO "Assignment" ("tenantId","courseOfferingId","title","instructions","dueDate","maxMarks","createdByEmail","createdByName")
         VALUES ($1,$2,$3,$4,$5::date,$6,$7,$8) RETURNING "id"`,
        tenant.id,
        offering.id,
        dto.title.trim(),
        dto.instructions.trim(),
        dueIso,
        maxMarks,
        (actor?.email || 'faculty@ckmos.edu').toLowerCase(),
        actor?.displayName || actor?.email || 'Faculty',
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'ASSIGNMENT_CREATED',
        entityType: 'Assignment',
        entityId: inserted[0].id,
        metadata: { courseCode: offering.course.code, title: dto.title.trim() },
        requestId: req.requestId,
      });
      return { id: inserted[0].id, title: dto.title.trim(), courseCode: offering.course.code, dueDate: dueIso, maxMarks };
    });
  }

  @Get(':id/submissions')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listSubmissions(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses = ['"tenantId" = $1', '"assignmentId" = $2'];
      const params: unknown[] = [tenant.id, id];
      if (actor && tier === 'student') {
        params.push(actor.email.toLowerCase());
        clauses.push(`lower("studentEmail") = $${params.length}`);
      }
      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          assignmentId: string;
          studentEmail: string;
          studentName: string;
          content: string;
          attachmentUrl: string | null;
          status: string;
          marksAwarded: number | null;
          feedback: string | null;
          submittedAt: Date;
        }>
      >(
        `SELECT "id","assignmentId","studentEmail","studentName","content","attachmentUrl",
                "status","marksAwarded","feedback","submittedAt"
         FROM "AssignmentSubmission"
         WHERE ${clauses.join(' AND ')}
         ORDER BY "submittedAt" DESC`,
        ...params,
      );
      return {
        data: rows.map((r) => ({
          ...r,
          marksAwarded: r.marksAwarded !== null ? Number(r.marksAwarded) : null,
          submittedAt: r.submittedAt instanceof Date ? r.submittedAt.toISOString() : String(r.submittedAt),
        })),
      };
    });
  }

  @Post(':id/submit')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async submit(
    @Param('id') id: string,
    @Body() dto: SubmitAssignmentDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const email = (actor?.email || 'student@ckmos.edu').toLowerCase();
    const name = actor?.displayName || email;
    const todayIso = new Date().toISOString().slice(0, 10);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const aRows = await tx.$queryRawUnsafe<Array<{ id: string; dueDate: Date | string }>>(
        `SELECT "id","dueDate" FROM "Assignment" WHERE "tenantId" = $1 AND "id" = $2 LIMIT 1`,
        tenant.id,
        id,
      );
      if (!aRows[0]) throw new NotFoundException({ code: 'ASSIGNMENT_NOT_FOUND', message: 'Assignment not found.' });
      const status = computeSubmissionStatus(toIsoDay(aRows[0].dueDate), todayIso);

      const saved = await tx.$queryRawUnsafe<Array<{ id: string; status: string }>>(
        `INSERT INTO "AssignmentSubmission" ("tenantId","assignmentId","studentEmail","studentName","content","attachmentUrl","status","submittedAt")
         VALUES ($1,$2,$3,$4,$5,$6,$7,now())
         ON CONFLICT ("tenantId","assignmentId","studentEmail")
         DO UPDATE SET "content" = EXCLUDED."content", "attachmentUrl" = EXCLUDED."attachmentUrl", "status" = EXCLUDED."status", "submittedAt" = now()
         RETURNING "id","status"`,
        tenant.id,
        id,
        email,
        name,
        dto.content.trim(),
        dto.attachmentUrl?.trim() || null,
        status,
      );
      return { id: saved[0].id, assignmentId: id, status: saved[0].status };
    });
  }

  @Post('submissions/:subId/grade')
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  async grade(
    @Param('subId') subId: string,
    @Body() dto: GradeSubmissionDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tier = resolveAccessTier(actor);
    if (tier === 'student') {
      throw new ForbiddenException({ code: 'STUDENT_FORBIDDEN', message: 'Students cannot grade submissions.' });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<Array<{ id: string; maxMarks: number }>>(
        `SELECT sub."id", a."maxMarks"
         FROM "AssignmentSubmission" sub
         JOIN "Assignment" a ON a."id" = sub."assignmentId"
         WHERE sub."tenantId" = $1 AND sub."id" = $2 LIMIT 1`,
        tenant.id,
        subId,
      );
      if (!rows[0]) throw new NotFoundException({ code: 'SUBMISSION_NOT_FOUND', message: 'Submission not found.' });
      if (!isValidMarksAwarded(dto.marksAwarded, Number(rows[0].maxMarks))) {
        throw new BadRequestException({
          code: 'INVALID_MARKS',
          message: `Marks must be an integer between 0 and ${rows[0].maxMarks}.`,
        });
      }
      await tx.$queryRawUnsafe(
        `UPDATE "AssignmentSubmission"
         SET "status" = 'GRADED', "marksAwarded" = $3, "feedback" = $4, "gradedAt" = now()
         WHERE "tenantId" = $1 AND "id" = $2`,
        tenant.id,
        subId,
        dto.marksAwarded,
        dto.feedback?.trim() || null,
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'ASSIGNMENT_GRADED',
        entityType: 'AssignmentSubmission',
        entityId: subId,
        metadata: { marksAwarded: dto.marksAwarded },
        requestId: req.requestId,
      });
      return { id: subId, status: 'GRADED', marksAwarded: dto.marksAwarded };
    });
  }
}
