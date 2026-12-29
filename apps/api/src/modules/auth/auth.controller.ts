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
import { IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';
import { Public } from './auth.decorators';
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
        admin: { email: 'admin@ckmos.local', label: 'Dev Super Admin' },
        faculty: null,
        student: null,
      };
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const [faculty, student] = await this.prisma.withTenant(tenant.id, (tx) =>
      Promise.all([
        tx.staffProfile.findFirst({
          where: { tenantId: tenant.id, isActive: true },
          orderBy: { employeeCode: 'asc' },
          select: { email: true, fullName: true, employeeCode: true, designation: true },
        }),
        tx.student.findFirst({
          where: { tenantId: tenant.id, status: 'ACTIVE' },
          orderBy: { registrationNumber: 'asc' },
          select: { email: true, fullName: true, registrationNumber: true },
        }),
      ]),
    );

    return {
      enabled: true,
      admin: { email: 'admin@ckmos.local', label: 'Super Admin' },
      faculty: faculty
        ? {
            email: faculty.email,
            label: faculty.fullName,
            code: faculty.employeeCode,
            designation: faculty.designation,
          }
        : null,
      student: student
        ? {
            email: student.email,
            registrationNumber: student.registrationNumber,
            label: student.fullName,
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
          message: 'Admin account not found. Use admin@ckmos.local for local dev sign-in.',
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

      const token = signPortalSessionToken(
        {
          sub: staff.id,
          tenantId: tenant.id,
          portal: 'faculty',
          email: staff.email,
          displayName: staff.fullName,
          roles: ['FACULTY'],
          scopes: staff.departmentId
            ? [{ scopeType: 'DEPARTMENT', scopeId: staff.departmentId }]
            : [{ scopeType: 'TENANT', scopeId: tenant.id }],
          staffId: staff.id,
        },
        secret,
      );

      return {
        token,
        portal: 'faculty' as const,
        redirectTo: '/faculty',
        user: {
          id: staff.id,
          email: staff.email,
          displayName: staff.fullName,
          roles: ['FACULTY'],
          departmentCode: staff.department?.code ?? null,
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

    const token = signPortalSessionToken(
      {
        sub: student.id,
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
        id: student.id,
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
