import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { ValidateWorkflowGraphDto } from './dto/workflow.dto';
import { WorkflowsService } from './workflows.service';

@ApiTags('workflows')
@ApiBearerAuth()
@RequirePermissions('workflow:manage')
@Controller('workflows')
export class WorkflowsController {
  constructor(private readonly workflows: WorkflowsService) {}

  @Get('templates')
  listTemplates() {
    return this.workflows.listTemplates();
  }

  @Post('validate')
  validateGraph(@Body() graph: ValidateWorkflowGraphDto) {
    return this.workflows.validateGraph(graph);
  }

  @Get('definitions')
  @ApiQuery({ name: 'tenant', required: false })
  listDefinitions(@Query('tenant') tenant?: string) {
    return this.workflows.listDefinitions(tenant);
  }

  @Post('templates/:slug/activate')
  @ApiQuery({ name: 'tenant', required: false })
  activateTemplate(
    @Param('slug') slug: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    return this.workflows.activateTemplate(slug, actor?.userId, req.requestId, tenant);
  }
}
