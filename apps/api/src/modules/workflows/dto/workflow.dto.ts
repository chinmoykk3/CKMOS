import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Allow, IsArray, IsIn, IsObject, IsOptional, IsString, MinLength } from 'class-validator';
import type { WorkflowEdge, WorkflowNode } from '@ckmos/workflow-schema';

export class ValidateWorkflowGraphDto {
  @ApiProperty({ example: 'Attendance Warning' })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiProperty({ type: 'array', items: { type: 'object' } })
  @IsArray()
  @Allow()
  nodes!: WorkflowNode[];

  @ApiProperty({ type: 'array', items: { type: 'object' } })
  @IsArray()
  @Allow()
  edges!: WorkflowEdge[];
}

export class SimulateWorkflowDto {
  @ApiProperty({ example: { attendancePercent: 68 } })
  @IsObject()
  payload!: Record<string, unknown>;
}

export class DecideApprovalDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] })
  @IsIn(['APPROVED', 'REJECTED'])
  decision!: 'APPROVED' | 'REJECTED';

  @ApiPropertyOptional({ example: 'Verified against attendance register.' })
  @IsOptional()
  @IsString()
  comment?: string;
}
