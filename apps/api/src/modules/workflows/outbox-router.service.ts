import { Injectable } from '@nestjs/common';
import type { WorkflowGraph } from '@ckmos/workflow-schema';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';
import { planWorkflowRun } from './workflow-runner';

export interface OutboxProcessSummary {
  eventsScanned: number;
  executionsCreated: number;
  approvalsCreated: number;
  notificationsCreated: number;
}

@Injectable()
export class OutboxRouterService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
  ) {}

  /**
   * Matches recent OutboxEvent rows against active WorkflowDefinitions for the tenant,
   * records WorkflowExecution + WorkflowStepExecution rows, creates real ApprovalRequests
   * when workflows pause at approval gates, and writes in-app Notifications for notification actions.
   */
  async processOutbox(tenantSlug?: string, limit = 25): Promise<OutboxProcessSummary> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const threshold = tenant.settings?.attendanceThresholdPct ?? 75;

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const [events, activeDefs] = await Promise.all([
        tx.outboxEvent.findMany({
          where: { tenantId: tenant.id, status: 'PENDING' },
          orderBy: { createdAt: 'asc' },
          take: Math.min(Math.max(1, limit), 100),
        }),
        tx.workflowDefinition.findMany({
          where: { tenantId: tenant.id, status: 'ACTIVE' },
          include: {
            versions: { orderBy: { version: 'desc' }, take: 1 },
          },
        }),
      ]);

      const summary: OutboxProcessSummary = {
        eventsScanned: events.length,
        executionsCreated: 0,
        approvalsCreated: 0,
        notificationsCreated: 0,
      };

      for (const event of events) {
        const payload =
          event.payload && typeof event.payload === 'object' && !Array.isArray(event.payload)
            ? (event.payload as Record<string, unknown>)
            : {};

        for (const def of activeDefs) {
          const latestVersion = def.versions[0];
          if (!latestVersion) continue;
          const graph = latestVersion.graphJson as unknown as WorkflowGraph;
          const trigger = graph?.nodes?.find((n) => n.type === 'trigger');
          if (!trigger || trigger.config?.eventType !== event.eventType) continue;

          // Avoid duplicate execution for the same correlation event + workflow version
          const dup = await tx.workflowExecution.findFirst({
            where: {
              tenantId: tenant.id,
              versionId: latestVersion.id,
              correlationId: event.id,
            },
            select: { id: true },
          });
          if (dup) continue;

          const plan = planWorkflowRun(graph, payload, { attendanceThresholdPct: threshold });

          const execution = await tx.workflowExecution.create({
            data: {
              tenantId: tenant.id,
              versionId: latestVersion.id,
              status: plan.finalStatus,
              correlationId: event.id,
              triggerType: event.eventType,
            },
          });
          summary.executionsCreated += 1;

          await tx.workflowStepExecution.createMany({
            data: plan.steps.map((s) => ({
              tenantId: tenant.id,
              executionId: execution.id,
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
                executionId: execution.id,
                subject: plan.pendingApproval.subject,
                approverRole: plan.pendingApproval.approverRole,
                status: 'PENDING',
              },
            });
            summary.approvalsCreated += 1;
          }

          const notified = plan.steps.some(
            (s) => s.nodeType === 'action' && s.summary.includes('notification.'),
          );
          if (notified) {
            await tx.notification.create({
              data: {
                tenantId: tenant.id,
                recipientRole: 'ALL',
                category: 'WORKFLOW',
                title: `${def.name} triggered`,
                body: `Automated workflow "${def.name}" ran for event ${event.eventType}.`,
                entityType: 'WorkflowExecution',
                entityId: execution.id,
              },
            });
            summary.notificationsCreated += 1;
          }
        }
      }

      return summary;
    });
  }
}
