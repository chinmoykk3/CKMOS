import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  STARTER_WORKFLOW_TEMPLATES,
  validateWorkflowGraph,
  type WorkflowGraph,
  type WorkflowTemplate,
  type WorkflowValidationResult,
} from '@ckmos/workflow-schema';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TenantService } from '../tenancy/tenant.service';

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
}
