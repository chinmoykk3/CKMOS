import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type {
  BulkStudentImportResultDto,
  PaginatedResponse,
  StudentSummaryDto,
} from '@ckmos/shared-types';
import {
  BulkImportStudentsDto,
  CreateStudentDto,
  ListStudentsQueryDto,
} from './dto/student.dto';
import { StudentsService } from './students.service';

@ApiTags('students')
@Controller('students')
export class StudentsController {
  constructor(private readonly students: StudentsService) {}

  @Get()
  list(@Query() query: ListStudentsQueryDto): Promise<PaginatedResponse<StudentSummaryDto>> {
    return this.students.list(query);
  }

  @Get(':id')
  getById(
    @Param('id') id: string,
    @Query('tenant') tenant?: string,
  ): Promise<StudentSummaryDto> {
    return this.students.getById(id, tenant);
  }

  @Post('bulk-import')
  @ApiQuery({ name: 'tenant', required: false, description: 'Dev-only tenant slug override' })
  bulkImport(
    @Body() dto: BulkImportStudentsDto,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<BulkStudentImportResultDto> {
    return this.students.bulkImport(dto, req.requestId, tenant);
  }

  @Post()
  create(
    @Body() dto: CreateStudentDto,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<StudentSummaryDto> {
    return this.students.create(dto, req.requestId, tenant);
  }
}
