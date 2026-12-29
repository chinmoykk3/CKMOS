import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import type { OverviewSummaryDto } from '@ckmos/shared-types';
import { OverviewService } from './overview.service';

@ApiTags('overview')
@Controller('overview')
export class OverviewController {
  constructor(private readonly overview: OverviewService) {}

  @Get('summary')
  @Header('Cache-Control', 'private, max-age=30')
  @ApiQuery({ name: 'tenant', required: false, description: 'Dev-only tenant slug override' })
  getSummary(@Query('tenant') tenant?: string): Promise<OverviewSummaryDto> {
    return this.overview.getSummary(tenant);
  }
}
