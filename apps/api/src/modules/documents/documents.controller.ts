import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import {
  Allow,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';
import type { Request } from 'express';
import { buildCursorPage, parseCursorPagination } from '../../common/pagination';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { TenantService } from '../tenancy/tenant.service';
import {
  buildTenantStorageKey,
  createS3PresignedUrl,
  validateDocumentUploadMeta,
  verifyUploadedMagicBytes,
} from './s3-presign';

export class OcrReviewProxyDto {
  @ApiProperty({ example: 'doc-adm-1042' })
  @IsString()
  documentId!: string;

  @ApiProperty({
    example: {
      fullName: { value: 'Aarav Sharma', confidence: 0.98 },
      dob: { value: '2006-04-12', confidence: 0.72 },
      boardScore: { value: '92%', confidence: 0.95 },
    },
  })
  @IsObject()
  @Allow()
  extractedFields!: Record<string, { value: string; confidence: number }>;

  @ApiProperty({
    example: {
      fullName: 'Aarav Sharma',
      dob: '2006-04-12',
      boardScore: '95%',
    },
  })
  @IsObject()
  @Allow()
  submittedForm!: Record<string, string>;

  @ApiProperty({ default: 0.9, required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  confidenceThreshold?: number;
}

export class RequestUploadUrlDto {
  @ApiProperty({ example: 'admission-marksheet.pdf' })
  @IsString()
  @MinLength(1)
  fileName!: string;

  @ApiProperty({ example: 'application/pdf' })
  @IsString()
  mimeType!: string;

  @ApiProperty({ example: 245760 })
  @IsInt()
  @Min(1)
  sizeBytes!: number;

  @ApiPropertyOptional({ example: 'CONFIDENTIAL' })
  @IsOptional()
  @IsString()
  classification?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  checksumSha256?: string;
}

export class VerifySignatureDto {
  @ApiProperty({ description: 'Base64-encoded first 64-512 bytes of the uploaded file.' })
  @IsString()
  @MinLength(4)
  headerBase64!: string;
}

@ApiTags('documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  private s3Config() {
    return {
      endpoint: this.config.get<string>('S3_ENDPOINT', 'http://localhost:9000'),
      region: this.config.get<string>('S3_REGION', 'ap-south-1'),
      bucket: this.config.get<string>('S3_BUCKET', 'ckmos-local'),
      accessKeyId: this.config.get<string>('S3_ACCESS_KEY_ID', 'ckmos-local-key'),
      secretAccessKey: this.config.get<string>('S3_SECRET_ACCESS_KEY', 'ckmos-local-secret'),
    };
  }

  @Get()
  @RequirePermissions('student:read')
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'limit', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  async listDocuments(
    @Query('cursor') cursorRaw?: string,
    @Query('limit') limitRaw?: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const { limit, cursor } = parseCursorPagination(limitRaw, cursorRaw);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.document.findMany({
        where: { tenantId: tenant.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      const page = buildCursorPage(rows, limit);
      return {
        data: page.data.map((d) => ({
          id: d.id,
          fileName: d.fileName,
          mimeType: d.mimeType,
          sizeBytes: d.sizeBytes,
          classification: d.classification,
          scanStatus: d.scanStatus,
          createdAt: d.createdAt.toISOString(),
        })),
        pagination: page.pagination,
      };
    });
  }

  @Post('upload-url')
  @RequirePermissions('student:write')
  @ApiQuery({ name: 'tenant', required: false })
  async requestUploadUrl(
    @Body() dto: RequestUploadUrlDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const check = validateDocumentUploadMeta({
      fileName: dto.fileName,
      mimeType: dto.mimeType,
      sizeBytes: dto.sizeBytes,
    });
    if (!check.ok) {
      throw new BadRequestException({ code: check.code, message: check.message });
    }

    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const storageKey = buildTenantStorageKey(tenant.id, check.safeFileName);
    const s3 = this.s3Config();

    const doc = await this.prisma.withTenant(tenant.id, async (tx) => {
      const created = await tx.document.create({
        data: {
          tenantId: tenant.id,
          fileName: check.safeFileName,
          mimeType: dto.mimeType.toLowerCase(),
          sizeBytes: dto.sizeBytes,
          checksumSha256: dto.checksumSha256?.trim() || null,
          storageKey,
          classification: (dto.classification || 'CONFIDENTIAL').toUpperCase(),
          scanStatus: 'PENDING_SCAN',
          uploadedById: actor?.userId,
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'DOCUMENT_UPLOAD_URL_ISSUED',
        entityType: 'Document',
        entityId: created.id,
        metadata: { fileName: created.fileName, sizeBytes: created.sizeBytes },
        requestId: req.requestId,
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: tenant.id,
          eventType: 'document.uploaded',
          correlationId: req.requestId || created.id,
          payload: { documentId: created.id, fileName: created.fileName, mimeType: created.mimeType },
        },
      });

      return created;
    });

    const uploadUrl = createS3PresignedUrl({
      method: 'PUT',
      ...s3,
      key: storageKey,
      expiresSec: 300,
    });

    return {
      documentId: doc.id,
      fileName: doc.fileName,
      storageKey,
      uploadUrl,
      expiresInSec: 300,
      scanStatus: doc.scanStatus,
    };
  }

  /**
   * Verifies magic-byte signature of an uploaded document and marks it CLEAN or QUARANTINED.
   */
  @Post(':id/verify-signature')
  @RequirePermissions('student:write')
  @ApiQuery({ name: 'tenant', required: false })
  async verifySignature(
    @Param('id') id: string,
    @Body() dto: VerifySignatureDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const header = Buffer.from(dto.headerBase64, 'base64');

    return this.prisma.withTenant(tenant.id, async (tx) => {
      const doc = await tx.document.findFirst({
        where: { id, tenantId: tenant.id },
      });
      if (!doc) {
        throw new NotFoundException({
          code: 'DOCUMENT_NOT_FOUND',
          message: 'Document was not found in this institution.',
        });
      }

      const result = verifyUploadedMagicBytes(doc.mimeType, header);
      await tx.document.update({
        where: { id: doc.id },
        data: { scanStatus: result.scanStatus },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId: actor?.userId,
        action: 'DOCUMENT_SIGNATURE_VERIFIED',
        entityType: 'Document',
        entityId: doc.id,
        metadata: {
          declaredMime: doc.mimeType,
          detectedMime: result.detectedMime,
          scanStatus: result.scanStatus,
          flags: result.flags,
        },
        requestId: req.requestId,
      });

      return {
        documentId: doc.id,
        fileName: doc.fileName,
        declaredMime: doc.mimeType,
        ...result,
      };
    });
  }

  @Get(':id/download-url')
  @RequirePermissions('student:read')
  @ApiQuery({ name: 'tenant', required: false })
  async getDownloadUrl(
    @Param('id') id: string,
    @Query('tenant') tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    const doc = await this.prisma.withTenant(tenant.id, (tx) =>
      tx.document.findFirst({ where: { id, tenantId: tenant.id } }),
    );
    if (!doc) {
      throw new NotFoundException({
        code: 'DOCUMENT_NOT_FOUND',
        message: 'Document was not found in this institution.',
      });
    }

    const downloadUrl = createS3PresignedUrl({
      method: 'GET',
      ...this.s3Config(),
      key: doc.storageKey,
      expiresSec: 300,
    });

    return {
      documentId: doc.id,
      fileName: doc.fileName,
      downloadUrl,
      expiresInSec: 300,
      scanStatus: doc.scanStatus,
    };
  }

  /**
   * Calls the private FastAPI OCR review helper.
   * OCR never auto-rejects applications; uncertain/mismatched fields route to human review.
   */
  @Post('ocr-review')
  @RequirePermissions('student:read')
  async reviewOcr(
    @Body() dto: OcrReviewProxyDto,
    @Req() req: Request & { requestId?: string },
  ) {
    const aiUrl = this.config.get<string>('AI_SERVICE_URL', 'http://localhost:8000');
    const internalKey = this.config.get<string>('AI_INTERNAL_API_KEY', '');

    const res = await fetch(`${aiUrl.replace(/\/$/, '')}/internal/v1/ocr/extract-review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(internalKey ? { 'X-CKMOS-Internal-Key': internalKey } : {}),
        ...(req.requestId ? { 'X-Request-Id': req.requestId } : {}),
      },
      body: JSON.stringify({
        document_id: dto.documentId,
        extracted_fields: dto.extractedFields,
        submitted_form: dto.submittedForm,
        confidence_threshold: dto.confidenceThreshold ?? 0.9,
      }),
    });

    if (!res.ok) {
      return {
        document_id: dto.documentId,
        decision: 'HUMAN_REVIEW_REQUIRED',
        has_flags: true,
        auto_rejected: false,
        fields: [],
        error: `AI service returned HTTP ${res.status}.`,
      };
    }

    return res.json();
  }
}
