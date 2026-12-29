import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { TenantService } from '../tenancy/tenant.service';

export class AssistantQueryDto {
  @ApiProperty({ example: 'What are the latest university notices or exam updates?' })
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  question!: string;
}

@ApiTags('assistant')
@ApiBearerAuth()
@Controller('assistant')
export class AssistantController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Server-side gateway to the private FastAPI AI service.
   * Builds candidate chunks from tenant-scoped approved notices/policies using actor RBAC
   * BEFORE forwarding to FastAPI with X-CKMOS-Internal-Key.
   */
  @Post('query')
  @RequirePermissions('overview:read')
  async query(
    @Body() dto: AssistantQueryDto,
    @CurrentActor() actor: AuthActor | undefined,
  ) {
    const tenant = await this.tenants.resolveActiveTenant();
    const notices = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.notification.findMany({
        where: { tenantId: tenant.id },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    );

    const keywords = dto.question
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 3);

    const matchedNotices = notices.filter((n) => {
      if (keywords.length === 0) return true;
      const haystack = `${n.title} ${n.body} ${n.category}`.toLowerCase();
      return keywords.some((kw) => haystack.includes(kw));
    });

    const selected = matchedNotices.length > 0 ? matchedNotices : notices.slice(0, 5);
    const candidateChunks = selected.map((n) => ({
      chunk_id: `notice-${n.id}`,
      source_id: n.id,
      source_title: `[${n.category}] ${n.title}`,
      tenant_id: tenant.id,
      allowed_roles: n.recipientRole === 'ALL' ? [] : [n.recipientRole],
      confidentiality: 'internal',
      text: n.body,
    }));

    const aiUrl = this.config.get<string>('AI_SERVICE_URL', 'http://localhost:8000');
    const internalKey = this.config.get<string>('AI_INTERNAL_API_KEY', '');

    const res = await fetch(`${aiUrl.replace(/\/$/, '')}/internal/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(internalKey ? { 'X-CKMOS-Internal-Key': internalKey } : {}),
      },
      body: JSON.stringify({
        tenant_id: tenant.id,
        roles: actor?.roles ?? ['STUDENT'],
        scope_ids: actor?.scopes.map((s) => s.scopeId) ?? [],
        question: dto.question,
        candidate_chunks: candidateChunks,
      }),
    });

    if (!res.ok) {
      return {
        answer: `AI service returned HTTP ${res.status}. Verify apps/ai-service is running on ${aiUrl}.`,
        citations: [],
        grounded: false,
        mode: 'error',
      };
    }

    return res.json();
  }
}
