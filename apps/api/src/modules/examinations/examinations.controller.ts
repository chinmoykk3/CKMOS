import { Body, Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { ExamDto } from '@ckmos/shared-types';
import { CurrentActor, RequirePermissions } from '../auth/auth.decorators';
import type { AuthActor } from '../auth/rbac.policy';
import { CreateExamDto, SubmitMarksBatchDto } from './dto/exam.dto';
import { ExaminationsService } from './examinations.service';

@ApiTags('examinations')
@ApiBearerAuth()
@Controller('examinations')
export class ExaminationsController {
  constructor(private readonly examinations: ExaminationsService) {}

  @Get('my-results')
  @RequirePermissions('exam:read')
  @ApiQuery({ name: 'studentId', required: false })
  @ApiQuery({ name: 'tenant', required: false })
  getMyResults(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('studentId') studentId?: string,
    @Query('tenant') tenant?: string,
  ) {
    return this.examinations.getPublishedStudentResults(actor, studentId, tenant);
  }

  @Get('exams')
  @RequirePermissions('exam:read')
  @ApiQuery({ name: 'tenant', required: false })
  listExams(
    @CurrentActor() actor: AuthActor | undefined,
    @Query('tenant') tenant?: string,
  ): Promise<ExamDto[]> {
    return this.examinations.listExams(actor, tenant);
  }

  @Post('exams')
  @RequirePermissions('exam:marks_write')
  @ApiQuery({ name: 'tenant', required: false })
  createExam(
    @Body() dto: CreateExamDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ): Promise<ExamDto> {
    return this.examinations.createExam(dto, actor, req.requestId, tenant);
  }

  @Post('exams/:id/marks')
  @RequirePermissions('exam:marks_write')
  @ApiQuery({ name: 'tenant', required: false })
  submitMarks(
    @Param('id') examId: string,
    @Body() dto: SubmitMarksBatchDto,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    return this.examinations.submitMarks(examId, dto, actor, req.requestId, tenant);
  }

  @Post('results/:id/approve')
  @RequirePermissions('exam:result_publish')
  @ApiQuery({ name: 'tenant', required: false })
  approveResults(
    @Param('id') examId: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    return this.examinations.approveResults(examId, actor?.userId, req.requestId, tenant);
  }

  @Post('results/:id/publish')
  @RequirePermissions('exam:result_publish')
  @ApiQuery({ name: 'tenant', required: false })
  publishResults(
    @Param('id') examId: string,
    @CurrentActor() actor: AuthActor | undefined,
    @Req() req: Request & { requestId?: string },
    @Query('tenant') tenant?: string,
  ) {
    return this.examinations.publishResults(examId, actor?.userId, req.requestId, tenant);
  }
}
