import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ExamDto, ResultPublicationStatus } from '@ckmos/shared-types';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { TenantService } from '../tenancy/tenant.service';
import { CreateExamDto, SubmitMarksBatchDto } from './dto/exam.dto';
import { canPublishExamResult, evaluateGrade } from './grade-calc';

@Injectable()
export class ExaminationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tenants: TenantService,
    private readonly audit: AuditService,
  ) {}

  async listExams(tenantSlug?: string): Promise<ExamDto[]> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const rows = await tx.exam.findMany({
        where: { tenantId: tenant.id },
        include: {
          _count: { select: { marksEntries: true } },
          publications: { orderBy: { version: 'desc' }, take: 1 },
        },
        orderBy: [{ examDate: 'desc' }, { createdAt: 'desc' }],
        take: 100,
      });

      return rows.map((e) => ({
        id: e.id,
        courseOfferingId: e.courseOfferingId,
        title: e.title,
        examDate: e.examDate.toISOString().slice(0, 10),
        maxMarks: Number(e.maxMarks),
        status: e.status as ResultPublicationStatus,
        submittedCount: e._count.marksEntries,
        publishedAt: e.publications[0]?.publishedAt.toISOString() ?? null,
      }));
    });
  }

  async createExam(
    dto: CreateExamDto,
    requestId?: string,
    tenantSlug?: string,
  ): Promise<ExamDto> {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const offering = await tx.courseOffering.findFirst({
        where: { id: dto.courseOfferingId, tenantId: tenant.id },
        select: { id: true },
      });
      if (!offering) {
        throw new NotFoundException({
          code: 'COURSE_OFFERING_NOT_FOUND',
          message: 'Course offering was not found in this institution.',
        });
      }

      const created = await tx.exam.create({
        data: {
          tenantId: tenant.id,
          courseOfferingId: dto.courseOfferingId,
          title: dto.title.trim(),
          examDate: new Date(`${dto.examDate.slice(0, 10)}T00:00:00.000Z`),
          maxMarks: dto.maxMarks,
          status: 'DRAFT',
        },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        action: 'EXAM_CREATED',
        entityType: 'Exam',
        entityId: created.id,
        metadata: { title: created.title, maxMarks: dto.maxMarks },
        requestId,
      });

      return {
        id: created.id,
        courseOfferingId: created.courseOfferingId,
        title: created.title,
        examDate: created.examDate.toISOString().slice(0, 10),
        maxMarks: Number(created.maxMarks),
        status: created.status as ResultPublicationStatus,
        submittedCount: 0,
        publishedAt: null,
      };
    });
  }

  async submitMarks(
    examId: string,
    dto: SubmitMarksBatchDto,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const exam = await tx.exam.findFirst({
        where: { id: examId, tenantId: tenant.id },
      });
      if (!exam) {
        throw new NotFoundException({
          code: 'EXAM_NOT_FOUND',
          message: 'Exam was not found in this institution.',
        });
      }
      if (exam.status === 'PUBLISHED') {
        throw new ConflictException({
          code: 'RESULT_ALREADY_PUBLISHED',
          message: 'Published exam marks cannot be overwritten directly.',
        });
      }

      const maxMarks = Number(exam.maxMarks);
      const studentIds = Array.from(new Set(dto.entries.map((e) => e.studentId)));
      const validStudents = await tx.student.findMany({
        where: { tenantId: tenant.id, id: { in: studentIds } },
        select: { id: true },
      });
      if (validStudents.length !== studentIds.length) {
        throw new BadRequestException({
          code: 'INVALID_STUDENT_IDS',
          message: 'One or more student IDs do not belong to this institution.',
        });
      }

      for (const entry of dto.entries) {
        const grade = evaluateGrade(entry.marksObtained, maxMarks);
        if (!grade.ok) {
          throw new BadRequestException({
            code: grade.code,
            message: grade.message,
          });
        }
        await tx.marksEntry.upsert({
          where: { examId_studentId: { examId: exam.id, studentId: entry.studentId } },
          update: {
            marksObtained: entry.marksObtained,
            letterGrade: grade.letter,
            gradePoint: grade.gradePoint,
            recordedById: actorId,
          },
          create: {
            tenantId: tenant.id,
            examId: exam.id,
            studentId: entry.studentId,
            marksObtained: entry.marksObtained,
            letterGrade: grade.letter,
            gradePoint: grade.gradePoint,
            recordedById: actorId,
          },
        });
      }

      await tx.exam.update({
        where: { id: exam.id },
        data: { status: 'SUBMITTED' },
      });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'EXAM_MARKS_SUBMITTED',
        entityType: 'Exam',
        entityId: exam.id,
        metadata: { entryCount: dto.entries.length },
        requestId,
      });

      return { examId: exam.id, status: 'SUBMITTED', entriesRecorded: dto.entries.length };
    });
  }

  async approveResults(
    examId: string,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const exam = await tx.exam.findFirst({
        where: { id: examId, tenantId: tenant.id },
        include: { _count: { select: { marksEntries: true } } },
      });
      if (!exam) {
        throw new NotFoundException({ code: 'EXAM_NOT_FOUND', message: 'Exam not found.' });
      }
      if (exam.status !== 'SUBMITTED' || exam._count.marksEntries === 0) {
        throw new BadRequestException({
          code: 'INVALID_EXAM_STATE',
          message: 'Only SUBMITTED exams with marks entries can be approved.',
        });
      }
      await tx.exam.update({ where: { id: exam.id }, data: { status: 'APPROVED' } });
      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'EXAM_RESULTS_APPROVED',
        entityType: 'Exam',
        entityId: exam.id,
        requestId,
      });
      return { examId: exam.id, status: 'APPROVED' };
    });
  }

  async publishResults(
    examId: string,
    actorId?: string,
    requestId?: string,
    tenantSlug?: string,
  ) {
    const tenant = await this.tenants.resolveActiveTenant(tenantSlug);
    return this.prisma.withTenant(tenant.id, async (tx) => {
      const exam = await tx.exam.findFirst({
        where: { id: examId, tenantId: tenant.id },
        include: {
          _count: { select: { marksEntries: true } },
          publications: { orderBy: { version: 'desc' }, take: 1 },
        },
      });
      if (!exam) {
        throw new NotFoundException({ code: 'EXAM_NOT_FOUND', message: 'Exam not found.' });
      }

      const check = canPublishExamResult(
        exam.status as ResultPublicationStatus,
        exam._count.marksEntries,
      );
      if (!check.ok) {
        throw new BadRequestException({ code: check.code, message: check.message });
      }

      const nextVersion = (exam.publications[0]?.version ?? 0) + 1;
      const publication = await tx.resultPublication.create({
        data: {
          tenantId: tenant.id,
          examId: exam.id,
          version: nextVersion,
          publishedById: actorId,
        },
      });

      await tx.exam.update({ where: { id: exam.id }, data: { status: 'PUBLISHED' } });

      await this.audit.record(tx, {
        tenantId: tenant.id,
        actorId,
        action: 'EXAM_RESULTS_PUBLISHED',
        entityType: 'Exam',
        entityId: exam.id,
        metadata: { version: nextVersion },
        requestId,
      });

      await tx.outboxEvent.create({
        data: {
          tenantId: tenant.id,
          eventType: 'result.published',
          correlationId: requestId || publication.id,
          payload: { examId: exam.id, version: nextVersion, title: exam.title },
        },
      });

      return {
        examId: exam.id,
        status: 'PUBLISHED',
        version: nextVersion,
        publishedAt: publication.publishedAt.toISOString(),
      };
    });
  }
}
