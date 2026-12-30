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
  IsEmail,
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
import {
  buildTransportPassNumber,
  hasAvailableCapacity,
  parsePositiveOrZeroPaise,
} from './campus.rules';

class CreateHostelRoomDto {
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  blockName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  roomNumber!: string;

  @IsOptional()
  @IsIn(['SINGLE', 'DOUBLE', 'TRIPLE', 'DORM'])
  roomType?: string;

  @IsInt()
  @Min(1)
  @Max(20)
  capacity!: number;

  @IsOptional()
  @IsString()
  monthlyFeePaise?: string;
}

class AllocateHostelDto {
  @IsString()
  roomId!: string;

  @IsEmail()
  studentEmail!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  studentName!: string;
}

class CreateRouteDto {
  @IsString()
  @MinLength(2)
  @MaxLength(20)
  routeCode!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  vehicleNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  driverName?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  stops?: string[];

  @IsInt()
  @Min(1)
  @Max(120)
  capacity!: number;

  @IsOptional()
  @IsString()
  termFarePaise?: string;
}

class IssuePassDto {
  @IsString()
  routeId!: string;

  @IsEmail()
  studentEmail!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  studentName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  boardingStop!: string;
}

@ApiTags('campus')
@ApiBearerAuth()
@Controller('campus')
export class CampusController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  private assertAdmin(actor: AuthActor | undefined) {
    if (actor && resolveAccessTier(actor) !== 'admin') {
      throw new ForbiddenException({
        code: 'CAMPUS_ADMIN_REQUIRED',
        message: 'Hostel and transport administration is restricted to administrators.',
      });
    }
  }

  // ---------- HOSTEL ----------

  @Get('hostel/rooms')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listRooms(@Query('tenant') tenantSlug?: string) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          blockName: string;
          roomNumber: string;
          roomType: string;
          capacity: number;
          occupiedCount: number;
          monthlyFeePaise: bigint | string | number;
        }>
      >(
        `SELECT "id","blockName","roomNumber","roomType","capacity","occupiedCount","monthlyFeePaise"
         FROM "HostelRoom"
         WHERE "tenantId" = $1
         ORDER BY "blockName" ASC, "roomNumber" ASC`,
        tenant.id,
      );
      return {
        data: rows.map((r) => {
          const fee = BigInt(r.monthlyFeePaise ?? 0);
          return {
            id: r.id,
            blockName: r.blockName,
            roomNumber: r.roomNumber,
            roomType: r.roomType,
            capacity: Number(r.capacity),
            occupiedCount: Number(r.occupiedCount),
            monthlyFeePaise: fee.toString(),
            displayMonthlyFee: formatMinorUnits(fee, currency),
          };
        }),
      };
    });
  }

  @Post('hostel/rooms')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async createRoom(
    @Body() dto: CreateHostelRoomDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const feePaise = parsePositiveOrZeroPaise(dto.monthlyFeePaise);
    if (feePaise === null) {
      throw new BadRequestException({ code: 'INVALID_FEE', message: 'monthlyFeePaise must be a non-negative integer.' });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    const block = dto.blockName.trim().toUpperCase();
    const roomNo = dto.roomNumber.trim().toUpperCase();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const dup = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT "id" FROM "HostelRoom" WHERE "tenantId" = $1 AND "blockName" = $2 AND "roomNumber" = $3 LIMIT 1`,
        tenant.id,
        block,
        roomNo,
      );
      if (dup.length > 0) {
        throw new ConflictException({ code: 'DUPLICATE_ROOM', message: `Room ${block}-${roomNo} already exists.` });
      }
      const rows = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO "HostelRoom" ("tenantId","blockName","roomNumber","roomType","capacity","monthlyFeePaise")
         VALUES ($1,$2,$3,$4,$5,$6::bigint)
         RETURNING "id"`,
        tenant.id,
        block,
        roomNo,
        dto.roomType ?? 'DOUBLE',
        dto.capacity,
        feePaise.toString(),
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'HOSTEL_ROOM_CREATED',
        entityType: 'HostelRoom',
        entityId: rows[0].id,
        metadata: { block, roomNo, capacity: dto.capacity },
        requestId: req.requestId,
      });
      return {
        id: rows[0].id,
        blockName: block,
        roomNumber: roomNo,
        roomType: dto.roomType ?? 'DOUBLE',
        capacity: dto.capacity,
        occupiedCount: 0,
        monthlyFeePaise: feePaise.toString(),
        displayMonthlyFee: formatMinorUnits(feePaise, currency),
      };
    });
  }

  @Get('hostel/allocations')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listAllocations(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses = ['a."tenantId" = $1'];
      const params: unknown[] = [tenant.id];
      if (actor && tier !== 'admin') {
        params.push(actor.email.toLowerCase());
        clauses.push(`lower(a."studentEmail") = $${params.length}`);
      }
      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          roomId: string;
          blockName: string;
          roomNumber: string;
          studentEmail: string;
          studentName: string;
          status: string;
          allocatedAt: Date;
        }>
      >(
        `SELECT a."id",a."roomId",r."blockName",r."roomNumber",a."studentEmail",a."studentName",a."status",a."allocatedAt"
         FROM "HostelAllocation" a
         JOIN "HostelRoom" r ON r."id" = a."roomId"
         WHERE ${clauses.join(' AND ')}
         ORDER BY a."allocatedAt" DESC
         LIMIT 200`,
        ...params,
      );
      return {
        data: rows.map((r) => ({
          ...r,
          allocatedAt: r.allocatedAt instanceof Date ? r.allocatedAt.toISOString() : String(r.allocatedAt),
        })),
      };
    });
  }

  @Post('hostel/allocations')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async allocateRoom(
    @Body() dto: AllocateHostelDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const roomRows = await tx.$queryRawUnsafe<
        Array<{ id: string; blockName: string; roomNumber: string; capacity: number; occupiedCount: number }>
      >(
        `SELECT "id","blockName","roomNumber","capacity","occupiedCount" FROM "HostelRoom" WHERE "tenantId" = $1 AND "id" = $2 LIMIT 1`,
        tenant.id,
        dto.roomId,
      );
      const room = roomRows[0];
      if (!room) throw new NotFoundException({ code: 'ROOM_NOT_FOUND', message: 'Hostel room not found.' });
      if (!hasAvailableCapacity(Number(room.capacity), Number(room.occupiedCount))) {
        throw new BadRequestException({ code: 'ROOM_FULL', message: 'No beds available in this room.' });
      }
      const inc = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `UPDATE "HostelRoom" SET "occupiedCount" = "occupiedCount" + 1 WHERE "tenantId" = $1 AND "id" = $2 AND "occupiedCount" < "capacity" RETURNING "id"`,
        tenant.id,
        room.id,
      );
      if (inc.length === 0) throw new BadRequestException({ code: 'ROOM_FULL', message: 'No beds available in this room.' });

      const inserted = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO "HostelAllocation" ("tenantId","roomId","studentEmail","studentName","status")
         VALUES ($1,$2,$3,$4,'ACTIVE') RETURNING "id"`,
        tenant.id,
        room.id,
        dto.studentEmail.trim().toLowerCase(),
        dto.studentName.trim(),
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'HOSTEL_BED_ALLOCATED',
        entityType: 'HostelAllocation',
        entityId: inserted[0].id,
        metadata: { block: room.blockName, roomNo: room.roomNumber },
        requestId: req.requestId,
      });
      return { id: inserted[0].id, roomId: room.id, blockName: room.blockName, roomNumber: room.roomNumber, status: 'ACTIVE' };
    });
  }

  @Post('hostel/allocations/:id/vacate')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async vacateAllocation(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<Array<{ id: string; roomId: string; status: string }>>(
        `SELECT "id","roomId","status" FROM "HostelAllocation" WHERE "tenantId" = $1 AND "id" = $2 LIMIT 1`,
        tenant.id,
        id,
      );
      const alloc = rows[0];
      if (!alloc) throw new NotFoundException({ code: 'ALLOCATION_NOT_FOUND', message: 'Hostel allocation not found.' });
      if (alloc.status === 'VACATED') {
        throw new BadRequestException({ code: 'ALREADY_VACATED', message: 'Bed is already vacated.' });
      }
      await tx.$queryRawUnsafe(
        `UPDATE "HostelAllocation" SET "status" = 'VACATED', "vacatedAt" = now() WHERE "tenantId" = $1 AND "id" = $2`,
        tenant.id,
        id,
      );
      await tx.$queryRawUnsafe(
        `UPDATE "HostelRoom" SET "occupiedCount" = GREATEST(0, "occupiedCount" - 1) WHERE "tenantId" = $1 AND "id" = $2`,
        tenant.id,
        alloc.roomId,
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'HOSTEL_BED_VACATED',
        entityType: 'HostelAllocation',
        entityId: id,
        requestId: req.requestId,
      });
      return { id, status: 'VACATED' };
    });
  }

  // ---------- TRANSPORT ----------

  @Get('transport/routes')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listRoutes(@Query('tenant') tenantSlug?: string) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          routeCode: string;
          name: string;
          vehicleNo: string | null;
          driverName: string | null;
          stops: string[];
          capacity: number;
          passCount: number;
          termFarePaise: bigint | string | number;
        }>
      >(
        `SELECT "id","routeCode","name","vehicleNo","driverName","stops","capacity","passCount","termFarePaise"
         FROM "TransportRoute" WHERE "tenantId" = $1 ORDER BY "routeCode" ASC`,
        tenant.id,
      );
      return {
        data: rows.map((r) => {
          const fare = BigInt(r.termFarePaise ?? 0);
          return {
            id: r.id,
            routeCode: r.routeCode,
            name: r.name,
            vehicleNo: r.vehicleNo,
            driverName: r.driverName,
            stops: r.stops ?? [],
            capacity: Number(r.capacity),
            passCount: Number(r.passCount),
            termFarePaise: fare.toString(),
            displayTermFare: formatMinorUnits(fare, currency),
          };
        }),
      };
    });
  }

  @Post('transport/routes')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async createRoute(
    @Body() dto: CreateRouteDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const farePaise = parsePositiveOrZeroPaise(dto.termFarePaise);
    if (farePaise === null) {
      throw new BadRequestException({ code: 'INVALID_FARE', message: 'termFarePaise must be a non-negative integer.' });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const currency = tenant.settings?.currency ?? 'INR';
    const routeCode = dto.routeCode.trim().toUpperCase();
    const stops = (dto.stops ?? []).map((s) => s.trim()).filter(Boolean);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const dup = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `SELECT "id" FROM "TransportRoute" WHERE "tenantId" = $1 AND "routeCode" = $2 LIMIT 1`,
        tenant.id,
        routeCode,
      );
      if (dup.length > 0) {
        throw new ConflictException({ code: 'DUPLICATE_ROUTE', message: `Route ${routeCode} already exists.` });
      }
      const rows = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO "TransportRoute" ("tenantId","routeCode","name","vehicleNo","driverName","stops","capacity","termFarePaise")
         VALUES ($1,$2,$3,$4,$5,$6::text[],$7,$8::bigint) RETURNING "id"`,
        tenant.id,
        routeCode,
        dto.name.trim(),
        dto.vehicleNo?.trim() || null,
        dto.driverName?.trim() || null,
        stops,
        dto.capacity,
        farePaise.toString(),
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'TRANSPORT_ROUTE_CREATED',
        entityType: 'TransportRoute',
        entityId: rows[0].id,
        metadata: { routeCode, capacity: dto.capacity },
        requestId: req.requestId,
      });
      return {
        id: rows[0].id,
        routeCode,
        name: dto.name.trim(),
        vehicleNo: dto.vehicleNo?.trim() || null,
        driverName: dto.driverName?.trim() || null,
        stops,
        capacity: dto.capacity,
        passCount: 0,
        termFarePaise: farePaise.toString(),
        displayTermFare: formatMinorUnits(farePaise, currency),
      };
    });
  }

  @Get('transport/passes')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  async listPasses(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses = ['p."tenantId" = $1'];
      const params: unknown[] = [tenant.id];
      if (actor && tier !== 'admin') {
        params.push(actor.email.toLowerCase());
        clauses.push(`lower(p."studentEmail") = $${params.length}`);
      }
      const rows = await tx.$queryRawUnsafe<
        Array<{
          id: string;
          passNo: string;
          routeId: string;
          routeCode: string;
          routeName: string;
          studentEmail: string;
          studentName: string;
          boardingStop: string;
          status: string;
          issuedAt: Date;
        }>
      >(
        `SELECT p."id",p."passNo",p."routeId",r."routeCode",r."name" AS "routeName",
                p."studentEmail",p."studentName",p."boardingStop",p."status",p."issuedAt"
         FROM "TransportPass" p
         JOIN "TransportRoute" r ON r."id" = p."routeId"
         WHERE ${clauses.join(' AND ')}
         ORDER BY p."issuedAt" DESC
         LIMIT 200`,
        ...params,
      );
      return {
        data: rows.map((r) => ({
          ...r,
          issuedAt: r.issuedAt instanceof Date ? r.issuedAt.toISOString() : String(r.issuedAt),
        })),
      };
    });
  }

  @Post('transport/passes')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async issuePass(
    @Body() dto: IssuePassDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const routeRows = await tx.$queryRawUnsafe<
        Array<{ id: string; routeCode: string; name: string; capacity: number; passCount: number }>
      >(
        `SELECT "id","routeCode","name","capacity","passCount" FROM "TransportRoute" WHERE "tenantId" = $1 AND "id" = $2 LIMIT 1`,
        tenant.id,
        dto.routeId,
      );
      const route = routeRows[0];
      if (!route) throw new NotFoundException({ code: 'ROUTE_NOT_FOUND', message: 'Transport route not found.' });
      if (!hasAvailableCapacity(Number(route.capacity), Number(route.passCount))) {
        throw new BadRequestException({ code: 'ROUTE_FULL', message: 'No seats available on this route.' });
      }
      const inc = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `UPDATE "TransportRoute" SET "passCount" = "passCount" + 1 WHERE "tenantId" = $1 AND "id" = $2 AND "passCount" < "capacity" RETURNING "id"`,
        tenant.id,
        route.id,
      );
      if (inc.length === 0) throw new BadRequestException({ code: 'ROUTE_FULL', message: 'No seats available on this route.' });

      const passNo = buildTransportPassNumber(
        new Date().getUTCFullYear(),
        route.routeCode,
        randomBytes(3).toString('hex'),
      );
      const inserted = await tx.$queryRawUnsafe<Array<{ id: string }>>(
        `INSERT INTO "TransportPass" ("tenantId","routeId","passNo","studentEmail","studentName","boardingStop","status")
         VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE') RETURNING "id"`,
        tenant.id,
        route.id,
        passNo,
        dto.studentEmail.trim().toLowerCase(),
        dto.studentName.trim(),
        dto.boardingStop.trim(),
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'TRANSPORT_PASS_ISSUED',
        entityType: 'TransportPass',
        entityId: inserted[0].id,
        metadata: { passNo, routeCode: route.routeCode },
        requestId: req.requestId,
      });
      return { id: inserted[0].id, passNo, routeCode: route.routeCode, routeName: route.name, status: 'ACTIVE' };
    });
  }

  @Post('transport/passes/:id/cancel')
  @RequirePermissions('workflow:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async cancelPass(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<Array<{ id: string; routeId: string; status: string; passNo: string }>>(
        `SELECT "id","routeId","status","passNo" FROM "TransportPass" WHERE "tenantId" = $1 AND "id" = $2 LIMIT 1`,
        tenant.id,
        id,
      );
      const pass = rows[0];
      if (!pass) throw new NotFoundException({ code: 'PASS_NOT_FOUND', message: 'Transport pass not found.' });
      if (pass.status === 'CANCELLED') {
        throw new BadRequestException({ code: 'ALREADY_CANCELLED', message: 'Transport pass is already cancelled.' });
      }
      await tx.$queryRawUnsafe(
        `UPDATE "TransportPass" SET "status" = 'CANCELLED' WHERE "tenantId" = $1 AND "id" = $2`,
        tenant.id,
        id,
      );
      await tx.$queryRawUnsafe(
        `UPDATE "TransportRoute" SET "passCount" = GREATEST(0, "passCount" - 1) WHERE "tenantId" = $1 AND "id" = $2`,
        tenant.id,
        pass.routeId,
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'TRANSPORT_PASS_CANCELLED',
        entityType: 'TransportPass',
        entityId: id,
        metadata: { passNo: pass.passNo },
        requestId: req.requestId,
      });
      return { id, status: 'CANCELLED' };
    });
  }
}
