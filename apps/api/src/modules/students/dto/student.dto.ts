import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class ListStudentsQueryDto {
  @ApiPropertyOptional({ description: 'Search by name, email, or registration number' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by department code (e.g., CSE)' })
  @IsOptional()
  @IsString()
  department?: string;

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

export class CreateStudentDto {
  @ApiPropertyOptional({ example: 'STU26-CSE-0001', description: 'Optional — auto-allotted sequentially per department when omitted.' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  registrationNumber?: string;

  @ApiProperty({ example: 'Aarav Sharma' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: 'aarav.sharma@example.edu' })
  @IsEmail()
  email!: string;

  @ApiProperty()
  @IsUUID()
  departmentId!: string;

  @ApiProperty()
  @IsUUID()
  programmeId!: string;

  @ApiProperty({ minimum: 1, maximum: 12 })
  @IsInt()
  @Min(1)
  @Max(12)
  semester!: number;
}

export class BulkImportStudentsDto {
  @ApiProperty({
    description:
      'CSV text with headers: registrationNumber,fullName,email,departmentCode,programmeCode,semester',
  })
  @IsString()
  @MinLength(1)
  csvContent!: string;

  @ApiPropertyOptional({
    default: true,
    description: 'When true, validates and returns preview/errors without writing to PostgreSQL.',
  })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}

export class UpdateStudentDto {
  @ApiPropertyOptional({ example: 'Aarav Sharma' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  fullName?: string;

  @ApiPropertyOptional({ example: 'aarav.sharma@example.edu' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  programmeId?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 12 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  semester?: number;

  @ApiPropertyOptional({ enum: ['ACTIVE', 'GRADUATED', 'SUSPENDED', 'ARCHIVED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'GRADUATED', 'SUSPENDED', 'ARCHIVED'])
  status?: 'ACTIVE' | 'GRADUATED' | 'SUSPENDED' | 'ARCHIVED';
}

export class PromoteStudentsDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  programmeId?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 12 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  currentSemester?: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  dryRun?: boolean;
}
