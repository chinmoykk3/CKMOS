export type RoleTemplate =
  | 'PLATFORM_OPERATOR'
  | 'SUPER_ADMIN'
  | 'REGISTRAR'
  | 'HOD'
  | 'FACULTY'
  | 'EXAM_CONTROLLER'
  | 'FINANCE_OFFICER'
  | 'ADMISSION_OFFICER'
  | 'HR_OFFICER'
  | 'LIBRARIAN'
  | 'HOSTEL_WARDEN'
  | 'TRANSPORT_MANAGER'
  | 'STUDENT'
  | 'GUARDIAN'
  | 'AUDITOR';

export type ScopeType =
  | 'TENANT'
  | 'CAMPUS'
  | 'DEPARTMENT'
  | 'PROGRAMME'
  | 'COHORT'
  | 'COURSE_OFFERING'
  | 'STUDENT';

export type LifecycleStatus =
  | 'DRAFT'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  | 'PUBLISHED'
  | 'FAILED'
  | 'CANCELLED';

export type WorkflowExecutionStatus =
  | 'QUEUED'
  | 'RUNNING'
  | 'WAITING_FOR_APPROVAL'
  | 'WAITING_FOR_SCHEDULE'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'CANCELLED'
  | 'NEEDS_ATTENTION';

export interface ApiErrorEnvelope {
  code: string;
  message: string;
  fieldErrors?: Record<string, string[]>;
  requestId: string;
}

export interface CursorPaginationMeta {
  nextCursor: string | null;
  hasMore: boolean;
  limit: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: CursorPaginationMeta;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  database: 'connected' | 'disconnected';
  timestamp: string;
}

export interface HeatmapPoint {
  date: string; // YYYY-MM-DD
  value: number;
  level: 0 | 1 | 2 | 3 | 4;
  label: string;
}

export interface SegmentItem {
  id: string;
  label: string;
  valuePaise: string; // serialized BigInt string to avoid float precision loss
  displayValue: string;
}

export interface OverviewSummaryDto {
  tenantSlug: string;
  institutionName: string;
  termLabel: string;
  year: number;
  currency: string;
  dataSource: 'live' | 'preview';
  feesCollectedPaise: string;
  feesPendingPaise: string;
  enrolledStudents: number;
  activeFaculty: number;
  attendanceRatePercent: number;
  belowThresholdCount: number;
  pendingApprovals: number;
  heatmap: HeatmapPoint[];
  feeByProgramme: SegmentItem[];
  generatedAt: string;
}

export interface StudentSummaryDto {
  id: string;
  registrationNumber: string;
  fullName: string;
  email: string;
  departmentCode: string;
  departmentName: string;
  programmeCode: string;
  semester: number;
  status: string;
  attendancePercent: number | null;
  createdAt: string;
}

export interface CreateStudentRequest {
  registrationNumber: string;
  fullName: string;
  email: string;
  departmentId: string;
  programmeId: string;
  semester: number;
}

export interface BulkStudentImportRowError {
  rowNumber: number; // 1-indexed data row (excluding header)
  registrationNumber?: string;
  code: string;
  message: string;
}

export interface BulkStudentImportResultDto {
  dryRun: boolean;
  totalRows: number;
  validCount: number;
  createdCount: number;
  skippedDuplicateCount: number;
  errorCount: number;
  errors: BulkStudentImportRowError[];
  hasMoreErrors: boolean;
}

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'LATE';

export interface BatchAttendanceEntry {
  studentId: string;
  status: AttendanceStatus;
}

export interface SubmitBatchAttendanceRequest {
  courseOfferingId: string;
  sessionDate: string; // YYYY-MM-DD
  slotNumber: number;
  records: BatchAttendanceEntry[];
}

export interface AttendanceSessionSummaryDto {
  id: string;
  courseOfferingId: string;
  sessionDate: string;
  slotNumber: number;
  totalCount: number;
  presentCount: number;
  absentCount: number;
  excusedCount: number;
  lateCount: number;
  attendancePercent: number;
  createdAt: string;
}

