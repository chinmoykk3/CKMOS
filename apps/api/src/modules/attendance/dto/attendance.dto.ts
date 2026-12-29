import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import type { AttendanceStatus } from '@ckmos/shared-types';

const ALLOWED_STATUSES: AttendanceStatus[] = ['PRESENT', 'ABSENT', 'EXCUSED', 'LATE'];

export class BatchAttendanceEntryDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  studentId!: string;

  @ApiProperty({ enum: ALLOWED_STATUSES })
  @IsIn(ALLOWED_STATUSES)
  status!: AttendanceStatus;
}

export class SubmitBatchAttendanceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  courseOfferingId!: string;

  @ApiProperty({ example: '2026-10-12', description: 'Academic session date (YYYY-MM-DD)' })
  @IsDateString()
  sessionDate!: string;

  @ApiProperty({ example: 1, minimum: 1, maximum: 12 })
  @IsInt()
  @Min(1)
  @Max(12)
  slotNumber!: number;

  @ApiProperty({ type: [BatchAttendanceEntryDto], description: 'Up to 150 students per batch' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(150)
  @ValidateNested({ each: true })
  @Type(() => BatchAttendanceEntryDto)
  records!: BatchAttendanceEntryDto[];
}

export class ListAttendanceSessionsQueryDto {
  @ApiPropertyOptional({ description: 'Opaque cursor from previous page' })
  @IsOptional()
  @IsString()
  cursor?: string;

  @ApiPropertyOptional({ description: 'Page size (default 25, max 100)' })
  @IsOptional()
  limit?: string;

  @ApiPropertyOptional({ description: 'Dev-only tenant slug override' })
  @IsOptional()
  @IsString()
  tenant?: string;
}
