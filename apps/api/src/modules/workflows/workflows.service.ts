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

  async listExecutions(cursorRaw?: string, limitRaw?: string, tenantSlug?: string) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const { limit, cursor } = parseCursorPagination(limitRaw, cursorRaw);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.workflowExecution.findMany({
        where: { tenantId: tenant.id },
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
        })),
        pagination: page.pagination,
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
