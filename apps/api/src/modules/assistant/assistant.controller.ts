import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { resolveAccessTier } from '../auth/scope-filter';
import { TenantService } from '../tenancy/tenant.service';
import {
  chunkDocumentText,
  embedText64,
  isSourceAllowedForRoles,
  toPgVectorLiteral,
} from './knowledge-rag.util';

export class AssistantQueryDto {
  @ApiProperty({ example: 'What is the minimum attendance requirement for exams?' })
  @IsString()
  @MinLength(2)
  @MaxLength(1000)
  question!: string;
}

export class CreateKnowledgeSourceDto {
  @ApiProperty({ example: 'Academic Attendance Policy 2026-27' })
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  title!: string;

  @ApiProperty({ example: 'POLICY', required: false })
  @IsOptional()
  @IsString()
  @IsIn(['POLICY', 'HANDBOOK', 'CALENDAR', 'FAQ', 'CIRCULAR'])
  category?: string;

  @ApiProperty({ example: 'internal', required: false })
  @IsOptional()
  @IsString()
  @IsIn(['public', 'internal', 'confidential'])
  confidentiality?: string;

  @ApiProperty({ example: [], required: false, description: 'Empty array = all roles inside tenant' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  allowedRoles?: string[];

  @ApiProperty({ example: 'Students must maintain at least 75% attendance in each course offering.' })
  @IsString()
  @MinLength(10)
  @MaxLength(50000)
  content!: string;
}

interface KnowledgeSourceRow {
  id: string;
  title: string;
  category: string;
  confidentiality: string;
  allowedRoles: string[];
  chunkCount: bigint | number;
  createdAt: Date;
}

interface MatchedChunkRow {
  chunkId: string;
  sourceId: string;
  title: string;
  category: string;
  confidentiality: string;
  allowedRoles: string[];
  content: string;
  similarity: number;
}

@ApiTags('assistant')
@ApiBearerAuth()
@Controller('assistant')
export class AssistantController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  private assertKbAdmin(actor: AuthActor | undefined) {
    if (actor && resolveAccessTier(actor) !== 'admin') {
      throw new ForbiddenException({
        code: 'KB_ADMIN_REQUIRED',
        message: 'Knowledge base management is restricted to administrators.',
      });
    }
  }

  @Get('sources')
  @RequirePermissions('workflow:manage')
  async listSources(@CurrentActor() actor: AuthActor | undefined) {
    this.assertKbAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant();
    const rows = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.$queryRaw<KnowledgeSourceRow[]>`
        SELECT
          s."id",
          s."title",
          s."category",
          s."confidentiality",
          s."allowedRoles",
          s."createdAt",
          COUNT(c."id") AS "chunkCount"
        FROM "KnowledgeSource" s
        LEFT JOIN "KnowledgeChunk" c ON c."sourceId" = s."id"
        WHERE s."tenantId" = ${tenant.id}
        GROUP BY s."id"
        ORDER BY s."createdAt" DESC
      `,
    );

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      category: r.category,
      confidentiality: r.confidentiality,
      allowedRoles: r.allowedRoles ?? [],
      chunkCount: Number(r.chunkCount),
      createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
    }));
  }

  @Post('sources')
  @RequirePermissions('workflow:manage')
  async ingestSource(
    @Body() dto: CreateKnowledgeSourceDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    this.assertKbAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant();
    const chunks = chunkDocumentText(dto.content);
    if (chunks.length === 0) {
      throw new BadRequestException({
        code: 'EMPTY_KNOWLEDGE_CONTENT',
        message: 'Document content produced zero indexable chunks.',
      });
    }

    const category = dto.category ?? 'POLICY';
    const confidentiality = dto.confidentiality ?? 'internal';
    const allowedRoles = (dto.allowedRoles ?? []).map((r) => r.trim().toUpperCase()).filter(Boolean);

    const created = await this.prisma.withTenant(tenant.id, async (tx) => {
      const inserted = await tx.$queryRaw<Array<{ id: string; createdAt: Date }>>`
        INSERT INTO "KnowledgeSource"
          ("tenantId", "title", "category", "confidentiality", "allowedRoles", "content", "createdById")
        VALUES
          (${tenant.id}, ${dto.title.trim()}, ${category}, ${confidentiality}, ${allowedRoles}::text[], ${dto.content.trim()}, ${actor?.userId ?? null})
        RETURNING "id", "createdAt"
      `;
      const source = inserted[0];

      for (let i = 0; i < chunks.length; i += 1) {
        const vectorLiteral = toPgVectorLiteral(embedText64(chunks[i]));
        await tx.$executeRaw`
          INSERT INTO "KnowledgeChunk"
            ("tenantId", "sourceId", "chunkIndex", "content", "embedding")
          VALUES
            (${tenant.id}, ${source.id}, ${i}, ${chunks[i]}, ${vectorLiteral}::vector)
        `;
      }

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'KNOWLEDGE_SOURCE_INGESTED',
        entityType: 'KnowledgeSource',
        entityId: source.id,
        metadata: {
          title: dto.title.trim(),
          category,
          confidentiality,
          chunkCount: chunks.length,
          allowedRoles,
        },
        requestId: req.requestId,
      });

      return source;
    });

    return {
      id: created.id,
      title: dto.title.trim(),
      category,
      confidentiality,
      allowedRoles,
      chunkCount: chunks.length,
      createdAt: created.createdAt instanceof Date ? created.createdAt.toISOString() : String(created.createdAt),
    };
  }

  @Delete('sources/:id')
  @RequirePermissions('workflow:manage')
  async deleteSource(
    @Param('id') id: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    this.assertKbAdmin(actor);
    const tenant = await this.tenants.resolveActiveTenant();
    const deleted = await this.prisma.withTenant(tenant.id, async (tx) => {
      const count = await tx.$executeRaw`
        DELETE FROM "KnowledgeSource"
        WHERE "id" = ${id} AND "tenantId" = ${tenant.id}
      `;
      if (count > 0) {
        await this.audit.record(tx, {
          tenantId: tenant.id,
          actorId: actor?.userId,
          action: 'KNOWLEDGE_SOURCE_DELETED',
          entityType: 'KnowledgeSource',
          entityId: id,
          requestId: req.requestId,
        });
      }
      return count;
    });

    if (!deleted) {
      throw new NotFoundException({
        code: 'KNOWLEDGE_SOURCE_NOT_FOUND',
        message: 'Knowledge source not found.',
      });
    }
    return { ok: true, id };
  }

  /**
   * Server-side RAG gateway to the private FastAPI AI service.
   * Performs tenant-scoped pgvector cosine similarity search + role filtering BEFORE any LLM call.
   */
  @Post('query')
  @RequirePermissions('overview:read')
  async query(
    @Body() dto: AssistantQueryDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    const tenant = await this.tenants.resolveActiveTenant();
    const actorRoles = actor?.roles ?? ['STUDENT'];
    const queryVector = toPgVectorLiteral(embedText64(dto.question));

    const [vectorChunks, notices] = await this.prisma.withTenant(tenant.id, async (tx) => {
      const ragRows = await tx
        .$queryRaw<MatchedChunkRow[]>`
          SELECT
            c."id" AS "chunkId",
            s."id" AS "sourceId",
            s."title",
            s."category",
            s."confidentiality",
            s."allowedRoles",
            c."content",
            (1 - (c."embedding" <=> ${queryVector}::vector))::float8 AS "similarity"
          FROM "KnowledgeChunk" c
          JOIN "KnowledgeSource" s ON s."id" = c."sourceId"
          WHERE c."tenantId" = ${tenant.id}
            AND s."tenantId" = ${tenant.id}
          ORDER BY c."embedding" <=> ${queryVector}::vector ASC
          LIMIT 12
        `
        .catch(() => [] as MatchedChunkRow[]);

      const recentNotices = await tx.notification.findMany({
        where: { tenantId: tenant.id },
        orderBy: { createdAt: 'desc' },
        take: 15,
      });

      return [ragRows, recentNotices] as const;
    });

    // Enforce pre-LLM RBAC filter on pgvector matches
    const permittedRag = vectorChunks
      .filter((row) => isSourceAllowedForRoles(row.allowedRoles ?? [], actorRoles))
      .filter((row) => row.similarity >= 0.12)
      .slice(0, 6)
      .map((row) => ({
        chunk_id: `rag-${row.chunkId}`,
        source_id: row.sourceId,
        source_title: `[${row.category}] ${row.title} (${Math.round(row.similarity * 100)}% match)`,
        tenant_id: tenant.id,
        allowed_roles: row.allowedRoles ?? [],
        confidentiality: row.confidentiality,
        text: row.content,
      }));

    const keywords = dto.question
      .toLowerCase()
      .split(/\W+/)
      .filter((w) => w.length >= 3);

    const matchedNotices = notices
      .filter((n) => isSourceAllowedForRoles(n.recipientRole === 'ALL' ? [] : [n.recipientRole], actorRoles))
      .filter((n) => {
        if (keywords.length === 0) return false;
        const haystack = `${n.title} ${n.body} ${n.category}`.toLowerCase();
        return keywords.some((kw) => haystack.includes(kw));
      })
      .slice(0, 4)
      .map((n) => ({
        chunk_id: `notice-${n.id}`,
        source_id: n.id,
        source_title: `[${n.category}] ${n.title}`,
        tenant_id: tenant.id,
        allowed_roles: n.recipientRole === 'ALL' ? [] : [n.recipientRole],
        confidentiality: 'internal',
        text: n.body,
      }));

    const candidateChunks = [...permittedRag, ...matchedNotices];

    const aiUrl = this.config.get<string>('AI_SERVICE_URL', 'http://localhost:8000');
    const internalKey = this.config.get<string>('AI_INTERNAL_API_KEY', '');

    const res = await fetch(`${aiUrl.replace(/\/$/, '')}/internal/v1/assistant/query`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(internalKey ? { 'X-CKMOS-Internal-Key': internalKey } : {}),
        ...(req.requestId ? { 'X-Request-Id': req.requestId } : {}),
      },
      body: JSON.stringify({
        tenant_id: tenant.id,
        roles: actorRoles,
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
