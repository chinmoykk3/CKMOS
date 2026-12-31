import {
  BadRequestException,
  Body,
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
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import { canRsvpEvent, type CampusEventType, EVENT_TYPES, isValidEventDateRange } from './events.rules';

class CreateEventDto {
  @IsString()
  @MinLength(2)
  @MaxLength(140)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsIn(EVENT_TYPES)
  eventType!: CampusEventType;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  departmentCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  location?: string;

  @IsDateString()
  startDate!: string;

  @IsDateString()
  endDate!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  capacity?: number;
}

function toIsoDay(val: Date | string): string {
  return val instanceof Date ? val.toISOString().slice(0, 10) : String(val).slice(0, 10);
}

@ApiTags('events')
@ApiBearerAuth()
@Controller('events')
export class EventsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'type', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  async list(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('type') typeRaw?: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const typeFilter = typeRaw?.trim().toUpperCase();
    const viewerEmail = (actor?.email || '').toLowerCase();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses = ['e."tenantId" = $1'];
      const params: unknown[] = [tenant.id];
      if (typeFilter && typeFilter !== 'ALL') {
        params.push(typeFilter);
        clauses.push(`e."eventType" = $${params.length}`);
      }
      params.push(viewerEmail);
      const emailIdx = params.length;

      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          title: string;
          description: string | null;
          eventType: string;
          departmentCode: string | null;
          location: string;
          startDate: Date | string;
          endDate: Date | string;
          capacity: number | null;
          status: string;
          createdByEmail: string;
          rsvpCount: bigint | number | string;
          myRsvp: boolean;
        }>
      >(
        `SELECT e."id",e."title",e."description",e."eventType",e."departmentCode",
                e."location",e."startDate",e."endDate",e."capacity",e."status",e."createdByEmail",
                (SELECT count(*) FROM "EventRsvp" r WHERE r."eventId" = e."id") AS "rsvpCount",
                EXISTS(SELECT 1 FROM "EventRsvp" r WHERE r."eventId" = e."id" AND lower(r."userEmail") = $${emailIdx}) AS "myRsvp"
         FROM "CampusEvent" e
         WHERE ${clauses.join(' AND ')}
         ORDER BY e."startDate" ASC, e."createdAt" DESC
         LIMIT 150`,
        ...params,
      );

      return {
        data: rows.map((r) => ({
          id: r.id,
          title: r.title,
          description: r.description,
          eventType: r.eventType as CampusEventType,
          departmentCode: r.departmentCode,
          location: r.location,
          startDate: toIsoDay(r.startDate),
          endDate: toIsoDay(r.endDate),
          capacity: r.capacity !== null ? Number(r.capacity) : null,
          status: r.status,
          createdByEmail: r.createdByEmail,
          rsvpCount: Number(r.rsvpCount ?? 0),
          myRsvp: Boolean(r.myRsvp),
        })),
      };
    });
  }

  @Post()
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  async create(
    @Body() dto: CreateEventDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tier = resolveAccessTier(actor);
    if (tier !== 'admin' && tier !== 'hod') {
      throw new ForbiddenException({
        code: 'EVENT_CREATE_RESTRICTED',
        message: 'Only administrators and HODs can publish campus calendar events.',
      });
    }
    const startIso = dto.startDate.slice(0, 10);
    const endIso = dto.endDate.slice(0, 10);
    if (!isValidEventDateRange(startIso, endIso)) {
      throw new BadRequestException({
        code: 'INVALID_EVENT_DATES',
        message: 'endDate must be on or after startDate.',
      });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const creatorEmail = (actor?.email || 'admin@ckmos.edu').toLowerCase();
    const deptCode = dto.departmentCode?.trim().toUpperCase() || null;

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const inserted = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO "CampusEvent" (
          "tenantId","title","description","eventType","departmentCode",
          "location","startDate","endDate","capacity","status","createdByEmail"
        ) VALUES ($1,$2,$3,$4,$5,$6,$7::date,$8::date,$9,'SCHEDULED',$10)
        RETURNING "id"`,
        tenant.id,
        dto.title.trim(),
        dto.description?.trim() || null,
        dto.eventType,
        deptCode,
        dto.location?.trim() || 'Campus Auditorium',
        startIso,
        endIso,
        dto.capacity ?? null,
        creatorEmail,
      );

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'EVENT_CREATED',
        entityType: 'CampusEvent',
        entityId: inserted[0].id,
        metadata: { title: dto.title.trim(), eventType: dto.eventType, startDate: startIso },
        requestId: req.requestId,
      });

      return {
        id: inserted[0].id,
        title: dto.title.trim(),
        eventType: dto.eventType,
        startDate: startIso,
        endDate: endIso,
        location: dto.location?.trim() || 'Campus Auditorium',
        status: 'SCHEDULED',
      };
    });
  }

  @Post(':id/rsvp')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async toggleRsvp(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const email = (actor?.email || 'user@ckmos.edu').toLowerCase();
    const name = actor?.displayName || email;

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const evRows = await tx.$queryRawUnsafe<
        Array<{ id: string; status: string; capacity: number | null; rsvpCount: bigint | number | string }>
      >(
        `SELECT e."id", e."status", e."capacity",
                (SELECT count(*) FROM "EventRsvp" r WHERE r."eventId" = e."id") AS "rsvpCount"
         FROM "CampusEvent" e
         WHERE e."tenantId" = $1 AND e."id" = $2
         LIMIT 1`,
        tenant.id,
        id,
      );
      const ev = evRows[0];
      if (!ev) throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found.' });

      const existing = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT "id" FROM "EventRsvp" WHERE "tenantId" = $1 AND "eventId" = $2 AND lower("userEmail") = $3 LIMIT 1`,
        tenant.id,
        id,
        email,
      );
      if (existing.length > 0) {
        await tx.$queryRawUnsafe(
          `DELETE FROM "EventRsvp" WHERE "tenantId" = $1 AND "id" = $2`,
          tenant.id,
          existing[0].id,
        );
        return { eventId: id, rsvped: false, rsvpCount: Math.max(0, Number(ev.rsvpCount) - 1) };
      }

      if (!canRsvpEvent(ev.status, ev.capacity !== null ? Number(ev.capacity) : null, Number(ev.rsvpCount))) {
        throw new BadRequestException({
          code: 'RSVP_UNAVAILABLE',
          message: 'This event is either cancelled or at full capacity.',
        });
      }

      await tx.$queryRawUnsafe(
        `INSERT INTO "EventRsvp" ("tenantId","eventId","userEmail","userName") VALUES ($1,$2,$3,$4)`,
        tenant.id,
        id,
        email,
        name,
      );
      return { eventId: id, rsvped: true, rsvpCount: Number(ev.rsvpCount) + 1 };
    });
  }

  @Delete(':id')
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  async remove(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tier = resolveAccessTier(actor);
    if (tier !== 'admin' && tier !== 'hod') {
      throw new ForbiddenException({
        code: 'EVENT_DELETE_RESTRICTED',
        message: 'Only administrators and HODs can delete events.',
      });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<Array<{ id: string; createdByEmail: string; title: string }>>(
        `SELECT "id","createdByEmail","title" FROM "CampusEvent" WHERE "tenantId" = $1 AND "id" = $2 LIMIT 1`,
        tenant.id,
        id,
      );
      const ev = rows[0];
      if (!ev) throw new NotFoundException({ code: 'EVENT_NOT_FOUND', message: 'Event not found.' });
      if (tier === 'hod' && actor?.email && ev.createdByEmail.toLowerCase() !== actor.email.toLowerCase()) {
        throw new ForbiddenException({
          code: 'EVENT_DELETE_OWNER_ONLY',
          message: 'HODs can only delete events they created.',
        });
      }
      await tx.$queryRawUnsafe(`DELETE FROM "CampusEvent" WHERE "tenantId" = $1 AND "id" = $2`, tenant.id, id);
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'EVENT_DELETED',
        entityType: 'CampusEvent',
        entityId: id,
        metadata: { title: ev.title },
        requestId: req.requestId,
      });
      return { id, deleted: true };
    });
  }
}
