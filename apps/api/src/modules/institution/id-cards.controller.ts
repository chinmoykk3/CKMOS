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
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, Public, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import type { IdCardHolderType } from './id-generator';
import { type IdCardRow, IdCardService, type IssueIdCardInput, serializeIdCard } from './id-card.service';

class IssueIdCardDto {
  @IsIn(['STUDENT', 'FACULTY', 'HOD'])
  holderType!: 'STUDENT' | 'FACULTY' | 'HOD';

  @IsUUID()
  holderId!: string;
}

class BulkPublishIdCardsDto {
  @IsIn(['ALL', 'STUDENT', 'FACULTY', 'HOD'])
  holderType!: 'ALL' | 'STUDENT' | 'FACULTY' | 'HOD';

  @IsOptional()
  @IsString()
  departmentCode?: string;

  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

@ApiTags('id-cards')
@ApiBearerAuth()
@Controller('id-cards')
export class IdCardsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
    private readonly idCards: IdCardService,
  ) {}

  private assertAdmin(actor: AuthActor | undefined) {
    if (actor && resolveAccessTier(actor) !== 'admin') {
      throw new ForbiddenException({
        code: 'ID_CARD_ADMIN_REQUIRED',
        message: 'Issuing or revoking ID cards is restricted to administrators.',
      });
    }
  }

  private async collectUnpublishedHolders(
    tx: Prisma.TransactionClient,
    tenantId: string,
    opts?: { departmentCode?: string; holderType?: 'ALL' | 'STUDENT' | 'FACULTY' | 'HOD' },
  ): Promise<{
    unpublished: IssueIdCardInput[];
    counts: { students: number; faculty: number; hods: number; total: number };
    departments: Array<{
      code: string;
      name: string;
      students: number;
      faculty: number;
      hods: number;
      total: number;
    }>;
  }> {
    const deptFilter =
      opts?.departmentCode?.trim() && opts.departmentCode.trim().toUpperCase() !== 'ALL'
        ? opts.departmentCode.trim().toUpperCase()
        : null;
    const typeFilter = opts?.holderType ?? 'ALL';

    const [depts, activeCards, students, staff, hodUsers] = await Promise.all([
      tx.department.findMany({
        where: { tenantId },
        select: { code: true, name: true },
        orderBy: { code: 'asc' },
      }),
      tx.$queryRawUnsafe<Array<{ holderType: string; holderId: string }>>(
        `SELECT "holderType", "holderId" FROM "IdCard" WHERE "tenantId" = $1 AND "status" = 'ACTIVE'`,
        tenantId,
      ),
      tx.student.findMany({
        where: {
          tenantId,
          status: 'ACTIVE',
          ...(deptFilter ? { department: { code: deptFilter } } : {}),
        },
        include: {
          department: { select: { code: true } },
          programme: { select: { code: true } },
        },
        orderBy: { registrationNumber: 'asc' },
      }),
      tx.staffProfile.findMany({
        where: {
          tenantId,
          isActive: true,
          ...(deptFilter ? { department: { code: deptFilter } } : {}),
        },
        include: { department: { select: { code: true } } },
        orderBy: { employeeCode: 'asc' },
      }),
      tx.userRole.findMany({
        where: {
          role: { tenantId, code: 'HOD' },
          membership: { tenantId, isActive: true },
        },
        select: { membership: { select: { user: { select: { email: true } } } } },
      }),
    ]);

    const hodEmailSet = new Set(hodUsers.map((u) => u.membership.user.email.toLowerCase()));
    const activeStudentIds = new Set<string>();
    const activeStaffIds = new Set<string>();
    for (const c of activeCards) {
      if (c.holderType === 'STUDENT') activeStudentIds.add(c.holderId);
      if (c.holderType === 'FACULTY' || c.holderType === 'HOD') activeStaffIds.add(c.holderId);
    }

    const deptMap = new Map<
      string,
      { code: string; name: string; students: number; faculty: number; hods: number; total: number }
    >();
    for (const d of depts) {
      deptMap.set(d.code.toUpperCase(), {
        code: d.code,
        name: d.name,
        students: 0,
        faculty: 0,
        hods: 0,
        total: 0,
      });
    }

    const unpublished: IssueIdCardInput[] = [];
    const counts = { students: 0, faculty: 0, hods: 0, total: 0 };

    for (const s of students) {
      if (activeStudentIds.has(s.id)) continue;
      const dCode = s.department.code.toUpperCase();
      const bucket = deptMap.get(dCode);
      if (bucket) {
        bucket.students += 1;
        bucket.total += 1;
      }
      if (typeFilter === 'ALL' || typeFilter === 'STUDENT') {
        counts.students += 1;
        counts.total += 1;
        unpublished.push({
          holderType: 'STUDENT',
          holderId: s.id,
          holderCode: s.registrationNumber,
          holderName: s.fullName,
          holderEmail: s.email,
          departmentCode: s.department.code,
          designationOrProgramme: `${s.programme.code} · Sem ${s.semester}`,
        });
      }
    }

    for (const st of staff) {
      if (activeStaffIds.has(st.id)) continue;
      const isHod =
        hodEmailSet.has(st.email.toLowerCase()) ||
        st.designation.toUpperCase().includes('HOD') ||
        st.employeeCode.toUpperCase().startsWith('HOD');
      const role: 'FACULTY' | 'HOD' = isHod ? 'HOD' : 'FACULTY';
      const dCode = st.department.code.toUpperCase();
      const bucket = deptMap.get(dCode);
      if (bucket) {
        if (isHod) bucket.hods += 1;
        else bucket.faculty += 1;
        bucket.total += 1;
      }
      if (typeFilter === 'ALL' || typeFilter === role) {
        if (isHod) counts.hods += 1;
        else counts.faculty += 1;
        counts.total += 1;
        unpublished.push({
          holderType: role,
          holderId: st.id,
          holderCode: st.employeeCode,
          holderName: st.fullName,
          holderEmail: st.email,
          departmentCode: st.department.code,
          designationOrProgramme: st.designation,
        });
      }
    }

    return {
      unpublished,
      counts,
      departments: [...deptMap.values()],
    };
  }

  @Get()
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'holderType', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  async list(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('holderType') holderType?: string,
    @Query('status') status?: string,
    @Query('q') q?: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const clauses = ['"tenantId" = $1'];
      const params: unknown[] = [tenant.id];

      if (actor && tier !== 'admin') {
        params.push(actor.email.toLowerCase());
        clauses.push(`lower("holderEmail") = $${params.length}`);
      } else {
        if (holderType?.trim() && holderType.trim().toUpperCase() !== 'ALL') {
          params.push(holderType.trim().toUpperCase());
          clauses.push(`"holderType" = $${params.length}`);
        }
        if (status?.trim() && status.trim().toUpperCase() !== 'ALL') {
          params.push(status.trim().toUpperCase());
          clauses.push(`"status" = $${params.length}`);
        }
        if (q?.trim()) {
          params.push(`%${q.trim().toLowerCase()}%`);
          const idx = params.length;
          clauses.push(
            `(lower("holderName") LIKE $${idx} OR lower("holderCode") LIKE $${idx} OR lower("cardNumber") LIKE $${idx} OR lower("holderEmail") LIKE $${idx})`,
          );
        }
      }

      const [rows, countRows] = await Promise.all([
        tx.$queryRawUnsafe<IdCardRow[]>(
          `SELECT "id","cardNumber","holderType","holderId","holderCode",
                  "holderName","holderEmail","departmentCode","designationOrProgramme",
                  "status","issuedAt","validUntil"
           FROM "IdCard"
           WHERE ${clauses.join(' AND ')}
           ORDER BY "issuedAt" DESC
           LIMIT 200`,
          ...params,
        ),
        tx.$queryRawUnsafe<Array<{ total: bigint }>>(
          `SELECT COUNT(*)::bigint AS total FROM "IdCard" WHERE ${clauses.join(' AND ')}`,
          ...params,
        ),
      ]);
      return {
        institutionName: tenant.name,
        data: rows.map(serializeIdCard),
        totalCount: Number(countRows[0]?.total ?? rows.length),
        scope: tier,
      };
    });
  }

  /**
   * Returns exact counts of active Students, Faculty, and HODs who do not yet
   * have an ACTIVE published digital ID card.
   */
  @Get('unpublished-summary')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'departmentCode', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  async getUnpublishedSummary(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('departmentCode') departmentCode?: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const result = await this.collectUnpublishedHolders(tx, tenant.id, {
        departmentCode,
        holderType: 'ALL',
      });
      return {
        ...result.counts,
        departments: result.departments,
      };
    });
  }

  /**
   * Bulk-publishes digital ID cards strictly for active holders who do not yet
   * have an ACTIVE ID card. Supports dryRun preview and optional role/department filters.
   */
  @Post('bulk-publish')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async bulkPublish(
    @Body() dto: BulkPublishIdCardsDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const dryRun = Boolean(dto.dryRun);
    const deptLabel =
      dto.departmentCode?.trim() && dto.departmentCode.trim().toUpperCase() !== 'ALL'
        ? dto.departmentCode.trim().toUpperCase()
        : 'ALL';

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const { unpublished, counts } = await this.collectUnpublishedHolders(tx, tenant.id, {
        departmentCode: deptLabel,
        holderType: dto.holderType,
      });

      if (dryRun) {
        return {
          dryRun: true,
          holderType: dto.holderType,
          departmentCode: deptLabel,
          publishedCount: 0,
          eligibleCount: unpublished.length,
          byRole: {
            students: counts.students,
            faculty: counts.faculty,
            hods: counts.hods,
          },
          sampleHolders: unpublished.slice(0, 10).map((u) => ({
            holderType: u.holderType,
            holderCode: u.holderCode,
            holderName: u.holderName,
            departmentCode: u.departmentCode,
            designationOrProgramme: u.designationOrProgramme,
          })),
          sampleCards: [],
          remainingUnpublished: unpublished.length,
        };
      }

      const issued = await this.idCards.issueIdCardsBulk(
        tx,
        tenant.id,
        unpublished,
        actor?.userId,
      );

      if (issued.issuedCount > 0) {
        await this.audit.record(tx, {
          tenantId: tenant.id,
          actorId: actor?.userId,
          action: 'ID_CARDS_BULK_PUBLISHED',
          entityType: 'IdCard',
          entityId: tenant.id,
          metadata: {
            holderType: dto.holderType,
            departmentCode: deptLabel,
            publishedCount: issued.issuedCount,
            byRole: {
              students: counts.students,
              faculty: counts.faculty,
              hods: counts.hods,
            },
            sampleCardNumbers: issued.sampleCards.map((c) => c.cardNumber),
          },
          requestId: req.requestId,
        });
      }

      return {
        dryRun: false,
        holderType: dto.holderType,
        departmentCode: deptLabel,
        publishedCount: issued.issuedCount,
        eligibleCount: unpublished.length,
        byRole: {
          students: counts.students,
          faculty: counts.faculty,
          hods: counts.hods,
        },
        sampleHolders: [],
        sampleCards: issued.sampleCards,
        remainingUnpublished: Math.max(0, unpublished.length - issued.issuedCount),
      };
    });
  }

  /**
   * Public gate/campus verification endpoint returning strictly non-sensitive card status.
   * Never exposes email, internal DB UUIDs, or financial/academic records.
   */
  @Public()
  @Get('verify/:cardNumber')
  @ApiQuery({ name: 'tenant', required: false })
  async verifyPublic(
    @Param('cardNumber') cardNumberRaw: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    const cardNumber = cardNumberRaw.trim().toUpperCase();
    if (!/^IDC\d{2}-[A-Z0-9]{2,6}-\d{4,6}$/.test(cardNumber)) {
      throw new BadRequestException({
        code: 'INVALID_CARD_NUMBER',
        message: 'Card number must match format IDCYY-ROLE-0001.',
      });
    }
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<
        Array<{
          cardNumber: string;
          holderType: string;
          holderCode: string;
          holderName: string;
          departmentCode: string;
          designationOrProgramme: string;
          status: string;
          validUntil: Date | string;
        }>
      >(
        `SELECT "cardNumber","holderType","holderCode","holderName",
                "departmentCode","designationOrProgramme","status","validUntil"
         FROM "IdCard"
         WHERE "tenantId" = $1 AND upper("cardNumber") = $2
         LIMIT 1`,
        tenant.id,
        cardNumber,
      );
      const card = rows[0];
      if (!card) {
        return { valid: false, status: 'NOT_FOUND', cardNumber, institutionName: tenant.name };
      }
      const validUntil =
        card.validUntil instanceof Date
          ? card.validUntil.toISOString().slice(0, 10)
          : String(card.validUntil).slice(0, 10);
      const todayIso = new Date().toISOString().slice(0, 10);
      const expired = validUntil < todayIso;
      return {
        valid: card.status === 'ACTIVE' && !expired,
        expired,
        status: expired && card.status === 'ACTIVE' ? 'EXPIRED' : card.status,
        institutionName: tenant.name,
        cardNumber: card.cardNumber,
        holderType: card.holderType,
        holderCode: card.holderCode,
        holderName: card.holderName,
        departmentCode: card.departmentCode,
        designationOrProgramme: card.designationOrProgramme,
        validUntil,
      };
    });
  }

  @Post('issue')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async issue(
    @Body() dto: IssueIdCardDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      let cardInput: {
        holderType: IdCardHolderType;
        holderId: string;
        holderCode: string;
        holderName: string;
        holderEmail: string;
        departmentCode: string;
        designationOrProgramme: string;
      };

      if (dto.holderType === 'STUDENT') {
        const s = await tx.student.findFirst({
          where: { id: dto.holderId, tenantId: tenant.id },
          include: {
            department: { select: { code: true } },
            programme: { select: { code: true } },
          },
        });
        if (!s) throw new NotFoundException({ code: 'STUDENT_NOT_FOUND', message: 'Student not found.' });
        cardInput = {
          holderType: 'STUDENT',
          holderId: s.id,
          holderCode: s.registrationNumber,
          holderName: s.fullName,
          holderEmail: s.email,
          departmentCode: s.department.code,
          designationOrProgramme: `${s.programme.code} · Sem ${s.semester}`,
        };
      } else {
        const st = await tx.staffProfile.findFirst({
          where: { id: dto.holderId, tenantId: tenant.id },
          include: { department: { select: { code: true } } },
        });
        if (!st) throw new NotFoundException({ code: 'STAFF_NOT_FOUND', message: 'Staff profile not found.' });
        cardInput = {
          holderType: dto.holderType,
          holderId: st.id,
          holderCode: st.employeeCode,
          holderName: st.fullName,
          holderEmail: st.email,
          departmentCode: st.department.code,
          designationOrProgramme: st.designation,
        };
      }

      const card = await this.idCards.issueIdCard(tx, tenant.id, cardInput, actor?.userId);

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'ID_CARD_ISSUED',
        entityType: 'IdCard',
        entityId: card.id,
        metadata: {
          cardNumber: card.cardNumber,
          holderType: card.holderType,
          holderCode: card.holderCode,
        },
        requestId: req.requestId,
      });

      return card;
    });
  }

  @Post(':id/revoke')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  async revoke(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    this.assertAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.$queryRawUnsafe<Array<{ id: string; cardNumber: string; status: string }>>(
        `SELECT "id","cardNumber","status" FROM "IdCard" WHERE "tenantId" = $1 AND "id" = $2 LIMIT 1`,
        tenant.id,
        id,
      );
      const card = rows[0];
      if (!card) throw new NotFoundException({ code: 'ID_CARD_NOT_FOUND', message: 'ID card not found.' });
      if (card.status === 'REVOKED') {
        throw new BadRequestException({ code: 'ALREADY_REVOKED', message: 'This ID card is already revoked.' });
      }
      await tx.$queryRawUnsafe(
        `UPDATE "IdCard" SET "status" = 'REVOKED' WHERE "tenantId" = $1 AND "id" = $2`,
        tenant.id,
        id,
      );
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'ID_CARD_REVOKED',
        entityType: 'IdCard',
        entityId: id,
        metadata: { cardNumber: card.cardNumber },
        requestId: req.requestId,
      });
      return { id, cardNumber: card.cardNumber, status: 'REVOKED' };
    });
  }
}
