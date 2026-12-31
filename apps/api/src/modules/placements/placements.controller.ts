import {
  BadRequestException,
  Body,
  ConflictException,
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
import { formatMinorUnits } from '@ckmos/design-tokens';
import type { Request } from 'express';
import { randomBytes } from 'node:crypto';
import {
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import {
  APPLICATION_STATUSES,
  buildDriveCode,
  canTransitionApplicationStatus,
  isDepartmentEligible,
  type PlacementApplicationStatus,
} from './placements.rules';

class CreateDriveDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  companyName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  roleTitle!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  location?: string;

  @IsOptional()
  @IsString()
  packagePaise?: string; // Annual CTC in integer paise

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  eligibleDepts?: string[];

  @IsDateString()
  driveDate!: string;
}

class TransitionApplicationDto {
  @IsIn(APPLICATION_STATUSES)
  status!: PlacementApplicationStatus;

  @IsOptional()
  @IsString()
  offerPaise?: string;
}

function toIsoDay(val: Date | string): string {
  return val instanceof Date ? val.toISOString().slice(0, 10) : String(val).slice(0, 10);
}

@ApiTags('placements')
@ApiBearerAuth()
@Controller('placements')
export class PlacementsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  private assertAdmin(actor: AuthActor | undefined) {
    if (actor && resolveAccessTier(actor) !== 'admin') {
      throw new ForbiddenException({
        code: 'PLACEMENT_ADMIN_REQUIRED',
        message: 'Creating drives and updating candidate stages is restricted to administrators.',
      });
    }
  }

  @Get('drives')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  async listDrives(
    @Query('status') statusRaw?: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    const statusFilter = statusRaw?.trim().toUpperCase();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses = ['"tenantId" = $1'];
      const params: unknown[] = [tenant.id];
      if (statusFilter && statusFilter !== 'ALL') {
        params.push(statusFilter);
        clauses.push(`"status" = $${params.length}`);
      }
      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          driveCode: string;
          companyName: string;
          roleTitle: string;
          location: string;
          packagePaise: bigint | string | number;
          eligibleDepts: string[];
          driveDate: Date | string;
          status: string;
          createdAt: Date;
        }>
      >(
        `SELECT "id","driveCode","companyName","roleTitle","location","packagePaise",
                "eligibleDepts","driveDate","status","createdAt"
         FROM "PlacementDrive"
         WHERE ${clauses.join(' AND ')}
         ORDER BY "driveDate" ASC`,
        ...params,
      );
      return {
        data: rows.map((r) => {
          const pkg = BigInt(r.packagePaise ?? 0);
          return {
            id: r.id,
            driveCode: r.driveCode,
            companyName: r.companyName,
            roleTitle: r.roleTitle,
            location: r.location,
            packagePaise: pkg.toString(),
            displayPackage: formatMinorUnits(pkg, currency),
            eligibleDepts: r.eligibleDepts ?? [],
            driveDate: toIsoDay(r.driveDate),
            status: r.status,
            createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
          };
        }),
      };
    });
  }

  @Post('drives')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async createDrive(
    @Body() dto: CreateDriveDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const rawPkg = dto.packagePaise?.trim() || '0';
    if (!/^\d+$/.test(rawPkg)) {
      throw new BadRequestException({
        code: 'INVALID_PACKAGE',
        message: 'packagePaise must be a non-negative integer.',
      });
    }
    const pkg = BigInt(rawPkg);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    const eligibleDepts = (dto.eligibleDepts ?? [])
      .map((d) => d.trim().toUpperCase())
      .filter(Boolean);
    const driveCode = buildDriveCode(
      new Date().getUTCFullYear(),
      dto.companyName,
      randomBytes(2).toString('hex'),
    );
    const driveDate = dto.driveDate.slice(0, 10);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const inserted = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO "PlacementDrive" (
          "tenantId","driveCode","companyName","roleTitle","location",
          "packagePaise","eligibleDepts","driveDate","status"
        ) VALUES ($1,$2,$3,$4,$5,$6::bigint,$7::text[],$8::date,'OPEN')
        RETURNING "id"`,
        tenant.id,
        driveCode,
        dto.companyName.trim(),
        dto.roleTitle.trim(),
        dto.location?.trim() || 'On-site',
        pkg.toString(),
        eligibleDepts,
        driveDate,
      );

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'PLACEMENT_DRIVE_CREATED',
        entityType: 'PlacementDrive',
        entityId: inserted[0].id,
        metadata: { driveCode, companyName: dto.companyName.trim() },
        requestId: req.requestId,
      });

      return {
        id: inserted[0].id,
        driveCode,
        companyName: dto.companyName.trim(),
        roleTitle: dto.roleTitle.trim(),
        location: dto.location?.trim() || 'On-site',
        packagePaise: pkg.toString(),
        displayPackage: formatMinorUnits(pkg, currency),
        eligibleDepts,
        driveDate,
        status: 'OPEN',
      };
    });
  }

  @Get('applications')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listApplications(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    const currency = tenant.settings?.currency ?? 'INR';

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses = ['a."tenantId" = $1'];
      const params: unknown[] = [tenant.id];
      if (actor && tier === 'student') {
        params.push(actor.email.toLowerCase());
        clauses.push(`lower(a."studentEmail") = $${params.length}`);
      }
      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          driveId: string;
          driveCode: string;
          companyName: string;
          roleTitle: string;
          studentEmail: string;
          studentName: string;
          department: string | null;
          status: string;
          offerPaise: bigint | string | number | null;
          appliedAt: Date;
        }>
      >(
        `SELECT a."id",a."driveId",d."driveCode",d."companyName",d."roleTitle",
                a."studentEmail",a."studentName",a."department",a."status",a."offerPaise",a."appliedAt"
         FROM "PlacementApplication" a
         JOIN "PlacementDrive" d ON d."id" = a."driveId"
         WHERE ${clauses.join(' AND ')}
         ORDER BY a."appliedAt" DESC
         LIMIT 200`,
        ...params,
      );
      return {
        data: rows.map((r) => {
          const offer = r.offerPaise !== null && r.offerPaise !== undefined ? BigInt(r.offerPaise) : null;
          return {
            id: r.id,
            driveId: r.driveId,
            driveCode: r.driveCode,
            companyName: r.companyName,
            roleTitle: r.roleTitle,
            studentEmail: r.studentEmail,
            studentName: r.studentName,
            department: r.department,
            status: r.status as PlacementApplicationStatus,
            offerPaise: offer !== null ? offer.toString() : null,
            displayOffer: offer !== null ? formatMinorUnits(offer, currency) : null,
            appliedAt: r.appliedAt instanceof Date ? r.appliedAt.toISOString() : String(r.appliedAt),
          };
        }),
        scope: tier,
      };
    });
  }

  @Post('drives/:driveId/apply')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async apply(
    @Param('driveId') driveId: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const email = (actor?.email || 'student@ckmos.edu').toLowerCase();
    const name = actor?.displayName || email;

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const driveRows = await tx.$queryRawUnsafe<
        Array<{ id: string; driveCode: string; status: string; eligibleDepts: string[] }>
      >(
        `SELECT "id","driveCode","status","eligibleDepts" FROM "PlacementDrive" WHERE "tenantId" = $1 AND "id" = $2 LIMIT 1`,
        tenant.id,
        driveId,
      );
      const drive = driveRows[0];
      if (!drive) throw new NotFoundException({ code: 'DRIVE_NOT_FOUND', message: 'Placement drive not found.' });
      if (drive.status !== 'OPEN') {
        throw new BadRequestException({ code: 'DRIVE_CLOSED', message: 'This placement drive is closed.' });
      }

      let deptCode: string | null = null;
      if (actor?.studentId) {
        const st = await tx.student.findFirst({
          where: { id: actor.studentId, tenantId: tenant.id },
          include: { department: { select: { code: true } } },
        });
        deptCode = st?.department.code ?? null;
      }
      if (!isDepartmentEligible(drive.eligibleDepts ?? [], deptCode)) {
        throw new ForbiddenException({
          code: 'DEPT_NOT_ELIGIBLE',
          message: `This drive is restricted to departments: ${(drive.eligibleDepts ?? []).join(', ')}.`,
        });
      }

      const dup = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT "id" FROM "PlacementApplication" WHERE "tenantId" = $1 AND "driveId" = $2 AND lower("studentEmail") = $3 LIMIT 1`,
        tenant.id,
        driveId,
        email,
      );
      if (dup.length > 0) {
        throw new ConflictException({ code: 'ALREADY_APPLIED', message: 'You have already applied to this drive.' });
      }

      const inserted = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO "PlacementApplication" ("tenantId","driveId","studentEmail","studentName","department","status")
         VALUES ($1,$2,$3,$4,$5,'APPLIED') RETURNING "id"`,
        tenant.id,
        driveId,
        email,
        name,
        deptCode,
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'PLACEMENT_APPLIED',
        entityType: 'PlacementApplication',
        entityId: inserted[0].id,
        metadata: { driveCode: drive.driveCode },
        requestId: req.requestId,
      });
      return { id: inserted[0].id, driveId, driveCode: drive.driveCode, status: 'APPLIED' };
    });
  }

  @Post('applications/:id/transition')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async transition(
    @Param('id') id: string,
    @Body() dto: TransitionApplicationDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<
        Array<{ id: string; studentEmail: string; status: string; offerPaise: bigint | string | number | null }>
      >(
        `SELECT "id","studentEmail","status","offerPaise" FROM "PlacementApplication" WHERE "tenantId" = $1 AND "id" = $2 LIMIT 1`,
        tenant.id,
        id,
      );
      const appRow = rows[0];
      if (!appRow) throw new NotFoundException({ code: 'APPLICATION_NOT_FOUND', message: 'Application not found.' });

      const isStudentOwner =
        Boolean(actor?.email) && appRow.studentEmail.toLowerCase() === actor!.email.toLowerCase();
      const canStudentRespond =
        tier === 'student' &&
        isStudentOwner &&
        appRow.status === 'OFFERED' &&
        (dto.status === 'ACCEPTED' || dto.status === 'REJECTED');

      if (tier !== 'admin' && !canStudentRespond) {
        throw new ForbiddenException({
          code: 'PLACEMENT_TRANSITION_FORBIDDEN',
          message: 'Only admins advance candidates; students may accept or reject their own offers.',
        });
      }

      if (!canTransitionApplicationStatus(appRow.status as PlacementApplicationStatus, dto.status)) {
        throw new BadRequestException({
          code: 'INVALID_PLACEMENT_TRANSITION',
          message: `Cannot transition application from ${appRow.status} to ${dto.status}.`,
        });
      }

      let offerStr: string | null = appRow.offerPaise !== null ? String(appRow.offerPaise) : null;
      if (dto.offerPaise !== undefined && dto.offerPaise.trim() !== '') {
        if (!/^\d+$/.test(dto.offerPaise.trim())) {
          throw new BadRequestException({ code: 'INVALID_OFFER', message: 'offerPaise must be a non-negative integer.' });
        }
        offerStr = dto.offerPaise.trim();
      }

      await tx.$queryRawUnsafe(
        `UPDATE "PlacementApplication"
         SET "status" = $3, "offerPaise" = $4::bigint, "updatedAt" = now()
         WHERE "tenantId" = $1 AND "id" = $2`,
        tenant.id,
        id,
        dto.status,
        offerStr,
      );

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'PLACEMENT_STAGE_UPDATED',
        entityType: 'PlacementApplication',
        entityId: id,
        metadata: { from: appRow.status, to: dto.status },
        requestId: req.requestId,
      });

      return { id, status: dto.status, offerPaise: offerStr };
    });
  }
}
