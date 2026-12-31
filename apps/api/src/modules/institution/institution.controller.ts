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
import { randomUUID } from 'node:crypto';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import { hashPassword } from '../auth/password';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import { IdCardService } from './id-card.service';

class CreateDepartmentDto {
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;
}

class UpdateDepartmentDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsUUID()
  campusId?: string;
}

class UpdateDegreeDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  name?: string;

  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(8)
  durationYrs?: number;
}

class UpdateCourseDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title?: string;

  @IsOptional()
  @IsNumber()
  @Min(0.5)
  @Max(12)
  credits?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  semester?: number;
}

class CreateDegreeDto {
  @IsString()
  @MinLength(2)
  @MaxLength(32)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(140)
  name!: string;

  @IsUUID()
  departmentId!: string;

  @IsInt()
  @Min(1)
  @Max(8)
  durationYrs!: number;
}

class CreateCourseDto {
  @IsUUID()
  programmeId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(24)
  code!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title!: string;

  @IsNumber()
  @Min(0.5)
  @Max(12)
  credits!: number;

  @IsInt()
  @Min(1)
  @Max(12)
  semester!: number;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  sectionCode?: string;

  @IsOptional()
  @IsBoolean()
  createOffering?: boolean;
}

class CreateOrAssignHodDto {
  @IsUUID()
  departmentId!: string;

  @IsOptional()
  @IsUUID()
  existingStaffId?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  designation?: string;

  @IsOptional()
  @IsString()
  @MinLength(6)
  @MaxLength(100)
  password?: string;
}

