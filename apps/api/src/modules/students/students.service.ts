import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type {
  BulkStudentImportResultDto,
  PaginatedResponse,
  StudentSummaryDto,
} from '@ckmos/shared-types';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { IdCardService } from '../institution/id-card.service';
import type { AuthActor } from '../auth/rbac.policy';
import { getActorDepartmentIds, resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import {
  IMPORT_CHUNK_SIZE,
  MAX_IMPORT_ROWS,
  validateStudentImportCsv,
} from './bulk-import';
import { planBulkPromotion, type PromotionDecision } from './promotion.rules';
import {
  BulkImportStudentsDto,
  CreateStudentDto,
  ListStudentsQueryDto,
  PromoteStudentsDto,
  UpdateStudentDto,
} from './dto/student.dto';

@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
    private readonly idCards: IdCardService,
  ) {}

  async list(
    query: ListStudentsQueryDto,
    actor?: AuthActor,
  ): Promise<PaginatedResponse<StudentSummaryDto>> {
    const tenant = await this.tenants.resolveActiveTenant(query.tenant);
    const { limit, cursor } = parseCursorPagination(query.limit, query.cursor);
    const search = query.search?.trim();
    const deptCode = query.department?.trim().toUpperCase();
    const tier = resolveAccessTier(actor);
    const deptIds = getActorDepartmentIds(actor);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.student.findMany({
        where: {
          tenantId: tenant.id,
          ...(tier === 'hod' || (tier === 'faculty' && deptIds.length > 0)
            ? { departmentId: { in: deptIds } }
            : deptCode
              ? { department: { code: deptCode } }
              : {}),
          ...(search
            ? {
                OR: [
                  { fullName: { contains: search, mode: 'insensitive' } },
                  { registrationNumber: { contains: search, mode: 'insensitive' } },
                  { email: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: {
          department: { select: { code: true, name: true } },
          programme: { select: { code: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      const page = buildCursorPage(rows, limit);
      return {
        data: page.data.map((s) => ({
          id: s.id,
          registrationNumber: s.registrationNumber,
          fullName: s.fullName,
          email: s.email,
          departmentCode: s.department.code,
          departmentName: s.department.name,
          programmeCode: s.programme.code,
          semester: s.semester,
          status: s.status,
          attendancePercent: s.attendancePercent !== null ? Number(s.attendancePercent) : null,
          createdAt: s.createdAt.toISOString(),
        })),
        pagination: page.pagination,
      };
    });
  }

  async getById(id: string, tenantSlug?: string): Promise<StudentSummaryDto> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const s = await tx.student.findFirst({
        where: { id, tenantId: tenant.id },
        include: {
          department: { select: { code: true, name: true } },
          programme: { select: { code: true } },
        },
      });
      if (!s) {
        throw new NotFoundException({
          code: 'STUDENT_NOT_FOUND',
          message: 'Student record was not found in this institution.',
        });
      }
      return {
        id: s.id,
        registrationNumber: s.registrationNumber,
        fullName: s.fullName,
        email: s.email,
        departmentCode: s.department.code,
        departmentName: s.department.name,
        programmeCode: s.programme.code,
        semester: s.semester,
        status: s.status,
        attendancePercent: s.attendancePercent !== null ? Number(s.attendancePercent) : null,
        createdAt: s.createdAt.toISOString(),
      };
    });
  }

  async create(
    dto: CreateStudentDto,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<StudentSummaryDto> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const dept = await tx.department.findFirst({
        where: { id: dto.departmentId, tenantId: tenant.id },
        select: { id: true, code: true },
      });
      if (!dept) {
        throw new NotFoundException({
          code: 'DEPARTMENT_NOT_FOUND',
          message: 'Department was not found in this institution.',
        });
      }

      const registrationNumber = dto.registrationNumber?.trim()
        ? dto.registrationNumber.trim().toUpperCase()
        : await this.idCards.nextAllottedId(tx, tenant.id, 'STU', dept.code);

      const duplicate = await tx.student.findUnique({
        where: {
          tenantId_registrationNumber: {
            tenantId: tenant.id,
            registrationNumber,
          },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException({
          code: 'DUPLICATE_REGISTRATION_NUMBER',
          message: `Registration number "${registrationNumber}" already exists in this institution.`,
        });
      }

      const created = await tx.student.create({
        data: {
          tenantId: tenant.id,
          registrationNumber,
          fullName: dto.fullName.trim(),
          email: dto.email.trim().toLowerCase(),
          departmentId: dto.departmentId,
          programmeId: dto.programmeId,
          semester: dto.semester,
        },
        include: {
          department: { select: { code: true, name: true } },
          programme: { select: { code: true } },
        },
      });

      const idCard = await this.idCards.issueIdCard(tx, tenant.id, {
        holderType: 'STUDENT',
        holderId: created.id,
        holderCode: created.registrationNumber,
        holderName: created.fullName,
        holderEmail: created.email,
        departmentCode: created.department.code,
        designationOrProgramme: `${created.programme.code} · Sem ${created.semester}`,
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        action: 'STUDENT_CREATED',
        entityType: 'Student',
        entityId: created.id,
        metadata: {
          registrationNumber: created.registrationNumber,
          cardNumber: idCard.cardNumber,
          autoAllottedId: !dto.registrationNumber?.trim(),
        },
        requestId,
      });

      return {
        id: created.id,
        registrationNumber: created.registrationNumber,
        fullName: created.fullName,
        email: created.email,
        departmentCode: created.department.code,
        departmentName: created.department.name,
        programmeCode: created.programme.code,
        semester: created.semester,
        status: created.status,
        attendancePercent: null,
        createdAt: created.createdAt.toISOString(),
      };
    });
  }

  /**
   * Validates and optionally imports up to 5,000 students in bounded chunks of 200.
   * Defaults to dryRun=true so administrators review duplicates and row errors before committing.
   */
  async bulkImport(
    dto: BulkImportStudentsDto,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<BulkStudentImportResultDto> {
    const dryRun = dto.dryRun ?? true;
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [departments, programmes, existing] = await Promise.all([
        tx.department.findMany({
          where: { tenantId: tenant.id },
          select: { id: true, code: true },
        }),
        tx.programme.findMany({
          where: { tenantId: tenant.id },
          select: { id: true, code: true, departmentId: true },
        }),
        tx.student.findMany({
          where: { tenantId: tenant.id },
          select: { registrationNumber: true },
        }),
      ]);

      const validation = validateStudentImportCsv(dto.csvContent, {
        departmentsByCode: new Map(departments.map((d) => [d.code.toUpperCase(), d.id])),
        programmesByCode: new Map(
          programmes.map((p) => [
            p.code.toUpperCase(),
            { id: p.id, departmentId: p.departmentId },
          ]),
        ),
        existingRegNumbers: new Set(existing.map((e) => e.registrationNumber)),
      });

      if (validation.missingHeaders.length > 0) {
        throw new BadRequestException({
          code: 'MISSING_CSV_HEADERS',
          message: `Missing required CSV headers: ${validation.missingHeaders.join(', ')}.`,
        });
      }

      if (validation.exceedsLimit) {
        throw new BadRequestException({
          code: 'CSV_ROW_LIMIT_EXCEEDED',
          message: `CSV has ${validation.totalRows} rows. Split into batches of at most ${MAX_IMPORT_ROWS} rows.`,
        });
      }

      let createdCount = 0;
      if (!dryRun && validation.validRows.length > 0) {
        for (let offset = 0; offset < validation.validRows.length; offset += IMPORT_CHUNK_SIZE) {
          const chunk = validation.validRows.slice(offset, offset + IMPORT_CHUNK_SIZE);
          const inserted = await tx.student.createMany({
            data: chunk.map((row) => ({ ...row, tenantId: tenant.id })),
            skipDuplicates: true,
          });
          createdCount += inserted.count;
        }

        await this.audit.record(tx, {
          tenantId: tenant.id,
          action: 'STUDENT_BULK_IMPORTED',
          entityType: 'Student',
          entityId: tenant.id,
          metadata: {
            totalRows: validation.totalRows,
            createdCount,
            skippedDuplicateCount: validation.skippedDuplicateCount,
            errorCount: validation.errorCount,
          },
          requestId,
        });

        await tx.outboxEvent.create({
          data: {
            tenantId: tenant.id,
            eventType: 'student.created',
            correlationId: requestId || tenant.id,
            payload: { bulk: true, createdCount },
          },
        });
      }

      return {
        dryRun,
        totalRows: validation.totalRows,
        validCount: validation.validRows.length,
        createdCount,
        skippedDuplicateCount: validation.skippedDuplicateCount,
        errorCount: validation.errorCount,
        errors: validation.errors,
        hasMoreErrors: validation.hasMoreErrors,
      };
    });
  }

  async promoteBatch(
    dto: PromoteStudentsDto,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<{
    dryRun: boolean;
    totalEvaluated: number;
    promotedCount: number;
    graduatedCount: number;
    skippedCount: number;
    preview: PromotionDecision[];
    hasMorePreview: boolean;
  }> {
    const dryRun = dto.dryRun ?? true;
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const students = await tx.student.findMany({
        where: {
          tenantId: tenant.id,
          ...(dto.departmentId ? { departmentId: dto.departmentId } : {}),
          ...(dto.programmeId ? { programmeId: dto.programmeId } : {}),
          ...(dto.currentSemester !== undefined ? { semester: dto.currentSemester } : {}),
        },
        include: {
          department: { select: { code: true } },
          programme: { select: { code: true, durationYrs: true } },
        },
        orderBy: [{ semester: 'asc' }, { registrationNumber: 'asc' }],
        take: 5000,
      });

      const plan = planBulkPromotion(
        students.map((s) => ({
          id: s.id,
          registrationNumber: s.registrationNumber,
          fullName: s.fullName,
          departmentCode: s.department.code,
          programmeCode: s.programme.code,
          programmeDurationYrs: s.programme.durationYrs,
          semester: s.semester,
          status: s.status,
        })),
      );

      let promotedCount = plan.toPromote.length;
      let graduatedCount = plan.toGraduate.length;

      if (!dryRun && (plan.toPromote.length > 0 || plan.toGraduate.length > 0)) {
        // Group promotions by currentSemester for fast set-based updates
        const bySem = new Map<number, string[]>();
        for (const item of plan.toPromote) {
          const list = bySem.get(item.currentSemester) ?? [];
          list.push(item.studentId);
          bySem.set(item.currentSemester, list);
        }

        promotedCount = 0;
        for (const [sem, ids] of bySem.entries()) {
          for (let i = 0; i < ids.length; i += IMPORT_CHUNK_SIZE) {
            const res = await tx.student.updateMany({
              where: { id: { in: ids.slice(i, i + IMPORT_CHUNK_SIZE) }, tenantId: tenant.id },
              data: { semester: sem + 1 },
            });
            promotedCount += res.count;
          }
        }

        graduatedCount = 0;
        const gradIds = plan.toGraduate.map((g) => g.studentId);
        for (let i = 0; i < gradIds.length; i += IMPORT_CHUNK_SIZE) {
          const res = await tx.student.updateMany({
            where: { id: { in: gradIds.slice(i, i + IMPORT_CHUNK_SIZE) }, tenantId: tenant.id },
            data: { status: 'GRADUATED' },
          });
          graduatedCount += res.count;
        }

        await this.audit.record(tx, {
          tenantId: tenant.id,
          actorId,
          action: 'STUDENTS_BULK_PROMOTED',
          entityType: 'Student',
          entityId: tenant.id,
          metadata: {
            departmentId: dto.departmentId ?? null,
            programmeId: dto.programmeId ?? null,
            currentSemester: dto.currentSemester ?? null,
            promotedCount,
            graduatedCount,
            skippedCount: plan.skipped.length,
          },
          requestId,
        });

        await tx.outboxEvent.create({
          data: {
            tenantId: tenant.id,
            eventType: 'students.promoted',
            correlationId: requestId || tenant.id,
            payload: { promotedCount, graduatedCount, skippedCount: plan.skipped.length },
          },
        });
      }

      const combined = [...plan.toPromote, ...plan.toGraduate, ...plan.skipped];
      return {
        dryRun,
        totalEvaluated: plan.totalEvaluated,
        promotedCount,
        graduatedCount,
        skippedCount: plan.skipped.length,
        preview: combined.slice(0, 40),
        hasMorePreview: combined.length > 40,
      };
    });
  }

  async update(
    id: string,
    dto: UpdateStudentDto,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<StudentSummaryDto> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const existing = await tx.student.findFirst({
        where: { id, tenantId: tenant.id },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'STUDENT_NOT_FOUND',
          message: 'Student record was not found in this institution.',
        });
      }

      if (dto.departmentId) {
        const dept = await tx.department.findFirst({
          where: { id: dto.departmentId, tenantId: tenant.id },
          select: { id: true },
        });
        if (!dept) {
          throw new NotFoundException({
            code: 'DEPARTMENT_NOT_FOUND',
            message: 'Department was not found in this institution.',
          });
        }
      }
      if (dto.programmeId) {
        const prog = await tx.programme.findFirst({
          where: { id: dto.programmeId, tenantId: tenant.id },
          select: { id: true },
        });
        if (!prog) {
          throw new NotFoundException({
            code: 'PROGRAMME_NOT_FOUND',
            message: 'Programme was not found in this institution.',
          });
        }
      }

      const data: Record<string, unknown> = {};
      if (dto.fullName !== undefined) data.fullName = dto.fullName.trim();
      if (dto.email !== undefined) data.email = dto.email.trim().toLowerCase();
      if (dto.departmentId !== undefined) data.departmentId = dto.departmentId;
      if (dto.programmeId !== undefined) data.programmeId = dto.programmeId;
      if (dto.semester !== undefined) data.semester = dto.semester;
      if (dto.status !== undefined) data.status = dto.status;

      if (Object.keys(data).length === 0) {
        throw new BadRequestException({
          code: 'NO_CHANGES_SUPPLIED',
          message: 'Provide at least one student field to update.',
        });
      }

      const updated = await tx.student.update({
        where: { id: existing.id },
        data,
        include: {
          department: { select: { code: true, name: true } },
          programme: { select: { code: true } },
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'STUDENT_UPDATED',
        entityType: 'Student',
        entityId: updated.id,
        metadata: {
          registrationNumber: updated.registrationNumber,
          changedFields: Object.keys(data),
          previousStatus: existing.status,
          nextStatus: updated.status,
          previousSemester: existing.semester,
          nextSemester: updated.semester,
        },
        requestId,
      });

      return {
        id: updated.id,
        registrationNumber: updated.registrationNumber,
        fullName: updated.fullName,
        email: updated.email,
        departmentCode: updated.department.code,
        departmentName: updated.department.name,
        programmeCode: updated.programme.code,
        semester: updated.semester,
        status: updated.status,
        attendancePercent: updated.attendancePercent !== null ? Number(updated.attendancePercent) : null,
        createdAt: updated.createdAt.toISOString(),
      };
    });
  }

  async remove(
    id: string,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<{ id: string; registrationNumber: string; fullName: string; deleted: true; revokedIdCards: number }> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const student = await tx.student.findFirst({
        where: { id, tenantId: tenant.id },
        include: {
          _count: {
            select: {
              attendanceRecords: true,
              invoices: true,
              marksEntries: true,
            },
          },
        },
      });
      if (!student) {
        throw new NotFoundException({
          code: 'STUDENT_NOT_FOUND',
          message: 'Student record was not found in this institution.',
        });
      }

      const [concessionRows, refundRows] = await Promise.all([
        tx.$queryRaw<Array<{ count: number }>>`
          SELECT COUNT(*)::int AS count FROM "Concession"
          WHERE "tenantId" = ${tenant.id} AND "studentId" = ${student.id}
        `,
        tx.$queryRaw<Array<{ count: number }>>`
          SELECT COUNT(*)::int AS count FROM "Refund"
          WHERE "tenantId" = ${tenant.id} AND "studentId" = ${student.id}
        `,
      ]);
      const concessionCount = concessionRows[0]?.count ?? 0;
      const refundCount = refundRows[0]?.count ?? 0;

      const blockers: string[] = [];
      if (student._count.invoices > 0) blockers.push(`${student._count.invoices} fee invoice(s)`);
      if (concessionCount > 0) blockers.push(`${concessionCount} concession(s)`);
      if (refundCount > 0) blockers.push(`${refundCount} refund(s)`);
      if (student._count.attendanceRecords > 0) {
        blockers.push(`${student._count.attendanceRecords} attendance record(s)`);
      }
      if (student._count.marksEntries > 0) {
        blockers.push(`${student._count.marksEntries} exam marks entry(s)`);
      }

      if (blockers.length > 0) {
        throw new ConflictException({
          code: 'STUDENT_HAS_RECORDS',
          message: `Cannot delete ${student.registrationNumber} (${student.fullName}) because ${blockers.join(', ')} are linked. Official financial and academic records are retained for audit.`,
        });
      }

      const revokedIdCards = await tx.$executeRaw`
        UPDATE "IdCard"
        SET "status" = 'REVOKED'
        WHERE "tenantId" = ${tenant.id}
          AND "holderType" = 'STUDENT'
          AND "holderId" = ${student.id}
          AND "status" = 'ACTIVE'
      `;

      await tx.student.delete({ where: { id: student.id } });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'STUDENT_DELETED',
        entityType: 'Student',
        entityId: student.id,
        metadata: {
          registrationNumber: student.registrationNumber,
          fullName: student.fullName,
          email: student.email,
          revokedIdCards,
        },
        requestId,
      });

      return {
        id: student.id,
        registrationNumber: student.registrationNumber,
        fullName: student.fullName,
        deleted: true,
        revokedIdCards,
      };
    });
  }
}
