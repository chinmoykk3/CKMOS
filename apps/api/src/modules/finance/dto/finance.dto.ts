import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class ListInvoicesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ example: 'OVERDUE' })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional()
  @IsOptional()
  limit?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  tenant?: string;
}

export class BulkGenerateInvoicesDto {
  @ApiProperty({ example: 'TUITION' })
  @IsString()
  @MinLength(2)
  feeHeadCode!: string;

  @ApiProperty({ example: '4500000', description: 'Integer minor units (paise), e.g., 4500000 = ₹ 45,000' })
  @IsNumberString({ no_symbols: true })
  amountPaise!: string;

  @ApiProperty({ example: '2026-12-31' })
  @IsDateString()
  dueDate!: string;

  @ApiPropertyOptional({ example: 'CSE' })
  @IsOptional()
  @IsString()
  departmentCode?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 12 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  semester?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

export class VerifyPaymentDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  invoiceId!: string;

  @ApiProperty({ example: '4500000', description: 'Integer minor units (paise)' })
  @IsNumberString({ no_symbols: true })
  amountPaise!: string;

  @ApiProperty({ example: 'PAY-2026-00001' })
  @IsString()
  @MinLength(3)
  referenceNo!: string;

  @ApiProperty({ example: 'gw_txn_9f83a1' })
  @IsString()
  @MinLength(3)
  providerRef!: string;

  @ApiProperty({ example: 'idem_gw_txn_9f83a1', description: 'Unique idempotency key for gateway retries' })
  @IsString()
  @MinLength(6)
  idempotencyKey!: string;
}
