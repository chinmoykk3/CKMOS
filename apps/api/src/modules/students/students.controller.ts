import { Body, Controller, Delete, ForbiddenException, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type {
  BulkStudentImportResultDto,
  PaginatedResponse,
  StudentSummaryDto,
} from '@ckmos/shared-types';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { isSuperAdmin } from '../auth/scope-filter';
import {
  BulkImportStudentsDto,
  CreateStudentDto,
  ListStudentsQueryDto,
  PromoteStudentsDto,
  UpdateStudentDto,
} from './dto/student.dto';
import { StudentsService } from './students.service';

@ApiTags('students')
@ApiBearerAuth()
@Controller('students')
export class StudentsController {
  constructor(private readonly students: StudentsService) {}

  @Get()
  @RequirePermissions('student:read')
  list(
    @Query() query: ListStudentsQueryDto,
    @CurrentActor() actor: AuthActor | undefined,
  ): Promise<PaginatedResponse<StudentSummaryDto>> {
    if (actor && actor.roles.length === 1 && actor.roles[0] === 'STUDENT') {
      throw new ForbiddenException({
        code: 'STUDENT_DIRECTORY_RESTRICTED',
        message: 'Students cannot browse the full student directory. Use your personal portal.',
      });
    }
    return this.students.list(query, actor);
  }

  @Get(':id')
  @RequirePermissions('student:read')
  getById(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenant?: string,
  ): Promise<StudentSummaryDto> {
    if (
      actor &&
      actor.roles.length === 1 &&
      actor.roles[0] === 'STUDENT' &&
      actor.studentId !== id
    ) {
      throw new ForbiddenException({
        code: 'STUDENT_SELF_ONLY',
        message: 'Students can only view their own profile record.',
      });
    }
    return this.students.getById(id, tenant);
  }

  @Post('promote')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  promote(
    @Body() dto: PromoteStudentsDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    if (actor && !isSuperAdmin(actor)) {
      throw new ForbiddenException({
        code: 'SUPER_ADMIN_ONLY',
        message: 'Only administrators can promote student batches.',
      });
    }
    return this.students.promoteBatch(dto, actor?.userId, req.requestId, tenant);
  }

  @Post('bulk-import')
  @RequirePermissions('student:bulk_import')
  @ApiQuery({ name: 'tenant', required: false, description: 'Dev-only tenant slug override' })
  bulkImport(
    @Body() dto: BulkImportStudentsDto,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<BulkStudentImportResultDto> {
    return this.students.bulkImport(dto, req.requestId, tenant);
  }

  @Post()
  @RequirePermissions('student:write')
  create(
    @Body() dto: CreateStudentDto,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<StudentSummaryDto> {
    return this.students.create(dto, req.requestId, tenant);
  }

  @Patch(':id')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateStudentDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<StudentSummaryDto> {
    if (actor && !isSuperAdmin(actor)) {
      throw new ForbiddenException({
        code: 'SUPER_ADMIN_ONLY',
        message: 'Only administrators can update student records.',
      });
    }
    return this.students.update(id, dto, actor?.userId, req.requestId, tenant);
  }

  @Delete(':id')
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  remove(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    if (actor && !isSuperAdmin(actor)) {
      throw new ForbiddenException({
        code: 'SUPER_ADMIN_ONLY',
        message: 'Only administrators can delete student records.',
      });
    }
    return this.students.remove(id, actor?.userId, req.requestId, tenant);
  }
}
