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
import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, Public, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import type { IdCardHolderType } from './id-generator';
import { type IdCardRow, IdCardService, serializeIdCard } from './id-card.service';

class IssueIdCardDto {
  @IsIn(['STUDENT', 'FACULTY', 'HOD'])
  holderType!: 'STUDENT' | 'FACULTY' | 'HOD';

  @IsUUID()
  holderId!: string;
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

      const rows = await tx.$queryRawUnsafe<IdCardRow[]>(
        `SELECT "id","cardNumber","holderType","holderId","holderCode",
                "holderName","holderEmail","departmentCode","designationOrProgramme",
                "status","issuedAt","validUntil"
         FROM "IdCard"
         WHERE ${clauses.join(' AND ')}
         ORDER BY "issuedAt" DESC
         LIMIT 200`,
        ...params,
      );
      return {
        institutionName: tenant.name,
        data: rows.map(serializeIdCard),
        scope: tier,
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
