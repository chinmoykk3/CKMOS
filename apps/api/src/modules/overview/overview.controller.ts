import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { OverviewSummaryDto } from '@ckmos/shared-types';
import { RequirePermissions } from '../auth/auth.decorators';
import { OverviewService } from './overview.service';

@ApiTags('overview')
@ApiBearerAuth()
@Controller('overview')
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get('summary')
  @RequirePermissions('overview:read')
  @Header('Cache-Control', 'private, max-age=30')
  @ApiQuery({ name: 'tenant', required: false, description: 'Dev-only tenant slug override' })
  getSummary(@Query('tenant') tenant?: string): Promise<OverviewSummaryDto> {
    return this.overview.getSummary(tenant);
  }
}
