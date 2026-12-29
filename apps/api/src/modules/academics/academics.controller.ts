import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type {
  CourseOfferingDto,
  DepartmentDto,
  ProgrammeDto,
} from '@ckmos/shared-types';
import { RequirePermissions } from '../auth/auth.decorators';
import { AcademicsService } from './academics.service';

@ApiTags('academics')
@ApiBearerAuth()
@RequirePermissions('overview:read')
@Controller('academics')
export class AcademicsController {
  constructor(private readonly academics: AcademicsService) {}

  @Get('departments')
  @ApiQuery({ name: 'tenant', required: false })
  listDepartments(@Query('tenant') tenant?: string): Promise<DepartmentDto[]> {
    return this.academics.listDepartments(tenant);
  }

  @Get('programmes')
  @ApiQuery({ name: 'tenant', required: false })
  listProgrammes(@Query('tenant') tenant?: string): Promise<ProgrammeDto[]> {
    return this.academics.listProgrammes(tenant);
  }

  @Get('course-offerings')
  @ApiQuery({ name: 'tenant', required: false })
  listCourseOfferings(@Query('tenant') tenant?: string): Promise<CourseOfferingDto[]> {
    return this.academics.listCourseOfferings(tenant);
  }
}
