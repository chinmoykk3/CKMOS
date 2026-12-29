import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { PaginatedResponse, StaffProfileDto } from '@ckmos/shared-types';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { CreateStaffDto, ListStaffQueryDto } from './dto/staff.dto';
import { StaffService } from './staff.service';

@ApiTags('staff')
@ApiBearerAuth()
@Controller('staff')
export class StaffController {
  constructor(private readonly staff: StaffService) {}

  @Get()
  @RequirePermissions('overview:read')
  list(@Query() query: ListStaffQueryDto): Promise<PaginatedResponse<StaffProfileDto>> {
    return this.staff.list(query);
  }

  @Post()
  @RequirePermissions('tenant:manage')
  @ApiQuery({ name: 'tenant', required: false })
  create(
    @Body() dto: CreateStaffDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<StaffProfileDto> {
    return this.staff.create(dto, actor?.userId, req.requestId, tenant);
  }
}
