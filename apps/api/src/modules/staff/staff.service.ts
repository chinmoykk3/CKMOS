import { ConflictException, Injectable } from '@nestjs/common';
import type { PaginatedResponse, StaffProfileDto } from '@ckmos/shared-types';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TenantService } from '../tenancy/tenant.service';
import { CreateStaffDto, ListStaffQueryDto } from './dto/staff.dto';

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListStaffQueryDto): Promise<PaginatedResponse<StaffProfileDto>> {
    const tenant = await this.tenants.resolveActiveTenant(query.tenant);
    const { limit, cursor } = parseCursorPagination(query.limit, query.cursor);
    const search = query.search?.trim();
    const deptCode = query.department?.trim().toUpperCase();

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.staffProfile.findMany({
        where: {
          tenantId: tenant.id,
          ...(deptCode ? { department: { code: deptCode } } : {}),
          ...(search
            ? {
                OR: [
                  { fullName: { contains: search, mode: 'insensitive' } },
                  { employeeCode: { contains: search, mode: 'insensitive' } },
                  { email: { contains: search, mode: 'insensitive' } },
                  { designation: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: { department: { select: { code: true, name: true } } },
        orderBy: [{ employeeCode: 'asc' }, { id: 'asc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });

      const page = buildCursorPage(rows, limit);
      return {
        data: page.data.map((s) => ({
          id: s.id,
          employeeCode: s.employeeCode,
          fullName: s.fullName,
          email: s.email,
          departmentCode: s.department.code,
          departmentName: s.department.name,
          designation: s.designation,
          isActive: s.isActive,
          createdAt: s.createdAt.toISOString(),
        })),
        pagination: page.pagination,
      };
    });
  }

  async create(
    dto: CreateStaffDto,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<StaffProfileDto> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const dup = await tx.staffProfile.findUnique({
        where: {
          tenantId_employeeCode: { tenantId: tenant.id, employeeCode: dto.employeeCode },
        },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictException({
          code: 'DUPLICATE_EMPLOYEE_CODE',
          message: `Employee code "${dto.employeeCode}" already exists in this institution.`,
        });
      }

      const created = await tx.staffProfile.create({
        data: {
          tenantId: tenant.id,
          employeeCode: dto.employeeCode.trim(),
          fullName: dto.fullName.trim(),
          email: dto.email.trim().toLowerCase(),
          departmentId: dto.departmentId,
          designation: dto.designation.trim(),
        },
        include: { department: { select: { code: true, name: true } } },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'STAFF_CREATED',
        entityType: 'StaffProfile',
        entityId: created.id,
        metadata: { employeeCode: created.employeeCode, designation: created.designation },
        requestId,
      });

      return {
        id: created.id,
        employeeCode: created.employeeCode,
        fullName: created.fullName,
        email: created.email,
        departmentCode: created.department.code,
        departmentName: created.department.name,
        designation: created.designation,
        isActive: created.isActive,
        createdAt: created.createdAt.toISOString(),
      };
    });
  }
}