@ApiTags('institution')
@ApiBearerAuth()
@Controller('institution')
export class InstitutionController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
    private readonly idCards: IdCardService,
  ) {}

  private assertAdmin(actor: AuthActor | undefined) {
    if (actor && resolveAccessTier(actor) !== 'admin') {
      throw new ForbiddenException({
        code: 'INSTITUTION_ADMIN_REQUIRED',
        message: 'Creating departments and assigning HODs is restricted to administrators.',
      });
    }
  }

  @Get('campuses')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listCampuses(@Query('tenant') tenantSlug?: string) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.campus.findMany({
        where: { tenantId: tenant.id },
        orderBy: { code: 'asc' },
        select: { id: true, code: true, name: true },
      });
      return { data: rows };
    });
  }

  @Get('departments')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listDepartments(@Query('tenant') tenantSlug?: string) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [departments, hodGrants] = await Promise.all([
        tx.department.findMany({
          where: { tenantId: tenant.id },
          include: {
            campus: { select: { id: true, code: true, name: true } },
            _count: { select: { students: true, staff: true, programmes: true } },
          },
          orderBy: { code: 'asc' },
        }),
        tx.scopeGrant.findMany({
          where: { tenantId: tenant.id, scopeType: 'DEPARTMENT' },
          include: {
            membership: {
              include: {
                user: { select: { email: true, displayName: true } },
                userRoles: { include: { role: { select: { code: true } } } },
              },
            },
          },
        }),
      ]);

      const hodByDept = new Map<string, { displayName: string; email: string }>();
      for (const g of hodGrants) {
        const isHod = g.membership.userRoles.some((ur) => ur.role.code === 'HOD');
        if (isHod && !hodByDept.has(g.scopeId)) {
          hodByDept.set(g.scopeId, {
            displayName: g.membership.user.displayName,
            email: g.membership.user.email,
          });
        }
      }

      return {
        data: departments.map((d) => ({
          id: d.id,
          code: d.code,
          name: d.name,
          campusId: d.campus.id,
          campusCode: d.campus.code,
          campusName: d.campus.name,
          studentCount: d._count.students,
          staffCount: d._count.staff,
          programmeCount: d._count.programmes,
          hod: hodByDept.get(d.id) ?? null,
        })),
      };
    });
  }

  @Post('departments')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async createDepartment(
    @Body() dto: CreateDepartmentDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const code = dto.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 2) {
      throw new BadRequestException({
        code: 'INVALID_DEPARTMENT_CODE',
        message: 'Department code must contain at least 2 alphanumeric characters.',
      });
    }

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const dup = await tx.department.findUnique({
        where: { tenantId_code: { tenantId: tenant.id, code } },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictException({
          code: 'DUPLICATE_DEPARTMENT_CODE',
          message: `Department code "${code}" already exists in this institution.`,
        });
      }

      let campusId = dto.campusId;
      if (campusId) {
        const campus = await tx.campus.findFirst({
          where: { id: campusId, tenantId: tenant.id },
          select: { id: true },
        });
        if (!campus) {
          throw new NotFoundException({ code: 'CAMPUS_NOT_FOUND', message: 'Campus not found.' });
        }
      } else {
        const existingCampus = await tx.campus.findFirst({
          where: { tenantId: tenant.id },
          orderBy: { createdAt: 'asc' },
          select: { id: true },
        });
        if (existingCampus) {
          campusId = existingCampus.id;
        } else {
          const createdCampus = await tx.campus.create({
            data: { tenantId: tenant.id, code: 'MAIN', name: 'Main Campus' },
            select: { id: true },
          });
          campusId = createdCampus.id;
        }
      }

      const dept = await tx.department.create({
        data: { tenantId: tenant.id, campusId, code, name: dto.name.trim() },
        include: { campus: { select: { code: true, name: true } } },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'DEPARTMENT_CREATED',
        entityType: 'Department',
        entityId: dept.id,
        metadata: { code: dept.code, name: dept.name },
        requestId: req.requestId,
      });

      return {
        id: dept.id,
        code: dept.code,
        name: dept.name,
        campusId: dept.campusId,
        campusCode: dept.campus.code,
        campusName: dept.campus.name,
        studentCount: 0,
        staffCount: 0,
        programmeCount: 0,
        hod: null,
      };
    });
  }

  @Patch('departments/:id')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async updateDepartment(
    @Param('id') id: string,
    @Body() dto: UpdateDepartmentDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.department.findFirst({
        where: { id, tenantId: tenant.id },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'DEPARTMENT_NOT_FOUND', message: 'Department not found.' });
      }
      if (dto.campusId) {
        const campus = await tx.campus.findFirst({
          where: { id: dto.campusId, tenantId: tenant.id },
          select: { id: true },
        });
        if (!campus) {
          throw new NotFoundException({ code: 'CAMPUS_NOT_FOUND', message: 'Campus not found.' });
        }
      }
      const data: Record<string, unknown> = {};
      if (dto.name !== undefined) data.name = dto.name.trim();
      if (dto.campusId !== undefined) data.campusId = dto.campusId;
      if (Object.keys(data).length === 0) {
        throw new BadRequestException({ code: 'NO_CHANGES_SUPPLIED', message: 'Provide a department name or campus to update.' });
      }
      const updated = await tx.department.update({
        where: { id: existing.id },
        data,
        include: { campus: { select: { code: true, name: true } } },
      });
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'DEPARTMENT_UPDATED',
        entityType: 'Department',
        entityId: updated.id,
        metadata: { code: updated.code, previousName: existing.name, nextName: updated.name },
        requestId: req.requestId,
      });
      return {
        id: updated.id,
        code: updated.code,
        name: updated.name,
        campusId: updated.campusId,
        campusCode: updated.campus.code,
        campusName: updated.campus.name,
      };
    });
  }

  @Delete('departments/:id')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async deleteDepartment(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.department.findFirst({
        where: { id, tenantId: tenant.id },
        include: {
          _count: { select: { students: true, staff: true, programmes: true } },
        },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'DEPARTMENT_NOT_FOUND', message: 'Department not found.' });
      }
      if (
        existing._count.students > 0 ||
        existing._count.staff > 0 ||
        existing._count.programmes > 0
      ) {
        throw new ConflictException({
          code: 'DEPARTMENT_IN_USE',
          message: `Cannot delete ${existing.code} while ${existing._count.students} student(s), ${existing._count.staff} staff member(s), or ${existing._count.programmes} degree(s) are linked.`,
        });
      }

      await tx.scopeGrant.deleteMany({
        where: { tenantId: tenant.id, scopeType: 'DEPARTMENT', scopeId: existing.id },
      });
      await tx.department.delete({ where: { id: existing.id } });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'DEPARTMENT_DELETED',
        entityType: 'Department',
        entityId: existing.id,
        metadata: { code: existing.code, name: existing.name },
        requestId: req.requestId,
      });

      return { id: existing.id, code: existing.code, deleted: true };
    });
  }

  @Get('degrees')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listDegrees(@Query('tenant') tenantSlug?: string) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.programme.findMany({
        where: { tenantId: tenant.id },
        include: {
          department: { select: { id: true, code: true, name: true } },
          _count: { select: { students: true, courses: true } },
        },
        orderBy: [{ department: { code: 'asc' } }, { code: 'asc' }],
      });
      return {
        data: rows.map((p) => ({
          id: p.id,
          code: p.code,
          name: p.name,
          durationYrs: p.durationYrs,
          departmentId: p.department.id,
          departmentCode: p.department.code,
          departmentName: p.department.name,
          studentCount: p._count.students,
          courseCount: p._count.courses,
        })),
      };
    });
  }

  @Post('degrees')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async createDegree(
    @Body() dto: CreateDegreeDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const code = dto.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 2) {
      throw new BadRequestException({
        code: 'INVALID_DEGREE_CODE',
        message: 'Degree code must contain at least 2 alphanumeric characters.',
      });
    }

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [dept, dup] = await Promise.all([
        tx.department.findFirst({
          where: { id: dto.departmentId, tenantId: tenant.id },
          select: { id: true, code: true, name: true },
        }),
        tx.programme.findUnique({
          where: { tenantId_code: { tenantId: tenant.id, code } },
          select: { id: true },
        }),
      ]);
      if (!dept) {
        throw new NotFoundException({ code: 'DEPARTMENT_NOT_FOUND', message: 'Department not found.' });
      }
      if (dup) {
        throw new ConflictException({
          code: 'DUPLICATE_DEGREE_CODE',
          message: `Degree code "${code}" already exists in this institution.`,
        });
      }

      const created = await tx.programme.create({
        data: {
          tenantId: tenant.id,
          departmentId: dept.id,
          code,
          name: dto.name.trim(),
          durationYrs: dto.durationYrs,
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'DEGREE_CREATED',
        entityType: 'Programme',
        entityId: created.id,
        metadata: { code: created.code, name: created.name, departmentCode: dept.code, durationYrs: created.durationYrs },
        requestId: req.requestId,
      });

      return {
        id: created.id,
        code: created.code,
        name: created.name,
        durationYrs: created.durationYrs,
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        studentCount: 0,
        courseCount: 0,
      };
    });
  }

  @Patch('degrees/:id')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async updateDegree(
    @Param('id') id: string,
    @Body() dto: UpdateDegreeDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.programme.findFirst({
        where: { id, tenantId: tenant.id },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'DEGREE_NOT_FOUND', message: 'Degree was not found.' });
      }
      if (dto.departmentId) {
        const dept = await tx.department.findFirst({
          where: { id: dto.departmentId, tenantId: tenant.id },
          select: { id: true },
        });
        if (!dept) {
          throw new NotFoundException({ code: 'DEPARTMENT_NOT_FOUND', message: 'Department not found.' });
        }
      }
      const data: Record<string, unknown> = {};
      if (dto.name !== undefined) data.name = dto.name.trim();
      if (dto.departmentId !== undefined) data.departmentId = dto.departmentId;
      if (dto.durationYrs !== undefined) data.durationYrs = dto.durationYrs;
      if (Object.keys(data).length === 0) {
        throw new BadRequestException({ code: 'NO_CHANGES_SUPPLIED', message: 'Provide at least one degree field to update.' });
      }
      const updated = await tx.programme.update({
        where: { id: existing.id },
        data,
        include: { department: { select: { id: true, code: true, name: true } } },
      });
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'DEGREE_UPDATED',
        entityType: 'Programme',
        entityId: updated.id,
        metadata: { code: updated.code, previousName: existing.name, nextName: updated.name, durationYrs: updated.durationYrs },
        requestId: req.requestId,
      });
      return {
        id: updated.id,
        code: updated.code,
        name: updated.name,
        durationYrs: updated.durationYrs,
        departmentId: updated.department.id,
        departmentCode: updated.department.code,
        departmentName: updated.department.name,
      };
    });
  }

  @Delete('degrees/:id')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async deleteDegree(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.programme.findFirst({
        where: { id, tenantId: tenant.id },
        include: { _count: { select: { students: true, courses: true } } },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'DEGREE_NOT_FOUND', message: 'Degree was not found.' });
      }
      if (existing._count.students > 0 || existing._count.courses > 0) {
        throw new ConflictException({
          code: 'DEGREE_IN_USE',
          message: `Cannot delete ${existing.code} while ${existing._count.students} student(s) or ${existing._count.courses} course(s) are linked.`,
        });
      }
      await tx.programme.delete({ where: { id: existing.id } });
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'DEGREE_DELETED',
        entityType: 'Programme',
        entityId: existing.id,
        metadata: { code: existing.code },
        requestId: req.requestId,
      });
      return { id: existing.id, deleted: true };
    });
  }

  @Get('courses')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listCourses(@Query('tenant') tenantSlug?: string) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.course.findMany({
        where: { tenantId: tenant.id },
        include: {
          programme: {
            select: { code: true, department: { select: { code: true } } },
          },
          _count: { select: { offerings: true } },
        },
        orderBy: [{ programme: { code: 'asc' } }, { semester: 'asc' }, { code: 'asc' }],
      });
      return {
        data: rows.map((c) => ({
          id: c.id,
          code: c.code,
          title: c.title,
          credits: Number(c.credits),
          semester: c.semester,
          programmeId: c.programmeId,
          programmeCode: c.programme.code,
          departmentCode: c.programme.department.code,
          offeringCount: c._count.offerings,
        })),
      };
    });
  }

  @Post('courses')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async createCourse(
    @Body() dto: CreateCourseDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const code = dto.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 2) {
      throw new BadRequestException({
        code: 'INVALID_COURSE_CODE',
        message: 'Course code must contain at least 2 alphanumeric characters.',
      });
    }

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [programme, dup] = await Promise.all([
        tx.programme.findFirst({
          where: { id: dto.programmeId, tenantId: tenant.id },
          include: { department: { select: { code: true } } },
        }),
        tx.course.findUnique({
          where: { tenantId_code: { tenantId: tenant.id, code } },
          select: { id: true },
        }),
      ]);
      if (!programme) {
        throw new NotFoundException({ code: 'DEGREE_NOT_FOUND', message: 'Degree/Programme not found.' });
      }
      if (dup) {
        throw new ConflictException({
          code: 'DUPLICATE_COURSE_CODE',
          message: `Course code "${code}" already exists in this institution.`,
        });
      }

      const course = await tx.course.create({
        data: {
          tenantId: tenant.id,
          programmeId: programme.id,
          code,
          title: dto.title.trim(),
          credits: dto.credits,
          semester: dto.semester,
        },
      });

      let offeringId: string | null = null;
      if (dto.createOffering !== false) {
        let term = await tx.academicTerm.findFirst({
          where: { tenantId: tenant.id, isCurrent: true },
          orderBy: { startDate: 'desc' },
        });
        if (!term) {
          term = await tx.academicTerm.findFirst({
            where: { tenantId: tenant.id },
            orderBy: { startDate: 'desc' },
          });
        }
        if (!term) {
          const year = new Date().getUTCFullYear();
          const ay = await tx.academicYear.upsert({
            where: { tenantId_label: { tenantId: tenant.id, label: `${year}-${String(year + 1).slice(-2)}` } },
            update: {},
            create: {
              tenantId: tenant.id,
              label: `${year}-${String(year + 1).slice(-2)}`,
              startDate: new Date(`${year}-07-01T00:00:00.000Z`),
              endDate: new Date(`${year + 1}-06-30T00:00:00.000Z`),
              isCurrent: true,
            },
          });
          term = await tx.academicTerm.create({
            data: {
              tenantId: tenant.id,
              academicYearId: ay.id,
              code: `TERM-${year}-1`,
              name: `Term 1 (${ay.label})`,
              startDate: new Date(`${year}-07-01T00:00:00.000Z`),
              endDate: new Date(`${year}-12-31T00:00:00.000Z`),
              isCurrent: true,
            },
          });
        }

        const sectionCode = (dto.sectionCode?.trim().toUpperCase() || 'A').replace(/[^A-Z0-9_-]/g, '') || 'A';
        const section = await tx.section.upsert({
          where: { tenantId_code: { tenantId: tenant.id, code: sectionCode } },
          update: {},
          create: { tenantId: tenant.id, code: sectionCode, capacity: 60 },
        });

        const offering = await tx.courseOffering.create({
          data: {
            tenantId: tenant.id,
            courseId: course.id,
            termId: term.id,
            sectionId: section.id,
            capacity: section.capacity,
          },
          select: { id: true },
        });
        offeringId = offering.id;
      }

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'COURSE_CREATED',
        entityType: 'Course',
        entityId: course.id,
        metadata: { code: course.code, title: course.title, programmeCode: programme.code, offeringId },
        requestId: req.requestId,
      });

      return {
        id: course.id,
        code: course.code,
        title: course.title,
        credits: Number(course.credits),
        semester: course.semester,
        programmeId: course.programmeId,
        programmeCode: programme.code,
        departmentCode: programme.department.code,
        offeringCount: offeringId ? 1 : 0,
        offeringId,
      };
    });
  }

  @Patch('courses/:id')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async updateCourse(
    @Param('id') id: string,
    @Body() dto: UpdateCourseDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.course.findFirst({
        where: { id, tenantId: tenant.id },
      });
      if (!existing) {
        throw new NotFoundException({ code: 'COURSE_NOT_FOUND', message: 'Course not found.' });
      }
      const data: Record<string, unknown> = {};
      if (dto.title !== undefined) data.title = dto.title.trim();
      if (dto.credits !== undefined) data.credits = dto.credits;
      if (dto.semester !== undefined) data.semester = dto.semester;
      if (Object.keys(data).length === 0) {
        throw new BadRequestException({ code: 'NO_CHANGES_SUPPLIED', message: 'Provide at least one course field to update.' });
      }
      const updated = await tx.course.update({
        where: { id: existing.id },
        data,
        include: { programme: { select: { code: true, department: { select: { code: true } } } } },
      });
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'COURSE_UPDATED',
        entityType: 'Course',
        entityId: updated.id,
        metadata: {
          code: updated.code,
          previousTitle: existing.title,
          nextTitle: updated.title,
          credits: Number(updated.credits),
          semester: updated.semester,
        },
        requestId: req.requestId,
      });
      return {
        id: updated.id,
        code: updated.code,
        title: updated.title,
        credits: Number(updated.credits),
        semester: updated.semester,
        programmeId: updated.programmeId,
        programmeCode: updated.programme.code,
        departmentCode: updated.programme.department.code,
      };
    });
  }

  @Delete('courses/:id')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async deleteCourse(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const course = await tx.course.findFirst({
        where: { id, tenantId: tenant.id },
        include: {
          offerings: {
            include: { _count: { select: { attendanceSessions: true, exams: true } } },
          },
        },
      });
      if (!course) {
        throw new NotFoundException({ code: 'COURSE_NOT_FOUND', message: 'Course not found.' });
      }
      const hasRecords = course.offerings.some(
        (o) => o._count.attendanceSessions > 0 || o._count.exams > 0,
      );
      if (hasRecords) {
        throw new ConflictException({
          code: 'COURSE_IN_USE',
          message: 'Cannot delete a course that already has attendance sessions or exams.',
        });
      }
      if (course.offerings.length > 0) {
        await tx.courseOffering.deleteMany({
          where: { tenantId: tenant.id, courseId: course.id },
        });
      }
      await tx.course.delete({ where: { id: course.id } });
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'COURSE_DELETED',
        entityType: 'Course',
        entityId: course.id,
        metadata: { code: course.code },
        requestId: req.requestId,
      });
      return { id: course.id, deleted: true };
    });
  }

  @Get('hods')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async listHods(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const grants = await tx.scopeGrant.findMany({
        where: { tenantId: tenant.id, scopeType: 'DEPARTMENT' },
        include: {
          membership: {
            include: {
              user: { select: { id: true, email: true, displayName: true } },
              userRoles: { include: { role: { select: { code: true } } } },
            },
          },
        },
      });
      const hodGrants = grants.filter((g) =>
        g.membership.userRoles.some((ur) => ur.role.code === 'HOD'),
      );
      const deptIds = hodGrants.map((g) => g.scopeId);
      const emails = hodGrants.map((g) => g.membership.user.email.toLowerCase());

      const [depts, staffRows] = await Promise.all([
        deptIds.length
          ? tx.department.findMany({
              where: { tenantId: tenant.id, id: { in: deptIds } },
              select: { id: true, code: true, name: true },
            })
          : [],
        emails.length
          ? tx.staffProfile.findMany({
              where: { tenantId: tenant.id, email: { in: emails } },
              select: { id: true, employeeCode: true, email: true, designation: true },
            })
          : [],
      ]);

      const deptMap = new Map(depts.map((d) => [d.id, d]));
      const staffMap = new Map(staffRows.map((s) => [s.email.toLowerCase(), s]));

      return {
        data: hodGrants.map((g) => {
          const dept = deptMap.get(g.scopeId);
          const staff = staffMap.get(g.membership.user.email.toLowerCase());
          return {
            userId: g.membership.user.id,
            staffId: staff?.id ?? null,
            employeeCode: staff?.employeeCode ?? null,
            displayName: g.membership.user.displayName,
            email: g.membership.user.email,
            designation: staff?.designation ?? 'Head of Department',
            departmentId: g.scopeId,
            departmentCode: dept?.code ?? '—',
            departmentName: dept?.name ?? '—',
          };
        }),
      };
    });
  }

  /**
   * Unassigns an HOD from a department while preserving their StaffProfile and faculty access.
   */
  @Delete('hods/:userId/:departmentId')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async unassignHod(
    @Param('userId') userId: string,
    @Param('departmentId') departmentId: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const membership = await tx.userMembership.findFirst({
        where: { tenantId: tenant.id, userId },
        include: {
          user: { select: { email: true, displayName: true } },
          userRoles: { include: { role: { select: { id: true, code: true } } } },
        },
      });
      if (!membership) {
        throw new NotFoundException({ code: 'HOD_NOT_FOUND', message: 'HOD membership not found.' });
      }

      const deletedGrant = await tx.scopeGrant.deleteMany({
        where: {
          tenantId: tenant.id,
          membershipId: membership.id,
          scopeType: 'DEPARTMENT',
          scopeId: departmentId,
        },
      });
      if (deletedGrant.count === 0) {
        throw new NotFoundException({
          code: 'HOD_ASSIGNMENT_NOT_FOUND',
          message: 'No HOD assignment found for that user and department.',
        });
      }

      const remainingGrants = await tx.scopeGrant.count({
        where: {
          tenantId: tenant.id,
          membershipId: membership.id,
          scopeType: 'DEPARTMENT',
        },
      });
      let hodRoleRemoved = false;
      if (remainingGrants === 0) {
        const hodRole = membership.userRoles.find((ur) => ur.role.code === 'HOD');
        if (hodRole) {
          await tx.userRole.delete({
            where: {
              membershipId_roleId: {
                membershipId: membership.id,
                roleId: hodRole.role.id,
              },
            },
          });
          hodRoleRemoved = true;
        }
      }

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'HOD_UNASSIGNED',
        entityType: 'UserMembership',
        entityId: membership.id,
        metadata: {
          userId,
          email: membership.user.email,
          departmentId,
          hodRoleRemoved,
        },
        requestId: req.requestId,
      });

      return { ok: true, userId, departmentId, hodRoleRemoved };
    });
  }

  /**
   * Creates a brand-new HOD (auto-allotting HOD ID + login account + digital ID Card)
   * OR promotes an existing StaffProfile to HOD for the selected department.
   */
  @Post('hods')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async createOrAssignHod(
    @Body() dto: CreateOrAssignHodDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const dept = await tx.department.findFirst({
        where: { id: dto.departmentId, tenantId: tenant.id },
      });
      if (!dept) {
        throw new NotFoundException({ code: 'DEPARTMENT_NOT_FOUND', message: 'Department not found.' });
      }

      // Ensure HOD role exists for this tenant
      const hodRole = await tx.role.upsert({
        where: { tenantId_code: { tenantId: tenant.id, code: 'HOD' } },
        update: {},
        create: {
          tenantId: tenant.id,
          code: 'HOD',
          name: 'Head of Department',
          description: 'Department-scoped faculty, attendance, exam, and approval management.',
          isSystem: true,
        },
      });

      let staff: {
        id: string;
        employeeCode: string;
        fullName: string;
        email: string;
        designation: string;
      };

      if (dto.existingStaffId) {
        const existing = await tx.staffProfile.findFirst({
          where: { id: dto.existingStaffId, tenantId: tenant.id },
        });
        if (!existing) {
          throw new NotFoundException({ code: 'STAFF_NOT_FOUND', message: 'Staff member not found.' });
        }
        staff = await tx.staffProfile.update({
          where: { id: existing.id },
          data: {
            departmentId: dept.id,
            designation: dto.designation?.trim() || 'Head of Department',
          },
        });
      } else {
        if (!dto.fullName?.trim() || !dto.email?.trim()) {
          throw new BadRequestException({
            code: 'HOD_DETAILS_REQUIRED',
            message: 'Provide fullName and email when creating a new HOD (or choose existingStaffId).',
          });
        }
        const normalizedEmail = dto.email.trim().toLowerCase();
        const dupStaff = await tx.staffProfile.findFirst({
          where: { tenantId: tenant.id, email: normalizedEmail },
          select: { id: true },
        });
        if (dupStaff) {
          throw new ConflictException({
            code: 'STAFF_EMAIL_EXISTS',
            message: `Staff profile with email "${normalizedEmail}" already exists. Use promote existing staff instead.`,
          });
        }

        const employeeCode = await this.idCards.nextAllottedId(tx, tenant.id, 'HOD', dept.code);
        staff = await tx.staffProfile.create({
          data: {
            tenantId: tenant.id,
            employeeCode,
            fullName: dto.fullName.trim(),
            email: normalizedEmail,
            departmentId: dept.id,
            designation: dto.designation?.trim() || 'Head of Department',
          },
        });
      }

      const passwordHash = dto.password ? hashPassword(dto.password) : undefined;
      const user = await tx.user.upsert({
        where: { email: staff.email.toLowerCase() },
        update: {
          displayName: staff.fullName,
          isActive: true,
          ...(passwordHash ? { passwordHash } : {}),
        },
        create: {
          oidcSubject: `local-hod-${randomUUID()}`,
          email: staff.email.toLowerCase(),
          displayName: staff.fullName,
          ...(passwordHash ? { passwordHash } : {}),
          isActive: true,
        },
      });

      const membership = await tx.userMembership.upsert({
        where: { tenantId_userId: { tenantId: tenant.id, userId: user.id } },
        update: { isActive: true },
        create: { tenantId: tenant.id, userId: user.id, isActive: true },
      });

      await tx.userRole.upsert({
        where: { membershipId_roleId: { membershipId: membership.id, roleId: hodRole.id } },
        update: {},
        create: { membershipId: membership.id, roleId: hodRole.id },
      });

      await tx.scopeGrant.upsert({
        where: {
          membershipId_scopeType_scopeId: {
            membershipId: membership.id,
            scopeType: 'DEPARTMENT',
            scopeId: dept.id,
          },
        },
        update: {},
        create: {
          tenantId: tenant.id,
          membershipId: membership.id,
          scopeType: 'DEPARTMENT',
          scopeId: dept.id,
        },
      });

      // Automatically issue a numbered HOD Digital ID Card
      const idCard = await this.idCards.issueIdCard(
        tx,
        tenant.id,
        {
          holderType: 'HOD',
          holderId: staff.id,
          holderCode: staff.employeeCode,
          holderName: staff.fullName,
          holderEmail: staff.email,
          departmentCode: dept.code,
          designationOrProgramme: staff.designation,
        },
        actor?.userId,
      );

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'HOD_ASSIGNED',
        entityType: 'Department',
        entityId: dept.id,
        metadata: {
          departmentCode: dept.code,
          staffId: staff.id,
          employeeCode: staff.employeeCode,
          cardNumber: idCard.cardNumber,
          promotedExisting: Boolean(dto.existingStaffId),
        },
        requestId: req.requestId,
      });

      return {
        staffId: staff.id,
        employeeCode: staff.employeeCode,
        displayName: staff.fullName,
        email: staff.email,
        designation: staff.designation,
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        passwordSet: Boolean(passwordHash),
        idCard,
      };
    });
  }
}
