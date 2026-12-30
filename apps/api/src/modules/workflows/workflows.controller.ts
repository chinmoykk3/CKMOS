import { Body, Controller, ForbiddenException, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import {
  DecideApprovalDto,
  SaveWorkflowDefinitionDto,
  SimulateWorkflowDto,
  ValidateWorkflowGraphDto,
} from './dto/workflow.dto';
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

  private assertWorkflowAdmin(actor: AuthActor | undefined) {
    if (actor && resolveAccessTier(actor) !== 'admin') {
      throw new ForbiddenException({
        code: 'WORKFLOW_ADMIN_REQUIRED',
        message: 'Workflow automation management is restricted to administrators.',
      });
    }
  }

  @Get('templates')
  listTemplates(@CurrentActor() actor: AuthActor | undefined) {
    this.assertWorkflowAdmin(actor);
    return this.workflows.listTemplates();
  }

  @Post('validate')
  validateGraph(
    @Body() graph: ValidateWorkflowGraphDto,
    @CurrentActor() actor: AuthActor | undefined,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.workflows.validateGraph(graph);
  }

  @Get('definitions')
  @ApiQuery({ name: 'tenant', required: false })
  listDefinitions(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenant?: string,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.workflows.listDefinitions(tenant);
  }

  @Post('definitions')
  @ApiQuery({ name: 'tenant', required: false })
  saveDefinition(
    @Body() dto: SaveWorkflowDefinitionDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.workflows.saveCustomDefinition(dto, actor?.userId, req.requestId, tenant);
  }

  @Post('templates/:slug/activate')
  @ApiQuery({ name: 'tenant', required: false })
  activateTemplate(
    @Param('slug') slug: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.workflows.activateTemplate(slug, actor?.userId, req.requestId, tenant);
  }

  @Post('templates/:slug/simulate')
  simulateTemplate(
    @Param('slug') slug: string,
    @Body() dto: SimulateWorkflowDto,
    @CurrentActor() actor: AuthActor | undefined,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.workflows.simulateTemplate(slug, dto.payload);
  }

  @Get('executions')
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  listExecutions(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('status') status?: string,
    @Query('tenant') tenant?: string,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.workflows.listExecutions(cursor, limit, tenant, status);
  }

  @Get('executions/:id')
  @ApiQuery({ name: 'tenant', required: false })
  getExecutionDetail(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenant?: string,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.workflows.getExecutionDetail(id, tenant);
  }

  @Post('executions/:id/cancel')
  @ApiQuery({ name: 'tenant', required: false })
  cancelExecution(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.workflows.cancelExecution(id, actor?.userId, req.requestId, tenant);
  }

  @Post('executions/:id/replay')
  @ApiQuery({ name: 'tenant', required: false })
  replayExecution(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.workflows.replayExecution(id, actor?.userId, req.requestId, tenant);
  }

  @Get('approvals')
  @ApiQuery({ name: 'status', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  listApprovals(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('status') status?: string,
    @Query('tenant') tenant?: string,
  ) {
    return this.workflows.listApprovals(status, tenant, actor);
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
  processOutbox(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenant?: string,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.outboxRouter.processOutbox(tenant);
  }

  @Get('schedules')
  @ApiQuery({ name: 'tenant', required: false })
  listSchedules(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenant?: string,
  ) {
    this.assertWorkflowAdmin(actor);
    return this.scheduler.listSchedules(tenant);
  }

  @Post('schedules/tick')
  tickSchedules(@CurrentActor() actor: AuthActor | undefined) {
    this.assertWorkflowAdmin(actor);
    return this.scheduler.tickAllTenants();
  }
}
