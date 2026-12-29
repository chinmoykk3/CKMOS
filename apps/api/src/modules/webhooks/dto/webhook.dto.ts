import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { ALLOWED_WEBHOOK_EVENTS } from '@ckmos/shared-types';

export class CreateWebhookSubscriptionDto {
  @ApiProperty({ example: 'College n8n — External Alerts' })
  @IsString()
  @MinLength(2)
  name!: string;

  @ApiProperty({ example: 'https://n8n.college.edu/webhook/ckmos-events' })
  @IsString()
  targetUrl!: string;

  @ApiProperty({ isArray: true, enum: ALLOWED_WEBHOOK_EVENTS })
  @IsArray()
  @ArrayMinSize(1)
  @IsIn([...ALLOWED_WEBHOOK_EVENTS], { each: true })
  events!: string[];
}

export class ListWebhookDeliveriesQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  subscriptionId?: string;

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
