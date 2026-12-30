import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';
import {
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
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
