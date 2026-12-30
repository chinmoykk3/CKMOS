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
import { ApiBearerAuth, ApiProperty, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { randomBytes } from 'node:crypto';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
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
import { TenantService } from '../tenancy/tenant.service';
import {
  type AdmissionStatus,
  buildApplicationNumber,
  canTransitionAdmissionStatus,
  computeMissingDocuments,
  DEFAULT_REQUIRED_DOCS,
  normalizeDocCodes,
} from './admissions.rules';

class CreateAdmissionDto {
  @ApiProperty({ example: 'Rhea Sharma' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  applicantName!: string;

  @ApiProperty({ example: 'rhea.sharma@example.edu' })
  @IsEmail()
  applicantEmail!: string;

  @ApiProperty({ example: 'CSE' })
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  departmentCode!: string;

  @ApiProperty({ example: 'BTECH-CSE' })
  @IsString()
  @MinLength(2)
  @MaxLength(32)
  programmeCode!: string;

  @ApiProperty({ example: ['ID_PROOF'], required: false })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  submittedDocs?: string[];
}

class TransitionAdmissionDto {
  @IsIn(['SUBMITTED', 'UNDER_REVIEW', 'DOCUMENTS_PENDING', 'APPROVED', 'REJECTED', 'ENROLLED'])
  status!: AdmissionStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reviewerNote?: string;
}

interface AdmissionRow {
  id: string;
  applicationNo: string;
  applicantName: string;
  applicantEmail: string;
  departmentCode: string;
  programmeCode: string;
  status: string;
  submittedDocs: string[];
  missingDocs: string[];
  reviewerNote: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
}

function serialize(r: AdmissionRow) {
  return {
    id: r.id,
    applicationNo: r.applicationNo,
    applicantName: r.applicantName,
    applicantEmail: r.applicantEmail,
    departmentCode: r.departmentCode,
    programmeCode: r.programmeCode,
    status: r.status as AdmissionStatus,
    submittedDocs: r.submittedDocs ?? [],
    missingDocs: r.missingDocs ?? [],
    reviewerNote: r.reviewerNote,
    reviewedAt: r.reviewedAt instanceof Date ? r.reviewedAt.toISOString() : null,
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
  };
}

@ApiTags('admissions')
@ApiBearerAuth()
@Controller('admissions')
export class AdmissionsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  private assertAdmissionsRole(actor: AuthActor | undefined) {
    if (
      actor &&
      !actor.roles.some((r) => ['SUPER_ADMIN', 'REGISTRAR', 'ADMISSION_OFFICER'].includes(r))
    ) {
      throw new ForbiddenException({
        code: 'ADMISSIONS_RESTRICTED',
        message: 'Admissions records are restricted to administrators and admission officers.',
      });
    }
  }

  @Get('applications')
  @RequirePermissions('student:write')
  @ApiQuery({ name: 'status', required: false })
  async listApplications(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('status') status?: string,
  ) {
    this.assertAdmissionsRole(actor);
    const tenant = await this.tenants.resolveActiveTenant();

    const rows = await this.prisma.withTenant(tenant.id, (tx) => {
      if (status && status.trim()) {
        return tx.$queryRaw<AdmissionRow[]>`
          SELECT * FROM "AdmissionApplication"
          WHERE "tenantId" = ${tenant.id} AND "status" = ${status.trim().toUpperCase()}
          ORDER BY "createdAt" DESC
          LIMIT 100
        `;
      }
      return tx.$queryRaw<AdmissionRow[]>`
        SELECT * FROM "AdmissionApplication"
        WHERE "tenantId" = ${tenant.id}
        ORDER BY "createdAt" DESC
        LIMIT 100
      `;
    });

    return {
      requiredDocuments: [...DEFAULT_REQUIRED_DOCS],
      data: rows.map(serialize),
    };
  }

  @Post('applications')
  @RequirePermissions('student:write')
  async submitApplication(
    @Body() dto: CreateAdmissionDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    this.assertAdmissionsRole(actor);
    const tenant = await this.tenants.resolveActiveTenant();
    const submittedDocs = normalizeDocCodes(dto.submittedDocs ?? []);
    const missingDocs = computeMissingDocuments(submittedDocs);
    const initialStatus: AdmissionStatus =
      missingDocs.length > 0 ? 'DOCUMENTS_PENDING' : 'SUBMITTED';
    const applicationNo = buildApplicationNumber(
      new Date().getFullYear(),
      dto.departmentCode,
      randomBytes(3).toString('hex'),
    );

    const created = await this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRaw<AdmissionRow[]>`
        INSERT INTO "AdmissionApplication"
          ("tenantId", "applicationNo", "applicantName", "applicantEmail", "departmentCode", "programmeCode", "status", "submittedDocs", "missingDocs")
        VALUES
          (${tenant.id}, ${applicationNo}, ${dto.applicantName.trim()}, ${dto.applicantEmail.trim().toLowerCase()}, ${dto.departmentCode.trim().toUpperCase()}, ${dto.programmeCode.trim().toUpperCase()}, ${initialStatus}, ${submittedDocs}::text[], ${missingDocs}::text[])
        RETURNING *
      `;
      const row = rows[0];

      // Emit domain event so starter workflow "admission-doc-followup" runs via BullMQ
      await tx.outboxEvent.create({
        data: {
          tenantId: tenant.id,
          eventType: 'admission.submitted',
          correlationId: req.requestId || row.id,
          payload: {
            applicationId: row.id,
            applicationNo: row.applicationNo,
            applicantName: row.applicantName,
            departmentCode: row.departmentCode,
            missingDocumentsCount: missingDocs.length,
            missingDocuments: missingDocs,
          },
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'ADMISSION_SUBMITTED',
        entityType: 'AdmissionApplication',
        entityId: row.id,
        metadata: { applicationNo, missingDocs, status: initialStatus },
        requestId: req.requestId,
      });

      return row;
    });

    return serialize(created);
  }

  @Post('applications/:id/transition')
  @RequirePermissions('student:write')
  async transitionStatus(
    @Param('id') id: string,
    @Body() dto: TransitionAdmissionDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    this.assertAdmissionsRole(actor);
    const tenant = await this.tenants.resolveActiveTenant();

    const updated = await this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.$queryRaw<AdmissionRow[]>`
        SELECT * FROM "AdmissionApplication"
        WHERE "id" = ${id} AND "tenantId" = ${tenant.id}
        LIMIT 1
      `;
      const row = existing[0];
      if (!row) {
        throw new NotFoundException({
          code: 'APPLICATION_NOT_FOUND',
          message: 'Admission application not found.',
        });
      }

      const currentStatus = row.status as AdmissionStatus;
      if (!canTransitionAdmissionStatus(currentStatus, dto.status)) {
        throw new BadRequestException({
          code: 'INVALID_STATUS_TRANSITION',
          message: `Cannot transition application from ${currentStatus} to ${dto.status}.`,
        });
      }

      const nextRows = await tx.$queryRaw<AdmissionRow[]>`
        UPDATE "AdmissionApplication"
        SET
          "status" = ${dto.status},
          "reviewerNote" = ${dto.reviewerNote?.trim() || row.reviewerNote},
          "reviewedById" = ${actor?.userId ?? null},
          "reviewedAt" = now(),
          "updatedAt" = now()
        WHERE "id" = ${id} AND "tenantId" = ${tenant.id}
        RETURNING *
      `;

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'ADMISSION_STATUS_CHANGED',
        entityType: 'AdmissionApplication',
        entityId: id,
        metadata: { from: currentStatus, to: dto.status, note: dto.reviewerNote?.trim() || null },
        requestId: req.requestId,
      });

      return nextRows[0];
    });

    return serialize(updated);
  }
}
