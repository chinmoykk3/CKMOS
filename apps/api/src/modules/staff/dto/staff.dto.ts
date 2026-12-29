import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsOptional, IsString, IsUUID, MinLength } from 'class-validator';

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
  @ApiProperty({ example: 'FAC-CSE-010' })
  @IsString()
  @MinLength(3)
  employeeCode!: string;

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
