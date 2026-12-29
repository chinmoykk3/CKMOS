import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { PaginatedResponse, StudentSummaryDto } from '@ckmos/shared-types';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TenantService } from '../tenancy/tenant.service';
import { CreateStudentDto, ListStudentsQueryDto } from './dto/student.dto';

@Injectable()
export class StudentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListStudentsQueryDto): Promise<PaginatedResponse<StudentSummaryDto>> {
    const tenant = await this.tenants.resolveActiveTenant(query.tenant);
    const { limit, cursor } = parseCursorPagination(query.limit, query.cursor);
    const search = query.search?.trim();
    const deptCode = query.department?.trim().toUpperCase();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.student.findMany({
        where: {
          tenantId: tenant.id,
          ...(deptCode ? { department: { code: deptCode } } : {}),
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
      const duplicate = await tx.student.findUnique({
        where: {
          tenantId_registrationNumber: {
            tenantId: tenant.id,
            registrationNumber: dto.registrationNumber,
          },
        },
        select: { id: true },
      });
      if (duplicate) {
        throw new ConflictException({
          code: 'DUPLICATE_REGISTRATION_NUMBER',
          message: `Registration number "${dto.registrationNumber}" already exists in this institution.`,
        });
      }

      const created = await tx.student.create({
        data: {
          tenantId: tenant.id,
          registrationNumber: dto.registrationNumber,
          fullName: dto.fullName,
          email: dto.email,
          departmentId: dto.departmentId,
          programmeId: dto.programmeId,
          semester: dto.semester,
        },
        include: {
          department: { select: { code: true, name: true } },
          programme: { select: { code: true } },
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        action: 'STUDENT_CREATED',
        entityType: 'Student',
        entityId: created.id,
        metadata: { registrationNumber: created.registrationNumber },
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
}
