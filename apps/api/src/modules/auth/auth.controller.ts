import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import type { RoleTemplate, ScopeType } from '@ckmos/shared-types';
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';
import { Public } from './auth.decorators';
import { verifyPassword } from './password';
import { type PortalKind, signPortalSessionToken } from './session-token';

class CreatePortalSessionDto {
  @IsIn(['admin', 'faculty', 'student'])
  portal!: PortalKind;

  @IsString()
  @MinLength(3)
  identifier!: string;

  @IsOptional()
  @IsString()
  password?: string;
}

const ADMIN_DEMO_EMAILS = new Set([
  'admin@ckmos.local',
  'superadmin@ckmos.local',
  'registrar@ckmos.local',
]);

const ADMIN_PORTAL_ROLES = new Set<RoleTemplate>([
  'PLATFORM_OPERATOR',
  'SUPER_ADMIN',
  'REGISTRAR',
  'FINANCE_OFFICER',
  'EXAM_CONTROLLER',
  'AUDITOR',
]);

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
  ) {}

  private assertDevPortalMode() {
    const isProd = process.env.NODE_ENV === 'production';
    const authMode = this.config.get<string>('AUTH_MODE', isProd ? 'oidc' : 'dev-bypass');
    if (isProd || authMode !== 'dev-bypass') {
      throw new ForbiddenException({
        code: 'OIDC_REQUIRED',
        message: 'Local portal sign-in is disabled. Use your institution OIDC SSO provider.',
      });
    }
  }

  private getSessionSecret(): string {
    return (
      this.config.get<string>('AUTH_SESSION_SECRET') ||
      this.config.get<string>('WEBHOOK_SECRET_KEY') ||
      'ckmos-dev-only-session-secret-change-me'
    );
  }

  private verifyStoredPassword(passwordHash: string | null | undefined, password?: string) {
    if (!passwordHash) return;
    if (!password) {
      throw new UnauthorizedException({
        code: 'PASSWORD_REQUIRED',
        message: 'Password is required for this account.',
      });
    }
    if (!verifyPassword(password, passwordHash)) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      });
    }
  }

  private async findTenantUser(tenantId: string, email: string) {
    return this.prisma.user.findFirst({
      where: {
        email: { equals: email, mode: 'insensitive' },
        isActive: true,
      },
      include: {
        memberships: {
          where: { tenantId, isActive: true },
          include: {
            userRoles: { include: { role: true } },
            scopeGrants: true,
          },
        },
      },
    });
  }

  @Public()
  @Get('demo-accounts')
  @ApiQuery({ name: 'tenant', required: false })
  async getDemoAccounts(@Query('tenant') tenantSlug?: string) {
    if (process.env.NODE_ENV === 'production') {
      throw new NotFoundException();
    }
    const authMode = this.config.get<string>('AUTH_MODE', 'dev-bypass');
    if (authMode !== 'dev-bypass') {
      return { enabled: false, admin: null, faculty: null, student: null };
    }

    if (!this.prisma.isConnected) {
      return {
        enabled: true,
        admin: { email: 'admin@ckmos.local', label: 'Dev Super Admin', requiresPassword: false },
        faculty: null,
        student: null,
      };
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const [permAdmin, permFaculty, permStudent, fallbackFaculty, fallbackStudent] = await Promise.all([
      this.prisma.user.findUnique({
        where: { oidcSubject: 'local:perm-admin' },
        select: { email: true, displayName: true, passwordHash: true, isActive: true },
      }),
      this.prisma.withTenant(tenant.id, (tx) =>
        tx.staffProfile.findUnique({
          where: { tenantId_employeeCode: { tenantId: tenant.id, employeeCode: 'FAC-PERM-001' } },
          select: { email: true, fullName: true, employeeCode: true, designation: true, isActive: true },
        }),
      ),
      this.prisma.withTenant(tenant.id, (tx) =>
        tx.student.findUnique({
          where: { tenantId_registrationNumber: { tenantId: tenant.id, registrationNumber: 'CKM26-PERM-0001' } },
          select: { email: true, fullName: true, registrationNumber: true, status: true },
        }),
      ),
      this.prisma.withTenant(tenant.id, (tx) =>
        tx.staffProfile.findFirst({
          where: { tenantId: tenant.id, isActive: true },
          orderBy: { employeeCode: 'asc' },
          select: { email: true, fullName: true, employeeCode: true, designation: true },
        }),
      ),
      this.prisma.withTenant(tenant.id, (tx) =>
        tx.student.findFirst({
          where: { tenantId: tenant.id, status: 'ACTIVE' },
          orderBy: { registrationNumber: 'asc' },
          select: { email: true, fullName: true, registrationNumber: true },
        }),
      ),
    ]);

    const faculty = permFaculty?.isActive ? permFaculty : fallbackFaculty;
    const student = permStudent?.status === 'ACTIVE' ? permStudent : fallbackStudent;
    const [facultyUser, studentUser] = await Promise.all([
      faculty ? this.prisma.user.findFirst({ where: { email: { equals: faculty.email, mode: 'insensitive' } }, select: { passwordHash: true } }) : null,
      student ? this.prisma.user.findFirst({ where: { email: { equals: student.email, mode: 'insensitive' } }, select: { passwordHash: true } }) : null,
    ]);

    return {
      enabled: true,
      admin: permAdmin?.isActive
        ? {
            email: permAdmin.email,
            label: permAdmin.displayName,
            requiresPassword: Boolean(permAdmin.passwordHash),
          }
        : { email: 'admin@ckmos.local', label: 'Super Admin', requiresPassword: false },
      faculty: faculty
        ? {
            email: faculty.email,
            label: faculty.fullName,
            code: faculty.employeeCode,
            designation: faculty.designation,
            requiresPassword: Boolean(facultyUser?.passwordHash),
          }
        : null,
      student: student
        ? {
            email: student.email,
            registrationNumber: student.registrationNumber,
            label: student.fullName,
            requiresPassword: Boolean(studentUser?.passwordHash),
          }
        : null,
    };
  }

  @Public()
  @Post('session')
  @ApiQuery({ name: 'tenant', required: false })
  async createSession(
    @Body() dto: CreatePortalSessionDto,
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertDevPortalMode();
    if (!this.prisma.isConnected) {
      throw new BadRequestException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'PostgreSQL is required to verify account credentials.',
      });
    }

    const identifier = dto.identifier.trim().toLowerCase();
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const secret = this.getSessionSecret();

    if (dto.portal === 'admin') {
      const dbUser = await this.findTenantUser(tenant.id, identifier);
      const membership = dbUser?.memberships[0];
      const dbRoles = membership?.userRoles.map((ur) => ur.role.code as RoleTemplate) ?? [];
      const isDbAdmin = dbRoles.some((r) => ADMIN_PORTAL_ROLES.has(r));

      if (dbUser && membership && isDbAdmin) {
        this.verifyStoredPassword(dbUser.passwordHash, dto.password);
        const scopes = membership.scopeGrants.length > 0
          ? membership.scopeGrants.map((g) => ({
              scopeType: g.scopeType as ScopeType,
              scopeId: g.scopeId,
            }))
          : [{ scopeType: 'TENANT' as ScopeType, scopeId: tenant.id }];

        const token = signPortalSessionToken(
          {
            sub: dbUser.id,
            tenantId: tenant.id,
            portal: 'admin',
            email: dbUser.email,
            displayName: dbUser.displayName,
            roles: dbRoles,
            scopes,
          },
          secret,
        );

        return {
          token,
          portal: 'admin' as const,
          redirectTo: '/',
          user: {
            id: dbUser.id,
            email: dbUser.email,
            displayName: dbUser.displayName,
            roles: dbRoles,
          },
          tenantSlug: tenant.slug,
        };
      }

      if (!ADMIN_DEMO_EMAILS.has(identifier)) {
        const [isFaculty, isStudent] = await this.prisma.withTenant(tenant.id, (tx) =>
          Promise.all([
            tx.staffProfile.findFirst({ where: { tenantId: tenant.id, email: { equals: identifier, mode: 'insensitive' } }, select: { id: true } }),
            tx.student.findFirst({ where: { tenantId: tenant.id, OR: [{ email: { equals: identifier, mode: 'insensitive' } }, { registrationNumber: { equals: identifier, mode: 'insensitive' } }] }, select: { id: true } }),
          ]),
        );
        if (isFaculty || isStudent) {
          throw new ForbiddenException({
            code: 'PORTAL_ROLE_MISMATCH',
            message: isFaculty
              ? 'This account belongs to a Faculty member. Please sign in at /login/faculty.'
              : 'This account belongs to a Student. Please sign in at /login/student.',
          });
        }
        throw new UnauthorizedException({
          code: 'INVALID_CREDENTIALS',
          message: 'Admin account not found. Use admin@ckmos.edu (password required) or admin@ckmos.local.',
        });
      }

      const token = signPortalSessionToken(
        {
          sub: 'dev-admin',
          tenantId: tenant.id,
          portal: 'admin',
          email: identifier,
          displayName: 'Dev Super Admin',
          roles: ['SUPER_ADMIN'],
          scopes: [{ scopeType: 'TENANT', scopeId: tenant.id }],
        },
        secret,
      );

      return {
        token,
        portal: 'admin' as const,
        redirectTo: '/',
        user: {
          id: 'dev-admin',
          email: identifier,
          displayName: 'Dev Super Admin',
          roles: ['SUPER_ADMIN'],
        },
        tenantSlug: tenant.slug,
      };
    }

    if (dto.portal === 'faculty') {
      if (ADMIN_DEMO_EMAILS.has(identifier)) {
        throw new ForbiddenException({
          code: 'PORTAL_ROLE_MISMATCH',
          message: 'Administrator accounts must sign in at /login/admin.',
        });
      }

      const staff = await this.prisma.withTenant(tenant.id, (tx) =>
        tx.staffProfile.findFirst({
          where: {
            tenantId: tenant.id,
            isActive: true,
            email: { equals: identifier, mode: 'insensitive' },
          },
          include: { department: { select: { id: true, code: true, name: true } } },
        }),
      );

      if (!staff) {
        const dbUser = await this.findTenantUser(tenant.id, identifier);
        const dbRoles = dbUser?.memberships[0]?.userRoles.map((ur) => ur.role.code as RoleTemplate) ?? [];
        if (dbRoles.some((r) => ADMIN_PORTAL_ROLES.has(r))) {
          throw new ForbiddenException({
            code: 'PORTAL_ROLE_MISMATCH',
            message: 'Administrator accounts must sign in at /login/admin.',
          });
        }
        const isStudent = await this.prisma.withTenant(tenant.id, (tx) =>
          tx.student.findFirst({
            where: {
              tenantId: tenant.id,
              OR: [
                { email: { equals: identifier, mode: 'insensitive' } },
                { registrationNumber: { equals: identifier, mode: 'insensitive' } },
              ],
            },
            select: { id: true },
          }),
        );
        if (isStudent) {
          throw new ForbiddenException({
            code: 'PORTAL_ROLE_MISMATCH',
            message: 'This account belongs to a Student. Please sign in at /login/student.',
          });
        }
        throw new UnauthorizedException({
          code: 'INVALID_CREDENTIALS',
          message: 'No active faculty account matched that email address.',
        });
      }

      const dbUser = await this.findTenantUser(tenant.id, staff.email);
      this.verifyStoredPassword(dbUser?.passwordHash, dto.password);

      const membership = dbUser?.memberships[0];
      const isDesignationHod = /\bhod\b|head of department/i.test(staff.designation || '');
      const roles =
        membership && membership.userRoles.length > 0
          ? membership.userRoles.map((ur) => ur.role.code as RoleTemplate)
          : isDesignationHod
            ? (['HOD', 'FACULTY'] as RoleTemplate[])
            : (['FACULTY'] as RoleTemplate[]);
      const scopes =
        membership && membership.scopeGrants.length > 0
          ? membership.scopeGrants.map((g) => ({
              scopeType: g.scopeType as ScopeType,
              scopeId: g.scopeId,
            }))
          : staff.departmentId
            ? [{ scopeType: 'DEPARTMENT' as ScopeType, scopeId: staff.departmentId }]
            : [{ scopeType: 'TENANT' as ScopeType, scopeId: tenant.id }];

      const token = signPortalSessionToken(
        {
          sub: dbUser?.id || staff.id,
          tenantId: tenant.id,
          portal: 'faculty',
          email: staff.email,
          displayName: staff.fullName,
          roles,
          scopes,
          staffId: staff.id,
        },
        secret,
      );

      return {
        token,
        portal: 'faculty' as const,
        redirectTo: '/faculty',
        user: {
          id: dbUser?.id || staff.id,
          staffId: staff.id,
          email: staff.email,
          displayName: staff.fullName,
          roles,
          departmentCode: staff.department?.code ?? null,
          isHod: roles.includes('HOD'),
        },
        tenantSlug: tenant.slug,
      };
    }

    // Student portal
    if (ADMIN_DEMO_EMAILS.has(identifier)) {
      throw new ForbiddenException({
        code: 'PORTAL_ROLE_MISMATCH',
        message: 'Administrator accounts must sign in at /login/admin.',
      });
    }

    const student = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.student.findFirst({
        where: {
          tenantId: tenant.id,
          status: 'ACTIVE',
          OR: [
            { email: { equals: identifier, mode: 'insensitive' } },
            { registrationNumber: { equals: identifier, mode: 'insensitive' } },
          ],
        },
        include: { department: { select: { code: true } } },
      }),
    );

    if (!student) {
      const dbUser = await this.findTenantUser(tenant.id, identifier);
      const dbRoles = dbUser?.memberships[0]?.userRoles.map((ur) => ur.role.code as RoleTemplate) ?? [];
      if (dbRoles.some((r) => ADMIN_PORTAL_ROLES.has(r))) {
        throw new ForbiddenException({
          code: 'PORTAL_ROLE_MISMATCH',
          message: 'Administrator accounts must sign in at /login/admin.',
        });
      }
      const isFaculty = await this.prisma.withTenant(tenant.id, (tx) =>
        tx.staffProfile.findFirst({
          where: { tenantId: tenant.id, email: { equals: identifier, mode: 'insensitive' } },
          select: { id: true },
        }),
      );
      if (isFaculty) {
        throw new ForbiddenException({
          code: 'PORTAL_ROLE_MISMATCH',
          message: 'This account belongs to a Faculty member. Please sign in at /login/faculty.',
        });
      }
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'No active student matched that email or registration number.',
      });
    }

    const dbUser = await this.findTenantUser(tenant.id, student.email);
    this.verifyStoredPassword(dbUser?.passwordHash, dto.password);

    const token = signPortalSessionToken(
      {
        sub: dbUser?.id || student.id,
        tenantId: tenant.id,
        portal: 'student',
        email: student.email,
        displayName: student.fullName,
        roles: ['STUDENT'],
        scopes: [{ scopeType: 'STUDENT', scopeId: student.id }],
        studentId: student.id,
      },
      secret,
    );

    return {
      token,
      portal: 'student' as const,
      redirectTo: '/portal',
      user: {
        id: dbUser?.id || student.id,
        email: student.email,
        displayName: student.fullName,
        roles: ['STUDENT'],
        studentId: student.id,
        registrationNumber: student.registrationNumber,
        departmentCode: student.department?.code ?? null,
      },
      tenantSlug: tenant.slug,
    };
  }

  @Public()
  @Post('logout')
  logout() {
    return { ok: true };
  }
}