export const ALLOWED_WEBHOOK_EVENTS = [
  'attendance.updated',
  'student.created',
  'invoice.issued',
  'payment.verified',
  'result.published',
] as const;

export type WebhookEventType = (typeof ALLOWED_WEBHOOK_EVENTS)[number];

export interface WebhookSubscriptionDto {
  id: string;
  name: string;
  targetUrl: string;
  events: string[];
  isActive: boolean;
  createdAt: string;
}

export interface CreateWebhookSubscriptionResponse {
  subscription: WebhookSubscriptionDto;
  /** Returned once on creation so the institution can verify X-CKMOS-Signature (e.g., in standalone n8n). */
  signingSecret: string;
}

export type InvoiceStatus = 'ISSUED' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'CANCELLED';

export interface FeeInvoiceDto {
  id: string;
  invoiceNo: string;
  studentId: string;
  registrationNumber: string;
  studentName: string;
  feeHeadCode: string;
  amountPaise: string;
  paidPaise: string;
  balancePaise: string;
  displayAmount: string;
  displayPaid: string;
  displayBalance: string;
  currency: string;
  dueDate: string;
  status: InvoiceStatus;
  createdAt: string;
}

export interface BulkInvoiceResultDto {
  dryRun: boolean;
  matchedStudents: number;
  createdCount: number;
  totalAmountPaise: string;
  displayTotalAmount: string;
}

export interface VerifyPaymentResultDto {
  paymentId: string;
  referenceNo: string;
  invoiceId: string;
  invoiceStatus: InvoiceStatus;
  appliedPaise: string;
  displayApplied: string;
  duplicateReplay: boolean;
  verifiedAt: string;
}

export interface DepartmentDto {
  id: string;
  code: string;
  name: string;
}

export interface ProgrammeDto {
  id: string;
  code: string;
  name: string;
  departmentCode: string;
  durationYrs: number;
}

export interface CourseOfferingDto {
  id: string;
  courseCode: string;
  courseTitle: string;
  termCode: string;
  sectionCode: string;
  capacity: number;
}

export type ResultPublicationStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'PUBLISHED';

export interface GradeBand {
  minPercent: number;
  letter: string;
  gradePoint: number;
}

export interface ExamDto {
  id: string;
  courseOfferingId: string;
  title: string;
  examDate: string;
  maxMarks: number;
  status: ResultPublicationStatus;
  submittedCount: number;
  publishedAt: string | null;
}

export interface SubmitMarksEntryRequest {
  studentId: string;
  marksObtained: number;
}

export interface AuditEventDto {
  id: string;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown> | null;
  requestId: string | null;
  createdAt: string;
}

export type NotificationCategory =
  | 'NOTICE'
  | 'ATTENDANCE'
  | 'FINANCE'
  | 'EXAMINATION'
  | 'WORKFLOW'
  | 'SYSTEM';

export interface NotificationDto {
  id: string;
  recipientRole: string;
  category: NotificationCategory;
  title: string;
  body: string;
  isRead: boolean;
  entityType: string | null;
  entityId: string | null;
  createdAt: string;
}

export interface NotificationsListResponse {
  data: NotificationDto[];
  unreadCount: number;
  pagination: CursorPaginationMeta;
}

export interface StaffProfileDto {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  departmentCode: string;
  departmentName: string;
  designation: string;
  isActive: boolean;
  createdAt: string;
}

export interface TimetableSlotDto {
  id: string;
  courseOfferingId: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
  dayOfWeek: number; // 1=Mon .. 6=Sat
  startTime: string;
  endTime: string;
  room: string;
  facultyName: string;
}

export interface LeaveRequestDto {
  id: string;
  staffId: string;
  staffName: string;
  departmentCode: string;
  startDate: string;
  endDate: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  approvalRequestId: string | null;
  createdAt: string;
}
