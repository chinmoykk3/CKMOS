import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  STARTER_WORKFLOW_TEMPLATES,
  validateWorkflowGraph,
  type WorkflowGraph,
  type WorkflowTemplate,
  type WorkflowValidationResult,
} from '@ckmos/workflow-schema';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { AuthActor } from '../auth/rbac.policy';
import { getActorDepartmentIds, resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import { planWorkflowRun } from './workflow-runner';
import {
  buildReplayCorrelationId,
  canCancelExecution,
  canReplayExecution,
} from './execution-state';

@Injectable()
export class WorkflowsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  listTemplates(): WorkflowTemplate[] {
    return STARTER_WORKFLOW_TEMPLATES;
  }

  validateGraph(graph: WorkflowGraph): WorkflowValidationResult {
    return validateWorkflowGraph(graph);
  }

  async listDefinitions(tenantSlug?: string) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.workflowDefinition.findMany({
        where: { tenantId: tenant.id },
        include: {
          versions: { orderBy: { version: 'desc' }, take: 1, select: { id: true, version: true, createdAt: true } },
        },
        orderBy: { updatedAt: 'desc' },
      });

      return rows.map((w) => ({
        id: w.id,
        slug: w.slug,
        name: w.name,
        description: w.description,
        status: w.status,
        latestVersion: w.versions[0]?.version ?? 0,
        updatedAt: w.updatedAt.toISOString(),
      }));
    });
  }

  async activateTemplate(
    slug: string,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ) {
    const template = STARTER_WORKFLOW_TEMPLATES.find((t) => t.slug === slug);
    if (!template) {
      throw new NotFoundException({
        code: 'WORKFLOW_TEMPLATE_NOT_FOUND',
        message: `Starter workflow template "${slug}" was not found.`,
      });
    }

    const validation = validateWorkflowGraph(template.graph);
    if (!validation.valid) {
      throw new BadRequestException({
        code: 'INVALID_WORKFLOW_GRAPH',
        message: 'Workflow template failed DAG validation.',
        fieldErrors: { issues: validation.issues.map((i) => `${i.code}: ${i.message}`) },
      });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const def = await tx.workflowDefinition.upsert({
        where: { tenantId_slug: { tenantId: tenant.id, slug: template.slug } },
        update: { status: 'ACTIVE', name: template.title, description: template.description },
        create: {
          tenantId: tenant.id,
          slug: template.slug,
          name: template.title,
          description: template.description,
          status: 'ACTIVE',
        },
      });

      const lastVer = await tx.workflowVersion.findFirst({
        where: { workflowId: def.id },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const nextVersion = (lastVer?.version ?? 0) + 1;

      const version = await tx.workflowVersion.create({
        data: {
          tenantId: tenant.id,
          workflowId: def.id,
          version: nextVersion,
          graphJson: template.graph as unknown as Prisma.InputJsonValue,
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'WORKFLOW_ACTIVATED',
        entityType: 'WorkflowDefinition',
        entityId: def.id,
        metadata: { slug: def.slug, version: nextVersion },
        requestId,
      });

      return {
        id: def.id,
        slug: def.slug,
        name: def.name,
        status: def.status,
        version: version.version,
        validation,
      };
    });
  }

  async saveCustomDefinition(
    input: { slug: string; name: string; description?: string; graph: WorkflowGraph },
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ) {
    const cleanSlug = input.slug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (cleanSlug.length < 2) {
      throw new BadRequestException({
        code: 'INVALID_WORKFLOW_SLUG',
        message: 'Workflow slug must contain at least 2 letters or numbers.',
      });
    }

    const validation = validateWorkflowGraph(input.graph);
    if (!validation.valid) {
      throw new BadRequestException({
        code: 'INVALID_WORKFLOW_GRAPH',
        message: 'Workflow graph failed strict DAG validation.',
        fieldErrors: { issues: validation.issues.map((i) => `${i.code}: ${i.message}`) },
      });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const def = await tx.workflowDefinition.upsert({
        where: { tenantId_slug: { tenantId: tenant.id, slug: cleanSlug } },
        update: {
          status: 'ACTIVE',
          name: input.name.trim(),
          description: input.description?.trim() || null,
        },
        create: {
          tenantId: tenant.id,
          slug: cleanSlug,
          name: input.name.trim(),
          description: input.description?.trim() || null,
          status: 'ACTIVE',
        },
      });

      const lastVer = await tx.workflowVersion.findFirst({
        where: { workflowId: def.id },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const nextVersion = (lastVer?.version ?? 0) + 1;

      const version = await tx.workflowVersion.create({
        data: {
          tenantId: tenant.id,
          workflowId: def.id,
          version: nextVersion,
          graphJson: input.graph as unknown as Prisma.InputJsonValue,
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'WORKFLOW_VERSION_SAVED',
        entityType: 'WorkflowDefinition',
        entityId: def.id,
        metadata: {
          slug: def.slug,
          version: nextVersion,
          nodeCount: input.graph.nodes.length,
          edgeCount: input.graph.edges.length,
        },
        requestId,
      });

      return {
        id: def.id,
        slug: def.slug,
        name: def.name,
        status: def.status,
        version: version.version,
        validation,
      };
    });
  }

  simulateTemplate(slug: string, payload: Record<string, unknown>) {
    const template = STARTER_WORKFLOW_TEMPLATES.find((t) => t.slug === slug);
    if (!template) {
      throw new NotFoundException({
        code: 'WORKFLOW_TEMPLATE_NOT_FOUND',
        message: `Starter workflow template "${slug}" was not found.`,
      });
    }
    return planWorkflowRun(template.graph, payload, { attendanceThresholdPct: 75 });
  }

  async listExecutions(
    cursorRaw?: string,
    limitRaw?: string,
    tenantSlug?: string,
    statusRaw?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const { limit, cursor } = parseCursorPagination(limitRaw, cursorRaw);
    const statusFilter = statusRaw?.trim().toUpperCase();
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.workflowExecution.findMany({
        where: {
          tenantId: tenant.id,
          ...(statusFilter && statusFilter !== 'ALL' ? { status: statusFilter } : {}),
        },
        include: {
          version: { include: { workflow: { select: { slug: true, name: true } } } },
          _count: { select: { steps: true } },
        },
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      const page = buildCursorPage(rows, limit);
      return {
        data: page.data.map((ex) => ({
          id: ex.id,
          workflowSlug: ex.version.workflow.slug,
          workflowName: ex.version.workflow.name,
          version: ex.version.version,
          status: ex.status,
          triggerType: ex.triggerType,
          stepCount: ex._count.steps,
          correlationId: ex.correlationId,
          startedAt: ex.startedAt.toISOString(),
          updatedAt: ex.updatedAt.toISOString(),
        })),
        pagination: page.pagination,
      };
    });
  }

  async getExecutionDetail(id: string, tenantSlug?: string) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const ex = await tx.workflowExecution.findFirst({
        where: { id, tenantId: tenant.id },
        include: {
          version: {
            include: { workflow: { select: { slug: true, name: true } } },
          },
          steps: { orderBy: [{ executedAt: 'asc' }, { id: 'asc' }] },
          approvals: { orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
        },
      });
      if (!ex) {
        throw new NotFoundException({
          code: 'WORKFLOW_EXECUTION_NOT_FOUND',
          message: 'Workflow execution was not found in this institution.',
        });
      }

      const graph = ex.version.graphJson as unknown as Partial<WorkflowGraph> | null;
      const nodeLabelMap = new Map<string, string>(
        Array.isArray(graph?.nodes)
          ? graph.nodes.map((n) => [n.id, n.label])
          : [],
      );

      return {
        id: ex.id,
        workflowSlug: ex.version.workflow.slug,
        workflowName: ex.version.workflow.name,
        versionId: ex.versionId,
        version: ex.version.version,
        status: ex.status,
        triggerType: ex.triggerType,
        correlationId: ex.correlationId,
        startedAt: ex.startedAt.toISOString(),
        updatedAt: ex.updatedAt.toISOString(),
        canCancel: canCancelExecution(ex.status),
        canReplay: canReplayExecution(ex.status),
        steps: ex.steps.map((s) => ({
          id: s.id,
          nodeId: s.nodeId,
          nodeType: s.nodeType,
          nodeLabel: nodeLabelMap.get(s.nodeId) ?? s.nodeId,
          status: s.status,
          summary: s.summary,
          executedAt: s.executedAt.toISOString(),
        })),
        approvals: ex.approvals.map((a) => ({
          id: a.id,
          subject: a.subject,
          approverRole: a.approverRole,
          status: a.status,
          decisionComment: a.decisionComment,
          decidedAt: a.decidedAt ? a.decidedAt.toISOString() : null,
          createdAt: a.createdAt.toISOString(),
        })),
      };
    });
  }

  async cancelExecution(
    id: string,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const ex = await tx.workflowExecution.findFirst({
        where: { id, tenantId: tenant.id },
      });
      if (!ex) {
        throw new NotFoundException({
          code: 'WORKFLOW_EXECUTION_NOT_FOUND',
          message: 'Workflow execution was not found in this institution.',
        });
      }
      if (!canCancelExecution(ex.status)) {
        throw new BadRequestException({
          code: 'EXECUTION_NOT_CANCELLABLE',
          message: `Execution in status ${ex.status} cannot be cancelled.`,
        });
      }

      const updated = await tx.workflowExecution.update({
        where: { id: ex.id },
        data: { status: 'CANCELLED' },
      });

      const cancelledApprovals = await tx.approvalRequest.updateMany({
        where: { tenantId: tenant.id, executionId: ex.id, status: 'PENDING' },
        data: {
          status: 'CANCELLED',
          decidedById: actorId,
          decisionComment: 'Cancelled with parent workflow execution.',
          decidedAt: new Date(),
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'WORKFLOW_EXECUTION_CANCELLED',
        entityType: 'WorkflowExecution',
        entityId: updated.id,
        metadata: { previousStatus: ex.status, cancelledApprovals: cancelledApprovals.count },
        requestId,
      });

      return {
        id: updated.id,
        status: updated.status,
        cancelledApprovals: cancelledApprovals.count,
      };
    });
  }

  async replayExecution(
    id: string,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [original, settings] = await Promise.all([
        tx.workflowExecution.findFirst({
          where: { id, tenantId: tenant.id },
          include: {
            version: { include: { workflow: { select: { slug: true, name: true } } } },
          },
        }),
        tx.institutionSettings.findUnique({ where: { tenantId: tenant.id } }),
      ]);
      if (!original) {
        throw new NotFoundException({
          code: 'WORKFLOW_EXECUTION_NOT_FOUND',
          message: 'Workflow execution was not found in this institution.',
        });
      }
      if (!canReplayExecution(original.status)) {
        throw new BadRequestException({
          code: 'EXECUTION_NOT_REPLAYABLE',
          message: `Execution in status ${original.status} cannot be replayed. Only FAILED, CANCELLED, or NEEDS_ATTENTION runs are replayable.`,
        });
      }

      const baseCorrelationId = original.correlationId.split(':replay:')[0];
      const outboxEvent = await tx.outboxEvent.findFirst({
        where: { tenantId: tenant.id, id: baseCorrelationId },
        select: { payload: true },
      });
      const payload =
        outboxEvent?.payload &&
        typeof outboxEvent.payload === 'object' &&
        !Array.isArray(outboxEvent.payload)
          ? (outboxEvent.payload as Record<string, unknown>)
          : {};

      const graph = original.version.graphJson as unknown as WorkflowGraph;
      const plan = planWorkflowRun(graph, payload, {
        attendanceThresholdPct: settings?.attendanceThresholdPct ?? 75,
      });

      const replayCorrelationId = buildReplayCorrelationId(original.correlationId);
      const replayed = await tx.workflowExecution.create({
        data: {
          tenantId: tenant.id,
          versionId: original.versionId,
          status: plan.finalStatus,
          correlationId: replayCorrelationId,
          triggerType: `${original.triggerType}:replay`,
        },
      });

      await tx.workflowStepExecution.createMany({
        data: plan.steps.map((s) => ({
          tenantId: tenant.id,
          executionId: replayed.id,
          nodeId: s.nodeId,
          nodeType: s.nodeType,
          status: s.status,
          summary: s.summary,
        })),
      });

      if (plan.pendingApproval) {
        await tx.approvalRequest.create({
          data: {
            tenantId: tenant.id,
            executionId: replayed.id,
            subject: plan.pendingApproval.subject,
            approverRole: plan.pendingApproval.approverRole,
            requestedById: actorId,
            status: 'PENDING',
          },
        });
      }

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'WORKFLOW_EXECUTION_REPLAYED',
        entityType: 'WorkflowExecution',
        entityId: replayed.id,
        metadata: {
          replayedFromId: original.id,
          version: original.version.version,
          finalStatus: plan.finalStatus,
        },
        requestId,
      });

      return {
        id: replayed.id,
        replayedFromId: original.id,
        version: original.version.version,
        status: replayed.status,
        stepCount: plan.steps.length,
        correlationId: replayCorrelationId,
      };
    });
  }

  async listApprovals(status?: string, tenantSlug?: string, actor?: AuthActor) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const tier = resolveAccessTier(actor);
    const deptIds = getActorDepartmentIds(actor);

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.approvalRequest.findMany({
        where: {
          tenantId: tenant.id,
          ...(status?.trim() ? { status: status.trim().toUpperCase() } : {}),
          ...(tier === 'hod'
            ? {
                approverRole: 'HOD',
                scopeType: 'DEPARTMENT',
                scopeId: { in: deptIds },
              }
            : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
      return rows.map((r) => ({
        id: r.id,
        executionId: r.executionId,
        subject: r.subject,
        approverRole: r.approverRole,
        status: r.status,
        decisionComment: r.decisionComment,
        decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      }));
    });
  }

  async decideApproval(
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    comment: string | undefined,
    actor: AuthActor | undefined,
    requestId?: string,
    tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const reqRow = await tx.approvalRequest.findFirst({
        where: { id, tenantId: tenant.id },
      });
      if (!reqRow) {
        throw new NotFoundException({
          code: 'APPROVAL_REQUEST_NOT_FOUND',
          message: 'Approval request was not found in this institution.',
        });
      }
      if (reqRow.status !== 'PENDING') {
        throw new BadRequestException({
          code: 'APPROVAL_ALREADY_DECIDED',
          message: `This request has already been decided (${reqRow.status}).`,
        });
      }

      // Re-check authority and department scope at decision time
      const tier = resolveAccessTier(actor);
      const deptIds = getActorDepartmentIds(actor);
      const canDecide =
        !actor ||
        actor.roles.includes('SUPER_ADMIN') ||
        actor.roles.includes(reqRow.approverRole as never);
      if (!canDecide) {
        throw new ForbiddenException({
          code: 'APPROVER_ROLE_REQUIRED',
          message: `Role ${reqRow.approverRole} (or SUPER_ADMIN) is required to decide this approval.`,
        });
      }
      if (
        tier === 'hod' &&
        reqRow.scopeType === 'DEPARTMENT' &&
        (!reqRow.scopeId || !deptIds.includes(reqRow.scopeId))
      ) {
        throw new ForbiddenException({
          code: 'DEPARTMENT_SCOPE_MISMATCH',
          message: 'HODs can only decide approval requests for their own department.',
        });
      }

      const updated = await tx.approvalRequest.update({
        where: { id: reqRow.id },
        data: {
          status: decision,
          decidedById: actor?.userId,
          decisionComment: comment?.trim() || null,
          decidedAt: new Date(),
        },
      });

      if (reqRow.executionId) {
        await tx.workflowExecution.update({
          where: { id: reqRow.executionId },
          data: { status: decision === 'APPROVED' ? 'SUCCEEDED' : 'CANCELLED' },
        });
      }

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: `APPROVAL_${decision}`,
        entityType: 'ApprovalRequest',
        entityId: updated.id,
        metadata: { approverRole: reqRow.approverRole, comment: comment ?? null },
        requestId,
      });

      return {
        id: updated.id,
        status: updated.status,
        decidedAt: updated.decidedAt?.toISOString() ?? null,
      };
    });
  }
}
