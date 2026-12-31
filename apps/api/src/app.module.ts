import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { AuthGuard } from './modules/auth/auth.guard';
import { AuthController } from './modules/auth/auth.controller';
import { IdentityController } from './modules/auth/identity.controller';
import { HealthController } from './modules/health/health.controller';
import { MetricsController } from './modules/health/metrics.controller';
import { TenantService } from './modules/tenancy/tenant.service';
import { AuditService } from './modules/audit/audit.service';
import { OverviewController } from './modules/overview/overview.controller';
import { OverviewService } from './modules/overview/overview.service';
import { StudentsController } from './modules/students/students.controller';
import { StudentsService } from './modules/students/students.service';
import { AttendanceController } from './modules/attendance/attendance.controller';
import { AttendanceService } from './modules/attendance/attendance.service';
import { WebhooksController } from './modules/webhooks/webhooks.controller';
import { WebhooksService } from './modules/webhooks/webhooks.service';
import { OutboxDispatcherService } from './modules/webhooks/outbox-dispatcher.service';
import { FinanceController } from './modules/finance/finance.controller';
import { FinanceLifecycleController } from './modules/finance/finance-lifecycle.controller';
import { PaymentGatewayController } from './modules/finance/payment-gateway.controller';
import { FinanceService } from './modules/finance/finance.service';
import { AcademicsController } from './modules/academics/academics.controller';
import { AcademicsService } from './modules/academics/academics.service';
import { ExaminationsController } from './modules/examinations/examinations.controller';
import { ExaminationsService } from './modules/examinations/examinations.service';
import { AuditController } from './modules/audit/audit.controller';
import { WorkflowsController } from './modules/workflows/workflows.controller';
import { WorkflowsService } from './modules/workflows/workflows.service';
import { OutboxRouterService } from './modules/workflows/outbox-router.service';
import { WorkflowSchedulerService } from './modules/workflows/workflow-scheduler.service';
import { NotificationsController } from './modules/notifications/notifications.controller';
import { NotificationDispatcherService } from './modules/notifications/notification-dispatcher.service';
import { NotificationsService } from './modules/notifications/notifications.service';
import { AssistantController } from './modules/assistant/assistant.controller';
import { DocumentsController } from './modules/documents/documents.controller';
import { StaffController } from './modules/staff/staff.controller';
import { StaffService } from './modules/staff/staff.service';
import { FacultyAssignmentService } from './modules/staff/faculty-assignment.service';
import { ReportsController } from './modules/reports/reports.controller';
import { OutboxQueueService } from './modules/queue/outbox-queue.service';
import { QueueController } from './modules/queue/queue.controller';
import { AdmissionsController } from './modules/admissions/admissions.controller';
import { GrievancesController } from './modules/grievances/grievances.controller';
import { LibraryController } from './modules/library/library.controller';
import { CampusController } from './modules/campus/campus.controller';
import { HrController } from './modules/hr/hr.controller';
import { InstitutionController } from './modules/institution/institution.controller';
import { IdCardsController } from './modules/institution/id-cards.controller';
import { IdCardService } from './modules/institution/id-card.service';
import { PlacementsController } from './modules/placements/placements.controller';
import { EventsController } from './modules/events/events.controller';
import { AssignmentsController } from './modules/assignments/assignments.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env', '../../.env'],
    }),
    PrismaModule,
  ],
  controllers: [
    HealthController,
    MetricsController,
    AuthController,
    IdentityController,
    OverviewController,
    AcademicsController,
    StudentsController,
    AttendanceController,
    WebhooksController,
    FinanceController,
    FinanceLifecycleController,
    PaymentGatewayController,
    ExaminationsController,
    AuditController,
    WorkflowsController,
    NotificationsController,
    AssistantController,
    DocumentsController,
    StaffController,
    ReportsController,
    QueueController,
    AdmissionsController,
    GrievancesController,
    LibraryController,
    CampusController,
    HrController,
    InstitutionController,
    IdCardsController,
    PlacementsController,
    EventsController,
    AssignmentsController,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
    TenantService,
    AuditService,
    OverviewService,
    AcademicsService,
    StudentsService,
    AttendanceService,
    WebhooksService,
    OutboxDispatcherService,
    FinanceService,
    ExaminationsService,
    WorkflowsService,
    OutboxRouterService,
    WorkflowSchedulerService,
    NotificationsService,
    NotificationDispatcherService,
    StaffService,
    FacultyAssignmentService,
    IdCardService,
    OutboxQueueService,
  ],
})
export class AppModule {}
