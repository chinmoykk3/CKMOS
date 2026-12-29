import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiProperty, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Allow, IsNumber, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';
import { RequirePermissions } from '../auth/auth.decorators';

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

@ApiTags('documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  constructor(private readonly config: ConfigService) {}

  /**
   * Calls the private FastAPI OCR review helper.
   * OCR never auto-rejects applications; uncertain/mismatched fields route to human review.
   */
  @Post('ocr-review')
  @RequirePermissions('student:read')
  async reviewOcr(@Body() dto: OcrReviewProxyDto) {
    const aiUrl = this.config.get<string>('AI_SERVICE_URL', 'http://localhost:8000');
    const internalKey = this.config.get<string>('AI_INTERNAL_API_KEY', '');

    const res = await fetch(`${aiUrl.replace(/\/$/, '')}/internal/v1/ocr/extract-review`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(internalKey ? { 'X-CKMOS-Internal-Key': internalKey } : {}),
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
