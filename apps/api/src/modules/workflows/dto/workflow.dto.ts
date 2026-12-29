import { ApiProperty } from '@nestjs/swagger';
import { Allow, IsArray, IsString, MinLength } from 'class-validator';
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
