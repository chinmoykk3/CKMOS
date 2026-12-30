import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { ValidateWorkflowGraphDto, SimulateWorkflowDto, DecideApprovalDto } from './dto/workflow.dto';
import { OutboxRouterService } from './outbox-router.service';
import { WorkflowSchedulerService } from './workflow-scheduler.service';
import { WorkflowsService } from './workflows.service';

@ApiTags('workflows')
@ApiBearerAuth()
@RequirePermissions('workflow:manage')
@Controller('workflows')
export class WorkflowsController {
  constructor(
    private readonly workflows: WorkflowsService,
    private readonly outboxRouter: OutboxRouterService,
    private readonly scheduler: WorkflowSchedulerService,
  ) {}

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

  @Post('templates/:slug/simulate')
  simulateTemplate(
    @Param('slug') slug: string,
    @Body() dto: SimulateWorkflowDto,
  ) {
    return this.workflows.simulateTemplate(slug, dto.payload);
  }

  @Get('executions')
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  listExecutions(
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('tenant') tenant?: string,
  ) {
    return this.workflows.listExecutions(cursor, limit, tenant);
  }

  @Get('approvals')
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  listApprovals(
    @Query('status') status?: string,
    @Query('tenant') tenant?: string,
  ) {
    return this.workflows.listApprovals(status, tenant);
  }

  @Post('approvals/:id/decide')
  @ApiQuery({ name: 'tenant', required: false })
  decideApproval(
    @Param('id') id: string,
    @Body() dto: DecideApprovalDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    return this.workflows.decideApproval(
      id,
      dto.decision,
      dto.comment,
      actor,
      req.requestId,
      tenant,
    );
  }

  @Post('process-outbox')
  @ApiQuery({ name: 'tenant', required: false })
  processOutbox(@Query('tenant') tenant?: string) {
    return this.outboxRouter.processOutbox(tenant);
  }

  @Get('schedules')
  @ApiQuery({ name: 'tenant', required: false })
  listSchedules(@Query('tenant') tenant?: string) {
    return this.scheduler.listSchedules(tenant);
  }

  @Post('schedules/tick')
  tickSchedules() {
    return this.scheduler.tickAllTenants();
  }
}
