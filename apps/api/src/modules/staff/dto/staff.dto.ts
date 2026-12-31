import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsDateString, IsEmail, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class ListStaffQueryDto {
  @ApiPropertyOptional({ description: 'Search by name, email, or employee code' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by department code (e.g., CSE)' })
  @IsOptional()
  @IsString()
  department?: string;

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

export class CreateStaffDto {
  @ApiPropertyOptional({ example: 'FAC26-CSE-0001', description: 'Optional — auto-allotted sequentially per department when omitted.' })
  @IsOptional()
  @IsString()
  @MinLength(3)
  employeeCode?: string;

  @ApiProperty({ example: 'Dr. Kavita Deshmukh' })
  @IsString()
  @MinLength(2)
  fullName!: string;

  @ApiProperty({ example: 'kavita.deshmukh@example.edu' })
  @IsEmail()
  email!: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  departmentId!: string;

  @ApiProperty({ example: 'Assistant Professor' })
  @IsString()
  @MinLength(2)
  designation!: string;
}

export class CreateLeaveRequestDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  staffId!: string;

  @ApiProperty({ example: '2027-01-05' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2027-01-06' })
  @IsDateString()
  endDate!: string;

  @ApiProperty({ example: 'Attending IEEE academic conference.' })
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class UpdateStaffDto {
  @ApiPropertyOptional({ example: 'Dr. Kavita Deshmukh' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  fullName?: string;

  @ApiPropertyOptional({ example: 'kavita.deshmukh@example.edu' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ example: 'Associate Professor' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  designation?: string;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
