import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type {
  AttendanceSessionSummaryDto,
  PaginatedResponse,
} from '@ckmos/shared-types';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { AttendanceService } from './attendance.service';
import {
  ListAttendanceSessionsQueryDto,
  SubmitBatchAttendanceDto,
} from './dto/attendance.dto';

@ApiTags('attendance')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Post('sessions/batch')
  @RequirePermissions('attendance:write')
  @ApiQuery({ name: 'tenant', required: false, description: 'Dev-only tenant slug override' })
  submitBatch(
    @Body() dto: SubmitBatchAttendanceDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<AttendanceSessionSummaryDto> {
    return this.attendance.submitBatch(dto, actor, req.requestId, tenant);
  }

  @Get('sessions')
  @RequirePermissions('attendance:read')
  listSessions(
    @Query() query: ListAttendanceSessionsQueryDto,
    @CurrentActor() actor: AuthActor | undefined,
  ): Promise<PaginatedResponse<AttendanceSessionSummaryDto>> {
    return this.attendance.listSessions(query, actor);
  }
}
