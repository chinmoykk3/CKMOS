import { Controller, ForbiddenException, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { OverviewSummaryDto } from '@ckmos/shared-types';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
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
  getSummary(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenant?: string,
  ): Promise<OverviewSummaryDto> {
    if (
      actor &&
      !actor.roles.some((r) =>
        ['SUPER_ADMIN', 'REGISTRAR', 'AUDITOR', 'FINANCE_OFFICER', 'EXAM_CONTROLLER', 'HOD'].includes(r),
      )
    ) {
      throw new ForbiddenException({
        code: 'ADMIN_OVERVIEW_RESTRICTED',
        message: 'Institution-wide overview metrics are restricted to administrators.',
      });
    }
    return this.overview.getSummary(tenant);
  }
}
