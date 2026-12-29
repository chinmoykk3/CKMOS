import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type {
  LeaveRequestDto,
  PaginatedResponse,
  StaffProfileDto,
  TimetableSlotDto,
} from '@ckmos/shared-types';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import {
  CreateLeaveRequestDto,
  CreateStaffDto,
  ListStaffQueryDto,
} from './dto/staff.dto';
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

  @Get('timetable')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  listTimetable(@Query('tenant') tenant?: string): Promise<TimetableSlotDto[]> {
    return this.staff.listTimetable(tenant);
  }

  @Get('leave-requests')
  @RequirePermissions('overview:read')
  @ApiQuery({ name: 'tenant', required: false })
  listLeaveRequests(@Query('tenant') tenant?: string): Promise<LeaveRequestDto[]> {
    return this.staff.listLeaveRequests(tenant);
  }

  @Post('leave-requests')
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false })
  createLeaveRequest(
    @Body() dto: CreateLeaveRequestDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<LeaveRequestDto> {
    return this.staff.createLeaveRequest(dto, actor?.userId, req.requestId, tenant);
  }
}
