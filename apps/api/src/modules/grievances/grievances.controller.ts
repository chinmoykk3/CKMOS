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
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { getActorDepartmentIds, resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import {
  buildTicketNumber,
  canTransitionGrievanceStatus,
  defaultAssigneeRoleForCategory,
  GRIEVANCE_CATEGORIES,
  GRIEVANCE_PRIORITIES,
  GRIEVANCE_STATUSES,
  type GrievanceCategory,
  type GrievancePriority,
  type GrievanceStatus,
} from './grievances.rules';

class CreateGrievanceDto {
  @ApiProperty({ enum: GRIEVANCE_CATEGORIES })
  @IsIn(GRIEVANCE_CATEGORIES)
  category!: GrievanceCategory;

  @ApiProperty({ enum: GRIEVANCE_PRIORITIES, required: false })
  @IsOptional()
  @IsIn(GRIEVANCE_PRIORITIES)
  priority?: GrievancePriority;

  @ApiProperty({ example: 'Attendance discrepancy in CS201' })
  @IsString()
  @MinLength(4)
  @MaxLength(140)
  subject!: string;

  @ApiProperty({ example: 'Marked absent on 12 Dec despite attending lab session.' })
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  description!: string;

  @ApiProperty({ required: false, example: 'CSE' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  departmentCode?: string;
}

class TransitionGrievanceDto {
  @ApiProperty({ enum: GRIEVANCE_STATUSES })
  @IsIn(GRIEVANCE_STATUSES)
  status!: GrievanceStatus;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  resolutionNote?: string;
}

interface GrievanceRow {
  id: string;
  ticketNo: string;
  category: string;
  priority: string;
  subject: string;
  description: string;
  status: string;
  departmentCode: string | null;
  createdByEmail: string;
  createdByName: string;
  createdByRole: string;
  assignedToRole: string;
  resolutionNote: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function serialize(r: GrievanceRow) {
  return {
    id: r.id,
    ticketNo: r.ticketNo,
    category: r.category as GrievanceCategory,
    priority: r.priority as GrievancePriority,
    subject: r.subject,
    description: r.description,
    status: r.status as GrievanceStatus,
    departmentCode: r.departmentCode,
    createdByEmail: r.createdByEmail,
    createdByName: r.createdByName,
    createdByRole: r.createdByRole,
    assignedToRole: r.assignedToRole,
    resolutionNote: r.resolutionNote,
    resolvedAt: r.resolvedAt instanceof Date ? r.resolvedAt.toISOString() : null,
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
    updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt),
  };
}

@ApiTags('grievances')
@ApiBearerAuth()
@RequirePermissions('overview:read')
@Controller('grievances')
export class GrievancesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'category', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  async list(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('status') statusRaw?: string,
    @Query('category') categoryRaw?: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    const statusFilter = statusRaw?.trim().toUpperCase();
    const categoryFilter = categoryRaw?.trim().toUpperCase();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses: string[] = ['"tenantId" = $1'];
      const params: unknown[] = [tenant.id];

      if (statusFilter && statusFilter !== 'ALL') {
        params.push(statusFilter);
        clauses.push(`"status" = $${params.length}`);
      }
      if (categoryFilter && categoryFilter !== 'ALL') {
        params.push(categoryFilter);
        clauses.push(`"category" = $${params.length}`);
      }

      if (actor && (tier === 'student' || tier === 'faculty')) {
        params.push(actor.email.toLowerCase());
        clauses.push(`lower("createdByEmail") = $${params.length}`);
      } else if (actor && tier === 'hod') {
        params.push(actor.email.toLowerCase());
        const emailIdx = params.length;
        const deptIds = getActorDepartmentIds(actor);
        const deptCodes =
          deptIds.length > 0
            ? (
                await tx.department.findMany({
                  where: { tenantId: tenant.id, id: { in: deptIds } },
                  select: { code: true },
                })
              ).map((d) => d.code.toUpperCase())
            : [];
        if (deptCodes.length > 0) {
          params.push(deptCodes);
          clauses.push(
            `(lower("createdByEmail") = $${emailIdx} OR upper(coalesce("departmentCode", '')) = ANY($${params.length}::text[]))`,
          );
        } else {
          clauses.push(`lower("createdByEmail") = $${emailIdx}`);
        }
      }

      const rows = await tx.$queryRawUnsafe<GrievanceRow[]>(
        `SELECT "id","ticketNo","category","priority","subject","description","status",
                "departmentCode","createdByEmail","createdByName","createdByRole",
                "assignedToRole","resolutionNote","resolvedAt","createdAt","updatedAt"
         FROM "GrievanceTicket"
         WHERE ${clauses.join(' AND ')}
         ORDER BY
           CASE "priority"
             WHEN 'URGENT' THEN 1
             WHEN 'HIGH' THEN 2
             WHEN 'NORMAL' THEN 3
             ELSE 4
           END,
           "createdAt" DESC
         LIMIT 100`,
        ...params,
      );

      return { data: rows.map(serialize), scope: tier };
    });
  }

  @Post()
  @ApiQuery({ name: 'tenant', required: false })
  async create(
    @Body() dto: CreateGrievanceDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    const priority: GrievancePriority = dto.priority ?? 'NORMAL';
    const assignedToRole = defaultAssigneeRoleForCategory(dto.category);
    const creatorEmail = (actor?.email || 'dev@ckmos.edu').toLowerCase();
    const creatorName = actor?.displayName || actor?.email || 'CKMOS User';
    const creatorRole = actor?.roles?.[0] || tier.toUpperCase();
    const ticketNo = buildTicketNumber(
      new Date().getUTCFullYear(),
      dto.category,
      randomBytes(3).toString('hex'),
    );

    return this.prisma.withTenant(tenant.id, async (tx) => {
      let deptCode: string | null = dto.departmentCode?.trim().toUpperCase() || null;
      if (!deptCode && actor) {
        const deptIds = getActorDepartmentIds(actor);
        if (deptIds.length > 0) {
          const dept = await tx.department.findFirst({
            where: { tenantId: tenant.id, id: { in: deptIds } },
            select: { code: true },
          });
          deptCode = dept?.code.toUpperCase() ?? null;
        }
      }
      const inserted = await tx.$queryRawUnsafe<GrievanceRow[]>(
        `INSERT INTO "GrievanceTicket" (
          "tenantId","ticketNo","category","priority","subject","description",
          "status","departmentCode","createdById","createdByEmail","createdByName",
          "createdByRole","assignedToRole"
        ) VALUES ($1,$2,$3,$4,$5,$6,'OPEN',$7,$8,$9,$10,$11,$12)
        RETURNING "id","ticketNo","category","priority","subject","description","status",
                  "departmentCode","createdByEmail","createdByName","createdByRole",
                  "assignedToRole","resolutionNote","resolvedAt","createdAt","updatedAt"`,
        tenant.id,
        ticketNo,
        dto.category,
        priority,
        dto.subject.trim(),
        dto.description.trim(),
        deptCode,
        actor?.userId ?? null,
        creatorEmail,
        creatorName,
        creatorRole,
        assignedToRole,
      );

      const ticket = inserted[0];
      await tx.outboxEvent.create({
        data: {
          tenantId: tenant.id,
          eventType: 'grievance.created',
          correlationId: req.requestId || ticket.id,
          payload: {
            ticketId: ticket.id,
            ticketNo: ticket.ticketNo,
            category: ticket.category,
            priority: ticket.priority,
            assignedToRole: ticket.assignedToRole,
          },
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'GRIEVANCE_CREATED',
        entityType: 'GrievanceTicket',
        entityId: ticket.id,
        metadata: { ticketNo: ticket.ticketNo, category: ticket.category, priority },
        requestId: req.requestId,
      });

      return serialize(ticket);
    });
  }

  @Post(':id/transition')
  @ApiQuery({ name: 'tenant', required: false })
  async transition(
    @Param('id') id: string,
    @Body() dto: TransitionGrievanceDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existingRows = await tx.$queryRawUnsafe<GrievanceRow[]>(
        `SELECT "id","ticketNo","category","priority","subject","description","status",
                "departmentCode","createdByEmail","createdByName","createdByRole",
                "assignedToRole","resolutionNote","resolvedAt","createdAt","updatedAt"
         FROM "GrievanceTicket"
         WHERE "tenantId" = $1 AND "id" = $2
         LIMIT 1`,
        tenant.id,
        id,
      );
      const existing = existingRows[0];
      if (!existing) {
        throw new NotFoundException({
          code: 'GRIEVANCE_NOT_FOUND',
          message: 'Grievance ticket was not found in this institution.',
        });
      }

      const isOwner =
        Boolean(actor?.email) &&
        existing.createdByEmail.toLowerCase() === actor!.email.toLowerCase();
      let canTriageAsHod = false;
      if (tier === 'hod' && existing.departmentCode && actor) {
        const deptIds = getActorDepartmentIds(actor);
        if (deptIds.length > 0) {
          const hodDepts = await tx.department.findMany({
            where: { tenantId: tenant.id, id: { in: deptIds } },
            select: { code: true },
          });
          canTriageAsHod = hodDepts.some(
            (d) => d.code.toUpperCase() === existing.departmentCode!.toUpperCase(),
          );
        }
      }
      const canOwnerClose =
        isOwner && existing.status === 'RESOLVED' && dto.status === 'CLOSED';

      if (tier !== 'admin' && !canTriageAsHod && !canOwnerClose) {
        throw new ForbiddenException({
          code: 'GRIEVANCE_TRIAGE_FORBIDDEN',
          message:
            'Only administrators or the owning department HOD may triage tickets. Filers may close their own resolved tickets.',
        });
      }

      if (!canTransitionGrievanceStatus(existing.status as GrievanceStatus, dto.status)) {
        throw new BadRequestException({
          code: 'INVALID_GRIEVANCE_TRANSITION',
          message: `Cannot transition ticket from ${existing.status} to ${dto.status}.`,
        });
      }

      const note = dto.resolutionNote?.trim() || existing.resolutionNote;
      const setResolved = dto.status === 'RESOLVED' || dto.status === 'CLOSED';

      const updatedRows = await tx.$queryRawUnsafe<GrievanceRow[]>(
        `UPDATE "GrievanceTicket"
         SET "status" = $3,
             "resolutionNote" = $4,
             "resolvedAt" = CASE WHEN $5 THEN coalesce("resolvedAt", now()) ELSE NULL END,
             "updatedAt" = now()
         WHERE "tenantId" = $1 AND "id" = $2
         RETURNING "id","ticketNo","category","priority","subject","description","status",
                   "departmentCode","createdByEmail","createdByName","createdByRole",
                   "assignedToRole","resolutionNote","resolvedAt","createdAt","updatedAt"`,
        tenant.id,
        id,
        dto.status,
        note,
        setResolved,
      );

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'GRIEVANCE_TRANSITIONED',
        entityType: 'GrievanceTicket',
        entityId: id,
        metadata: { from: existing.status, to: dto.status, ticketNo: existing.ticketNo },
        requestId: req.requestId,
      });

      return serialize(updatedRows[0]);
    });
  }
}
