import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { WorkflowGraph } from '@ckmos/workflow-schema';
import { PrismaService } from '../../prisma/prisma.service';
import { TenantService } from '../tenancy/tenant.service';
import {
  buildCronCorrelationId,
  getLocalCronParts,
  matchesCronExpression,
} from './cron-match';

const SCHEDULER_INTERVAL_MS = 60_000;

export interface WorkflowScheduleView {
  definitionId: string;
  versionId: string;
  name: string;
  cron: string;
  timezone: string;
  matchesNow: boolean;
}

@Injectable()
export class WorkflowSchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(WorkflowSchedulerService.name);
  private timer: NodeJS.Timeout | null = null;
  private ticking = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
  ) {}

  onModuleInit() {
    if (this.config.get<string>('SCHEDULER_ENABLED', 'true') === 'false') {
      return;
    }
    this.timer = setInterval(() => {
      void this.tickAllTenants();
    }, SCHEDULER_INTERVAL_MS);
    this.logger.log('Workflow cron scheduler enabled (60s interval, tenant-timezone aware).');
  }

  onModuleDestroy() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async listSchedules(tenantSlug?: string): Promise<WorkflowScheduleView[]> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const timezone = tenant.settings?.timezone || 'UTC';
    const now = new Date();

    const defs = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.workflowDefinition.findMany({
        where: { tenantId: tenant.id, status: 'ACTIVE' },
        include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
      }),
    );

    const schedules: WorkflowScheduleView[] = [];
    for (const def of defs) {
      const latest = def.versions[0];
      if (!latest) continue;
      const graph = latest.graphJson as unknown as WorkflowGraph;
      const trigger = graph?.nodes?.find((n) => n.type === 'trigger');
      if (trigger?.config?.eventType !== 'schedule.cron') continue;
      const cron = typeof trigger.config.cron === 'string' ? trigger.config.cron : '';
      if (!cron) continue;

      schedules.push({
        definitionId: def.id,
        versionId: latest.id,
        name: def.name,
        cron,
        timezone,
        matchesNow: matchesCronExpression(cron, now, timezone),
      });
    }
    return schedules;
  }

  async tickAllTenants(now = new Date()): Promise<{ scanned: number; enqueued: number }> {
    if (!this.prisma.isConnected || this.ticking) {
      return { scanned: 0, enqueued: 0 };
    }
    this.ticking = true;
    let scanned = 0;
    let enqueued = 0;

    try {
      const tenants = await this.prisma.tenant.findMany({
        where: { isActive: true },
        include: { settings: true },
      });

      for (const tenant of tenants) {
        const timezone = tenant.settings?.timezone || 'UTC';
        const bucketKey = getLocalCronParts(now, timezone).bucketKey;

        await this.prisma.withTenant(tenant.id, async (tx) => {
          const defs = await tx.workflowDefinition.findMany({
            where: { tenantId: tenant.id, status: 'ACTIVE' },
            include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
          });

          for (const def of defs) {
            const latest = def.versions[0];
            if (!latest) continue;
            const graph = latest.graphJson as unknown as WorkflowGraph;
            const trigger = graph?.nodes?.find((n) => n.type === 'trigger');
            if (trigger?.config?.eventType !== 'schedule.cron') continue;
            const cron = typeof trigger.config.cron === 'string' ? trigger.config.cron : '';
            if (!cron) continue;
            scanned += 1;

            if (!matchesCronExpression(cron, now, timezone)) continue;

            const correlationId = buildCronCorrelationId(latest.id, bucketKey);
            const dup = await tx.outboxEvent.findFirst({
              where: { tenantId: tenant.id, correlationId },
              select: { id: true },
            });
            if (dup) continue;

            await tx.outboxEvent.create({
              data: {
                tenantId: tenant.id,
                eventType: 'schedule.cron',
                correlationId,
                payload: {
                  definitionId: def.id,
                  versionId: latest.id,
                  cron,
                  timezone,
                  scheduledAtBucket: bucketKey,
                },
              },
            });
            enqueued += 1;
          }
        });
      }
    } catch (err) {
      this.logger.warn(
        `Cron scheduler tick failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.ticking = false;
    }

    return { scanned, enqueued };
  }
}
