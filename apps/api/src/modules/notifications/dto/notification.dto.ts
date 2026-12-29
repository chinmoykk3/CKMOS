import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import type { NotificationCategory } from '@ckmos/shared-types';

const ALLOWED_CATEGORIES: NotificationCategory[] = [
  'NOTICE',
  'ATTENDANCE',
  'FINANCE',
  'EXAMINATION',
  'WORKFLOW',
  'SYSTEM',
];

export class CreateNotificationDto {
  @ApiProperty({ example: 'ALL' })
  @IsOptional()
  @IsString()
  recipientRole?: string;

  @ApiProperty({ enum: ALLOWED_CATEGORIES, default: 'NOTICE' })
  @IsOptional()
  @IsIn(ALLOWED_CATEGORIES)
  category?: NotificationCategory;

  @ApiProperty({ example: 'Mid-semester timetable published' })
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  title!: string;

  @ApiProperty({ example: 'Check the Examinations portal for your assigned room and slot.' })
  @IsString()
  @MinLength(2)
  @MaxLength(2000)
  body!: string;
}
