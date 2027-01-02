import type {
  AttendanceSessionSummaryDto,
  AuditEventDto,
  BulkInvoiceResultDto,
  BulkStudentImportResultDto,
  CourseOfferingDto,
  CreateWebhookSubscriptionResponse,
  DepartmentDto,
  ExamDto,
  FeeInvoiceDto,
  LeaveRequestDto,
  NotificationCategory,
  NotificationDto,
  NotificationsListResponse,
  OverviewSummaryDto,
  PaginatedResponse,
  ProgrammeDto,
  StaffProfileDto,
  StudentSummaryDto,
  SubmitBatchAttendanceRequest,
  SubmitMarksEntryRequest,
  TimetableSlotDto,
  VerifyPaymentResultDto,
  WebhookSubscriptionDto,
} from '@ckmos/shared-types';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1';

function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem('ckmos_session_v1');
      if (raw) {
        const parsed = JSON.parse(raw) as { token?: string };
        if (parsed?.token && !headers.has('Authorization')) {
          headers.set('Authorization', `Bearer ${parsed.token}`);
        }
      }
    } catch {
      // Ignore malformed storage values
    }
  }
  return fetch(input, { ...init, headers });
}

export async function fetchOverviewSummary(): Promise<
  { ok: true; data: OverviewSummaryDto } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/overview/summary`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return {
        ok: false,
        error:
          err?.message ||
          `API returned HTTP ${res.status}. Start PostgreSQL and seed data to view live metrics.`,
      };
    }
    const data = (await res.json()) as OverviewSummaryDto;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach CKMOS API at localhost:4000. Run "pnpm infra:up", "pnpm db:migrate", "pnpm db:seed", and "pnpm dev".',
    };
  }
}

export async function changePasswordApi(payload: {
  currentPassword?: string;
  newPassword: string;
}): Promise<{ ok: true; data: { ok: true; email: string } } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, error: 'Network error while updating password.' };
  }
}

export async function adminResetPasswordApi(payload: {
  email: string;
  newPassword: string;
}): Promise<
  | { ok: true; data: { ok: true; email: string; displayName: string } }
  | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/auth/admin/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, error: 'Network error while resetting password.' };
  }
}

export async function fetchStudents(params: {
  search?: string;
  department?: string;
  cursor?: string | null;
  limit?: number;
}): Promise<
  { ok: true; data: PaginatedResponse<StudentSummaryDto> } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/students`);
    if (params.search) url.searchParams.set('search', params.search);
    if (params.department) url.searchParams.set('department', params.department);
    if (params.cursor) url.searchParams.set('cursor', params.cursor);
    url.searchParams.set('limit', String(params.limit ?? 25));

    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return {
        ok: false,
        error: err?.message || `API returned HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as PaginatedResponse<StudentSummaryDto>;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach CKMOS API at localhost:4000. Start the API and PostgreSQL to browse student records.',
    };
  }
}

export async function fetchStudentById(
  id: string,
): Promise<{ ok: true; data: StudentSummaryDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/students/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as StudentSummaryDto };
  } catch {
    return { ok: false, error: 'Could not reach CKMOS API to load student profile.' };
  }
}

export async function bulkImportStudentsApi(payload: {
  csvContent: string;
  dryRun: boolean;
}): Promise<
  { ok: true; data: BulkStudentImportResultDto } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/students/bulk-import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as BulkStudentImportResultDto };
  } catch {
    return { ok: false, error: 'Network error while running bulk student import.' };
  }
}

export async function fetchInvoices(params: {
  studentId?: string;
  status?: string;
  cursor?: string | null;
  limit?: number;
}): Promise<
  { ok: true; data: PaginatedResponse<FeeInvoiceDto> } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/finance/invoices`);
    if (params.studentId) url.searchParams.set('studentId', params.studentId);
    if (params.status) url.searchParams.set('status', params.status);
    if (params.cursor) url.searchParams.set('cursor', params.cursor);
    url.searchParams.set('limit', String(params.limit ?? 25));

    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return {
        ok: false,
        error: err?.message || `API returned HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as PaginatedResponse<FeeInvoiceDto>;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach CKMOS API at localhost:4000. Start PostgreSQL and the API to view invoices.',
    };
  }
}

export async function bulkGenerateInvoicesApi(payload: {
  feeHeadCode: string;
  amountPaise: string;
  dueDate: string;
  departmentCode?: string;
  dryRun: boolean;
}): Promise<{ ok: true; data: BulkInvoiceResultDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/finance/invoices/bulk-generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return {
        ok: false,
        error: err?.message || `API returned HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as BulkInvoiceResultDto;
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'Network error while generating invoices.' };
  }
}

export async function verifyPaymentApi(payload: {
  invoiceId: string;
  amountPaise: string;
  referenceNo: string;
  providerRef: string;
  idempotencyKey: string;
}): Promise<{ ok: true; data: VerifyPaymentResultDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/finance/payments/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return {
        ok: false,
        error: err?.message || `API returned HTTP ${res.status}.`,
      };
    }
    const data = (await res.json()) as VerifyPaymentResultDto;
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'Network error while verifying payment.' };
  }
}

export interface WebhookDeliveryRow {
  id: string;
  subscriptionId: string;
  eventType: string;
  status: string;
  attempts: number;
  httpStatus: number | null;
  lastError: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

export async function fetchWebhookSubscriptions(): Promise<
  { ok: true; data: WebhookSubscriptionDto[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/webhooks/subscriptions`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as WebhookSubscriptionDto[] };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach CKMOS API at localhost:4000. Start PostgreSQL and the API to manage webhooks.',
    };
  }
}

export async function createWebhookSubscriptionApi(payload: {
  name: string;
  targetUrl: string;
  events: string[];
}): Promise<
  { ok: true; data: CreateWebhookSubscriptionResponse } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/webhooks/subscriptions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as CreateWebhookSubscriptionResponse };
  } catch {
    return { ok: false, error: 'Network error while creating webhook subscription.' };
  }
}

export async function revokeWebhookSubscriptionApi(
  id: string,
): Promise<{ ok: true; data: WebhookSubscriptionDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/webhooks/subscriptions/${id}/revoke`, {
      method: 'POST',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as WebhookSubscriptionDto };
  } catch {
    return { ok: false, error: 'Network error while revoking webhook subscription.' };
  }
}

export async function fetchWebhookDeliveries(params: {
  cursor?: string | null;
  limit?: number;
}): Promise<
  { ok: true; data: PaginatedResponse<WebhookDeliveryRow> } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/webhooks/deliveries`);
    if (params.cursor) url.searchParams.set('cursor', params.cursor);
    url.searchParams.set('limit', String(params.limit ?? 20));
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as PaginatedResponse<WebhookDeliveryRow> };
  } catch {
    return { ok: false, error: 'Could not load webhook deliveries.' };
  }
}

export async function fetchAttendanceSessions(params: {
  cursor?: string | null;
  limit?: number;
}): Promise<
  { ok: true; data: PaginatedResponse<AttendanceSessionSummaryDto> } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/attendance/sessions`);
    if (params.cursor) url.searchParams.set('cursor', params.cursor);
    url.searchParams.set('limit', String(params.limit ?? 20));
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as PaginatedResponse<AttendanceSessionSummaryDto> };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach CKMOS API at localhost:4000. Start PostgreSQL and the API to view attendance sessions.',
    };
  }
}

export async function submitBatchAttendanceApi(
  payload: SubmitBatchAttendanceRequest,
): Promise<
  { ok: true; data: AttendanceSessionSummaryDto } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/attendance/sessions/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as AttendanceSessionSummaryDto };
  } catch {
    return { ok: false, error: 'Network error while submitting batch attendance.' };
  }
}

export async function fetchCourseOfferings(): Promise<
  { ok: true; data: CourseOfferingDto[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/academics/course-offerings`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as CourseOfferingDto[] };
  } catch {
    return { ok: false, error: 'Could not load course offerings.' };
  }
}

export async function fetchExams(): Promise<
  { ok: true; data: ExamDto[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/examinations/exams`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as ExamDto[] };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach CKMOS API at localhost:4000. Start PostgreSQL and the API to manage examinations.',
    };
  }
}

export async function createExamApi(payload: {
  courseOfferingId: string;
  title: string;
  examDate: string;
  maxMarks: number;
}): Promise<{ ok: true; data: ExamDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/examinations/exams`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as ExamDto };
  } catch {
    return { ok: false, error: 'Network error while creating exam.' };
  }
}

export async function submitMarksApi(
  examId: string,
  entries: SubmitMarksEntryRequest[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/examinations/exams/${examId}/marks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ entries }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while submitting marks.' };
  }
}

export async function transitionExamResultApi(
  examId: string,
  action: 'approve' | 'publish',
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/examinations/results/${examId}/${action}`, {
      method: 'POST',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: `Network error while trying to ${action} results.` };
  }
}

export async function fetchAuditEvents(params: {
  entityType?: string;
  cursor?: string | null;
  limit?: number;
}): Promise<
  { ok: true; data: PaginatedResponse<AuditEventDto> } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/audit/events`);
    if (params.entityType) url.searchParams.set('entityType', params.entityType);
    if (params.cursor) url.searchParams.set('cursor', params.cursor);
    url.searchParams.set('limit', String(params.limit ?? 30));
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as PaginatedResponse<AuditEventDto> };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach CKMOS API at localhost:4000. Start PostgreSQL and the API to view audit events.',
    };
  }
}

export interface WorkflowNodeView {
  id: string;
  type: 'trigger' | 'condition' | 'approval' | 'action' | 'delay' | 'end';
  label: string;
  config: Record<string, unknown>;
}

export interface WorkflowEdgeView {
  id: string;
  source: string;
  target: string;
  conditionBranch?: 'true' | 'false';
}

export interface WorkflowTemplateView {
  slug: string;
  title: string;
  description: string;
  graph: {
    name: string;
    nodes: WorkflowNodeView[];
    edges: WorkflowEdgeView[];
  };
}

export interface WorkflowValidationView {
  valid: boolean;
  issues: Array<{ code: string; nodeId?: string; message: string }>;
  stats: {
    nodeCount: number;
    edgeCount: number;
    maxDepth: number;
    hasApprovalCheckpoint: boolean;
  };
}

export async function fetchWorkflowTemplates(): Promise<
  { ok: true; data: WorkflowTemplateView[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/workflows/templates`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as WorkflowTemplateView[] };
  } catch {
    return {
      ok: false,
      error: 'Could not reach CKMOS API at localhost:4000 to load workflow templates.',
    };
  }
}

export async function validateWorkflowApi(
  graph: WorkflowTemplateView['graph'],
): Promise<{ ok: true; data: WorkflowValidationView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/workflows/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(graph),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as WorkflowValidationView };
  } catch {
    return { ok: false, error: 'Network error while validating workflow graph.' };
  }
}

export async function activateWorkflowTemplateApi(
  slug: string,
): Promise<{ ok: true; version: number } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/workflows/templates/${slug}/activate`, {
      method: 'POST',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as { version: number };
    return { ok: true, version: body.version };
  } catch {
    return { ok: false, error: 'Network error while activating workflow template.' };
  }
}

export async function saveWorkflowDefinitionApi(payload: {
  slug: string;
  name: string;
  description?: string;
  graph: WorkflowTemplateView['graph'];
}): Promise<{ ok: true; version: number; slug: string } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/workflows/definitions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      const issues = err?.fieldErrors?.issues;
      const suffix = Array.isArray(issues) && issues.length > 0 ? ` (${issues.join('; ')})` : '';
      return { ok: false, error: `${err?.message || `API returned HTTP ${res.status}.`}${suffix}` };
    }
    const body = (await res.json()) as { version: number; slug: string };
    return { ok: true, version: body.version, slug: body.slug };
  } catch {
    return { ok: false, error: 'Network error while saving custom workflow version.' };
  }
}

export interface WorkflowSimulationView {
  finalStatus: 'SUCCEEDED' | 'WAITING_FOR_APPROVAL';
  steps: Array<{
    nodeId: string;
    nodeType: string;
    label: string;
    status: 'SUCCEEDED' | 'WAITING_FOR_APPROVAL' | 'SKIPPED';
    summary: string;
  }>;
  pendingApproval: { subject: string; approverRole: string } | null;
}

export interface ApprovalRequestView {
  id: string;
  executionId: string | null;
  subject: string;
  approverRole: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  decisionComment: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface WorkflowExecutionSummary {
  id: string;
  workflowSlug: string;
  workflowName: string;
  version: number;
  status: string;
  triggerType: string;
  stepCount: number;
  correlationId: string;
  startedAt: string;
  updatedAt: string;
}

export interface WorkflowExecutionStepDetail {
  id: string;
  nodeId: string;
  nodeType: string;
  nodeLabel: string;
  status: string;
  summary: string;
  executedAt: string;
}

export interface WorkflowExecutionDetail {
  id: string;
  workflowSlug: string;
  workflowName: string;
  versionId: string;
  version: number;
  status: string;
  triggerType: string;
  correlationId: string;
  startedAt: string;
  updatedAt: string;
  canCancel: boolean;
  canReplay: boolean;
  steps: WorkflowExecutionStepDetail[];
  approvals: Array<{
    id: string;
    subject: string;
    approverRole: string;
    status: string;
    decisionComment: string | null;
    decidedAt: string | null;
    createdAt: string;
  }>;
}

export async function fetchWorkflowExecutions(status?: string): Promise<
  { ok: true; data: WorkflowExecutionSummary[] } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/workflows/executions`);
    url.searchParams.set('limit', '25');
    if (status && status !== 'ALL') url.searchParams.set('status', status);
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as { data?: WorkflowExecutionSummary[] };
    return { ok: true, data: Array.isArray(body?.data) ? body.data : [] };
  } catch {
    return { ok: false, error: 'Network error while loading workflow executions.' };
  }
}

export async function fetchWorkflowExecutionDetail(
  id: string,
): Promise<{ ok: true; data: WorkflowExecutionDetail } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/workflows/executions/${encodeURIComponent(id)}`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as WorkflowExecutionDetail };
  } catch {
    return { ok: false, error: 'Network error while loading execution step trace.' };
  }
}

export async function cancelWorkflowExecutionApi(
  id: string,
): Promise<{ ok: true; status: string; cancelledApprovals: number } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(
      `${API_BASE}/workflows/executions/${encodeURIComponent(id)}/cancel`,
      { method: 'POST' },
    );
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as { status: string; cancelledApprovals: number };
    return { ok: true, status: body.status, cancelledApprovals: body.cancelledApprovals };
  } catch {
    return { ok: false, error: 'Network error while cancelling workflow execution.' };
  }
}

export async function replayWorkflowExecutionApi(
  id: string,
): Promise<{ ok: true; id: string; version: number; status: string; stepCount: number } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(
      `${API_BASE}/workflows/executions/${encodeURIComponent(id)}/replay`,
      { method: 'POST' },
    );
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as {
      id: string;
      version: number;
      status: string;
      stepCount: number;
    };
    return { ok: true, ...body };
  } catch {
    return { ok: false, error: 'Network error while replaying workflow execution.' };
  }
}

export async function simulateWorkflowTemplateApi(
  slug: string,
  payload: Record<string, unknown>,
): Promise<{ ok: true; data: WorkflowSimulationView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/workflows/templates/${slug}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as WorkflowSimulationView };
  } catch {
    return { ok: false, error: 'Network error while simulating workflow.' };
  }
}

export async function fetchApprovals(status?: string): Promise<
  { ok: true; data: ApprovalRequestView[] } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/workflows/approvals`);
    if (status) url.searchParams.set('status', status);
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as ApprovalRequestView[] };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach CKMOS API at localhost:4000. Start PostgreSQL and the API to view approvals.',
    };
  }
}

export async function decideApprovalApi(
  id: string,
  decision: 'APPROVED' | 'REJECTED',
  comment?: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/workflows/approvals/${id}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, comment: comment?.trim() || undefined }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while submitting approval decision.' };
  }
}

export async function fetchNotifications(params: {
  unreadOnly?: boolean;
  category?: string;
  cursor?: string | null;
  limit?: number;
}): Promise<{ ok: true; data: NotificationsListResponse } | { ok: false; error: string }> {
  try {
    const url = new URL(`${API_BASE}/notifications`);
    if (params.unreadOnly) url.searchParams.set('unreadOnly', 'true');
    if (params.category) url.searchParams.set('category', params.category);
    if (params.cursor) url.searchParams.set('cursor', params.cursor);
    url.searchParams.set('limit', String(params.limit ?? 25));
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as NotificationsListResponse };
  } catch {
    return {
      ok: false,
      error:
        'Could not reach CKMOS API at localhost:4000. Start PostgreSQL and the API to view notifications.',
    };
  }
}

export async function createNotificationApi(payload: {
  recipientRole: string;
  category: NotificationCategory;
  title: string;
  body: string;
}): Promise<{ ok: true; data: NotificationDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/notifications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as NotificationDto };
  } catch {
    return { ok: false, error: 'Network error while publishing notice.' };
  }
}

export async function markNotificationReadApi(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/notifications/${id}/read`, { method: 'POST' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while updating notification.' };
  }
}

export async function markAllNotificationsReadApi(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/notifications/read-all`, { method: 'POST' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while clearing notifications.' };
  }
}

export interface AssistantQueryResponseView {
  answer: string;
  citations: Array<{ chunk_id: string; source_id: string; title: string }>;
  grounded: boolean;
  mode: string;
}

export async function queryAssistantApi(
  question: string,
): Promise<{ ok: true; data: AssistantQueryResponseView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/assistant/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as AssistantQueryResponseView };
  } catch {
    return {
      ok: false,
      error: 'Could not reach CKMOS API / AI service. Verify both servers are running.',
    };
  }
}

export interface KnowledgeSourceView {
  id: string;
  title: string;
  category: string;
  confidentiality: string;
  allowedRoles: string[];
  chunkCount: number;
  createdAt: string;
}

export async function fetchKnowledgeSources(): Promise<
  { ok: true; data: KnowledgeSourceView[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/assistant/sources`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as KnowledgeSourceView[] };
  } catch {
    return { ok: false, error: 'Could not load knowledge sources.' };
  }
}

export async function ingestKnowledgeSourceApi(payload: {
  title: string;
  category: string;
  confidentiality: string;
  allowedRoles: string[];
  content: string;
}): Promise<{ ok: true; data: KnowledgeSourceView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/assistant/sources`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as KnowledgeSourceView };
  } catch {
    return { ok: false, error: 'Network error while indexing knowledge source.' };
  }
}

export async function deleteKnowledgeSourceApi(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/assistant/sources/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while deleting knowledge source.' };
  }
}

export type AdmissionStatusView =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'DOCUMENTS_PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'ENROLLED';

export interface AdmissionApplicationView {
  id: string;
  applicationNo: string;
  applicantName: string;
  applicantEmail: string;
  departmentCode: string;
  programmeCode: string;
  status: AdmissionStatusView;
  submittedDocs: string[];
  missingDocs: string[];
  reviewerNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

export async function fetchAdmissionApplications(status?: string): Promise<
  | { ok: true; data: { requiredDocuments: string[]; data: AdmissionApplicationView[] } }
  | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/admissions/applications`);
    if (status) url.searchParams.set('status', status);
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return {
      ok: true,
      data: (await res.json()) as { requiredDocuments: string[]; data: AdmissionApplicationView[] },
    };
  } catch {
    return { ok: false, error: 'Could not reach CKMOS API to load admission applications.' };
  }
}

export async function submitAdmissionApplicationApi(payload: {
  applicantName: string;
  applicantEmail: string;
  departmentCode: string;
  programmeCode: string;
  submittedDocs: string[];
}): Promise<{ ok: true; data: AdmissionApplicationView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/admissions/applications`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as AdmissionApplicationView };
  } catch {
    return { ok: false, error: 'Network error while submitting admission application.' };
  }
}

export async function transitionAdmissionStatusApi(
  id: string,
  status: AdmissionStatusView,
  reviewerNote?: string,
): Promise<{ ok: true; data: AdmissionApplicationView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(
      `${API_BASE}/admissions/applications/${encodeURIComponent(id)}/transition`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, reviewerNote: reviewerNote?.trim() || undefined }),
      },
    );
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as AdmissionApplicationView };
  } catch {
    return { ok: false, error: 'Network error while updating application status.' };
  }
}

export interface ConcessionRowView {
  id: string;
  invoiceId: string;
  studentId: string;
  reason: string;
  amountPaise: string;
  currency: string;
  status: string;
  createdAt: string;
}

export interface RefundRowView {
  id: string;
  invoiceId: string;
  studentId: string;
  reason: string;
  amountPaise: string;
  currency: string;
  status: string;
  approvedAt: string | null;
  createdAt: string;
}

export interface ReconciliationBatchView {
  id: string;
  batchCode: string;
  windowStart: string;
  windowEnd: string;
  expectedPaise: string;
  settledPaise: string;
  variancePaise: string;
  status: string;
  paymentCount: number;
  currency: string;
  createdAt: string;
}

export async function fetchConcessions(): Promise<
  { ok: true; data: ConcessionRowView[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/finance/concessions`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as ConcessionRowView[] };
  } catch {
    return { ok: false, error: 'Could not load concessions.' };
  }
}

export async function createConcessionApi(payload: {
  invoiceId: string;
  amountPaise: string;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/finance/concessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while applying concession.' };
  }
}

export async function fetchRefunds(): Promise<
  { ok: true; data: RefundRowView[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/finance/refunds`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as RefundRowView[] };
  } catch {
    return { ok: false, error: 'Could not load refunds.' };
  }
}

export async function requestRefundApi(payload: {
  invoiceId: string;
  amountPaise: string;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/finance/refunds`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while requesting refund.' };
  }
}

export async function approveRefundApi(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/finance/refunds/${encodeURIComponent(id)}/approve`, {
      method: 'POST',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while approving refund.' };
  }
}

export async function fetchReconciliations(): Promise<
  { ok: true; data: ReconciliationBatchView[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/finance/reconciliations`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as ReconciliationBatchView[] };
  } catch {
    return { ok: false, error: 'Could not load reconciliation batches.' };
  }
}

export async function createReconciliationApi(payload: {
  batchCode: string;
  windowStart: string;
  windowEnd: string;
  settledPaise: string;
}): Promise<{ ok: true; data: ReconciliationBatchView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/finance/reconciliations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as ReconciliationBatchView };
  } catch {
    return { ok: false, error: 'Network error while creating reconciliation batch.' };
  }
}

export interface FacultyAssignmentView {
  id: string;
  staffId: string;
  staffName: string;
  employeeCode: string;
  departmentCode: string;
  courseOfferingId: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
  createdAt: string;
}

export async function fetchFacultyAssignments(): Promise<
  { ok: true; data: FacultyAssignmentView[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/assignments`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as FacultyAssignmentView[] };
  } catch {
    return { ok: false, error: 'Could not load faculty subject assignments.' };
  }
}

export async function createFacultyAssignmentApi(payload: {
  staffId: string;
  courseOfferingId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/assignments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while assigning subject.' };
  }
}

export interface PublishedStudentResultView {
  examId: string;
  title: string;
  examDate: string;
  courseCode: string;
  courseTitle: string;
  maxMarks: number;
  marksObtained: number;
  letterGrade: string;
  gradePoint: number;
  publishedAt: string | null;
}

export async function fetchStudentResults(
  studentId?: string,
): Promise<{ ok: true; data: PublishedStudentResultView[] } | { ok: false; error: string }> {
  try {
    const url = new URL(`${API_BASE}/examinations/my-results`);
    if (studentId) url.searchParams.set('studentId', studentId);
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as PublishedStudentResultView[] };
  } catch {
    return { ok: false, error: 'Could not load published exam results.' };
  }
}

export async function removeFacultyAssignmentApi(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/assignments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while removing assignment.' };
  }
}

export interface OcrComparisonFieldView {
  field_name: string;
  extracted_value: string;
  submitted_value: string | null;
  confidence: number;
  mismatch: boolean;
  needs_manual_review: boolean;
  review_reason: string | null;
}

export interface OcrReviewResponseView {
  document_id: string;
  decision: string;
  has_flags: boolean;
  auto_rejected: boolean;
  fields: OcrComparisonFieldView[];
}

export async function runOcrReviewApi(payload: {
  documentId: string;
  extractedFields: Record<string, { value: string; confidence: number }>;
  submittedForm: Record<string, string>;
  confidenceThreshold: number;
}): Promise<{ ok: true; data: OcrReviewResponseView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/documents/ocr-review`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as OcrReviewResponseView };
  } catch {
    return {
      ok: false,
      error: 'Could not reach CKMOS API / AI service for OCR review.',
    };
  }
}

export interface DocumentMetaView {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  classification: string;
  scanStatus: string;
  createdAt: string;
}

export async function fetchDocuments(): Promise<
  { ok: true; data: PaginatedResponse<DocumentMetaView> } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/documents?limit=25`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as PaginatedResponse<DocumentMetaView> };
  } catch {
    return { ok: false, error: 'Could not load document metadata.' };
  }
}

export async function verifyDocumentSignatureApi(
  documentId: string,
  headerBase64: string,
): Promise<
  | {
      ok: true;
      data: {
        documentId: string;
        fileName: string;
        declaredMime: string;
        detectedMime: string | null;
        safe: boolean;
        scanStatus: 'CLEAN' | 'QUARANTINED';
        flags: string[];
      };
    }
  | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(
      `${API_BASE}/documents/${encodeURIComponent(documentId)}/verify-signature`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ headerBase64 }),
      },
    );
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, error: 'Network error while verifying document signature.' };
  }
}

export async function requestUploadUrlApi(payload: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  classification: string;
  checksumSha256?: string;
}): Promise<
  | { ok: true; data: { documentId: string; uploadUrl: string; storageKey: string; expiresInSec: number } }
  | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/documents/upload-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return {
      ok: true,
      data: (await res.json()) as {
        documentId: string;
        uploadUrl: string;
        storageKey: string;
        expiresInSec: number;
      },
    };
  } catch {
    return { ok: false, error: 'Network error while requesting upload URL.' };
  }
}

export async function fetchDownloadUrlApi(
  documentId: string,
): Promise<{ ok: true; downloadUrl: string; expiresInSec: number } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/documents/${documentId}/download-url`, {
      cache: 'no-store',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as { downloadUrl: string; expiresInSec: number };
    return { ok: true, downloadUrl: body.downloadUrl, expiresInSec: body.expiresInSec };
  } catch {
    return { ok: false, error: 'Network error while requesting download URL.' };
  }
}

export async function fetchDepartments(): Promise<
  { ok: true; data: DepartmentDto[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/academics/departments`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    return { ok: true, data: (await res.json()) as DepartmentDto[] };
  } catch {
    return { ok: false, error: 'Could not load departments.' };
  }
}

export async function fetchStaff(params: {
  search?: string;
  department?: string;
  cursor?: string | null;
  limit?: number;
}): Promise<
  { ok: true; data: PaginatedResponse<StaffProfileDto> } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/staff`);
    if (params.search) url.searchParams.set('search', params.search);
    if (params.department) url.searchParams.set('department', params.department);
    if (params.cursor) url.searchParams.set('cursor', params.cursor);
    url.searchParams.set('limit', String(params.limit ?? 30));
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as PaginatedResponse<StaffProfileDto> };
  } catch {
    return {
      ok: false,
      error: 'Could not reach CKMOS API to load faculty directory.',
    };
  }
}

export async function createStudentApi(payload: {
  registrationNumber?: string;
  fullName: string;
  email: string;
  departmentId: string;
  programmeId: string;
  semester: number;
}): Promise<{ ok: true; data: StudentSummaryDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as StudentSummaryDto };
  } catch {
    return { ok: false, error: 'Network error while creating student.' };
  }
}

export interface PromotionPreviewItem {
  studentId: string;
  registrationNumber: string;
  fullName: string;
  departmentCode: string;
  programmeCode: string;
  currentSemester: number;
  nextSemester: number;
  currentStatus: string;
  nextStatus: string;
  action: 'PROMOTE' | 'GRADUATE' | 'SKIP';
  reason: string;
}

export interface BulkPromotionResult {
  dryRun: boolean;
  totalEvaluated: number;
  promotedCount: number;
  graduatedCount: number;
  skippedCount: number;
  preview: PromotionPreviewItem[];
  hasMorePreview: boolean;
}

export async function promoteStudentsApi(payload: {
  departmentId?: string;
  programmeId?: string;
  currentSemester?: number;
  dryRun: boolean;
}): Promise<{ ok: true; data: BulkPromotionResult } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/students/promote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as BulkPromotionResult };
  } catch {
    return { ok: false, error: 'Network error while running batch promotion.' };
  }
}

export async function updateStudentApi(
  id: string,
  payload: {
    fullName?: string;
    email?: string;
    departmentId?: string;
    programmeId?: string;
    semester?: number;
    status?: 'ACTIVE' | 'GRADUATED' | 'SUSPENDED' | 'ARCHIVED';
  },
): Promise<{ ok: true; data: StudentSummaryDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/students/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as StudentSummaryDto };
  } catch {
    return { ok: false, error: 'Network error while updating student.' };
  }
}

export async function deleteStudentApi(id: string): Promise<
  | {
      ok: true;
      data: {
        id: string;
        registrationNumber: string;
        fullName: string;
        deleted: true;
        revokedIdCards: number;
      };
    }
  | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/students/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, error: 'Network error while deleting student.' };
  }
}

export async function fetchProgrammes(): Promise<
  { ok: true; data: ProgrammeDto[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/academics/programmes`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    return { ok: true, data: (await res.json()) as ProgrammeDto[] };
  } catch {
    return { ok: false, error: 'Network error while loading programmes.' };
  }
}

export async function createStaffApi(payload: {
  employeeCode?: string;
  fullName: string;
  email: string;
  departmentId: string;
  designation: string;
}): Promise<{ ok: true; data: StaffProfileDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/staff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as StaffProfileDto };
  } catch {
    return { ok: false, error: 'Network error while adding faculty member.' };
  }
}

export async function updateStaffApi(
  id: string,
  payload: {
    fullName?: string;
    email?: string;
    departmentId?: string;
    designation?: string;
    isActive?: boolean;
  },
): Promise<{ ok: true; data: StaffProfileDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as StaffProfileDto };
  } catch {
    return { ok: false, error: 'Network error while updating faculty member.' };
  }
}

export async function deleteStaffApi(id: string): Promise<
  | {
      ok: true;
      data: {
        id: string;
        employeeCode: string;
        fullName: string;
        deleted: true;
        revokedIdCards: number;
      };
    }
  | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, error: 'Network error while deleting faculty member.' };
  }
}

export async function fetchTimetable(): Promise<
  { ok: true; data: TimetableSlotDto[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/timetable`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    return { ok: true, data: (await res.json()) as TimetableSlotDto[] };
  } catch {
    return { ok: false, error: 'Could not load weekly timetable.' };
  }
}

export async function createTimetableSlotApi(payload: {
  courseOfferingId: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: string;
  facultyName: string;
}): Promise<{ ok: true; data: TimetableSlotDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/timetable`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as TimetableSlotDto };
  } catch {
    return { ok: false, error: 'Network error while scheduling timetable slot.' };
  }
}

export async function deleteTimetableSlotApi(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/timetable/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while removing timetable slot.' };
  }
}

export interface AutoTimetableResult {
  dryRun: boolean;
  replaceExisting: boolean;
  generated: Array<{
    courseOfferingId: string;
    courseCode: string;
    courseTitle: string;
    sectionCode: string;
    departmentCode: string;
    dayOfWeek: number;
    startTime: string;
    endTime: string;
    room: string;
    facultyName: string;
  }>;
  unplaced: Array<{
    courseOfferingId: string;
    courseCode: string;
    sectionCode: string;
    facultyName: string;
    sessionNumber: number;
    reason: string;
  }>;
  periods: Array<{ startTime: string; endTime: string }>;
  stats: {
    offeringsConsidered: number;
    requestedSessions: number;
    placedSessions: number;
    unplacedSessions: number;
    conflictFree: boolean;
  };
}

export async function autoGenerateTimetableApi(payload: {
  rooms: string[];
  days: number[];
  sessionsPerCourse: number;
  startHour: number;
  endHour: number;
  slotMinutes: number;
  lunchHour: number | null;
  departmentCode?: string;
  replaceExisting: boolean;
  dryRun: boolean;
}): Promise<{ ok: true; data: AutoTimetableResult } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/timetable/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as AutoTimetableResult };
  } catch {
    return { ok: false, error: 'Network error while auto-generating timetable.' };
  }
}

export async function fetchLeaveRequests(): Promise<
  { ok: true; data: LeaveRequestDto[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/leave-requests`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    return { ok: true, data: (await res.json()) as LeaveRequestDto[] };
  } catch {
    return { ok: false, error: 'Could not load leave requests.' };
  }
}

export async function createLeaveRequestApi(payload: {
  staffId: string;
  startDate: string;
  endDate: string;
  reason: string;
}): Promise<{ ok: true; data: LeaveRequestDto } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/staff/leave-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as LeaveRequestDto };
  } catch {
    return { ok: false, error: 'Network error while submitting leave request.' };
  }
}

export interface GrievanceTicketView {
  id: string;
  ticketNo: string;
  category: 'ACADEMIC' | 'EXAM' | 'FINANCE' | 'HOSTEL' | 'TRANSPORT' | 'IT' | 'GENERAL';
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  subject: string;
  description: string;
  status: 'OPEN' | 'IN_REVIEW' | 'ESCALATED' | 'RESOLVED' | 'CLOSED';
  departmentCode: string | null;
  createdByEmail: string;
  createdByName: string;
  createdByRole: string;
  assignedToRole: string;
  resolutionNote: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function fetchGrievances(params?: {
  status?: string;
  category?: string;
}): Promise<{ ok: true; data: GrievanceTicketView[]; scope: string } | { ok: false; error: string }> {
  try {
    const url = new URL(`${API_BASE}/grievances`);
    if (params?.status && params.status !== 'ALL') url.searchParams.set('status', params.status);
    if (params?.category && params.category !== 'ALL') url.searchParams.set('category', params.category);
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as { data?: GrievanceTicketView[]; scope?: string };
    return { ok: true, data: body.data ?? [], scope: body.scope ?? 'unknown' };
  } catch {
    return { ok: false, error: 'Network error while loading grievance tickets.' };
  }
}

export async function createGrievanceApi(payload: {
  category: GrievanceTicketView['category'];
  priority: GrievanceTicketView['priority'];
  subject: string;
  description: string;
  departmentCode?: string;
}): Promise<{ ok: true; data: GrievanceTicketView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/grievances`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as GrievanceTicketView };
  } catch {
    return { ok: false, error: 'Network error while submitting grievance ticket.' };
  }
}

export async function transitionGrievanceApi(
  id: string,
  payload: { status: GrievanceTicketView['status']; resolutionNote?: string },
): Promise<{ ok: true; data: GrievanceTicketView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/grievances/${encodeURIComponent(id)}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as GrievanceTicketView };
  } catch {
    return { ok: false, error: 'Network error while updating ticket status.' };
  }
}

export interface LibraryBookView {
  id: string;
  isbn: string;
  title: string;
  author: string;
  category: string;
  shelfCode: string | null;
  totalCopies: number;
  availableCopies: number;
  createdAt: string;
}

export interface LibraryLoanView {
  id: string;
  bookId: string;
  bookTitle: string;
  bookIsbn: string;
  borrowerEmail: string;
  borrowerName: string;
  borrowerRef: string | null;
  status: 'ISSUED' | 'RETURNED';
  issuedAt: string;
  dueDate: string;
  returnedAt: string | null;
  overdueDays: number;
  finePaise: string;
  displayFine: string;
}

export async function fetchLibraryBooks(q?: string): Promise<
  { ok: true; data: LibraryBookView[] } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/library/books`);
    if (q?.trim()) url.searchParams.set('q', q.trim());
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    const body = (await res.json()) as { data?: LibraryBookView[] };
    return { ok: true, data: body.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading library catalog.' };
  }
}

export async function fetchLibraryLoans(status?: string): Promise<
  { ok: true; data: LibraryLoanView[] } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/library/loans`);
    if (status && status !== 'ALL') url.searchParams.set('status', status);
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    const body = (await res.json()) as { data?: LibraryLoanView[] };
    return { ok: true, data: body.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading library loans.' };
  }
}

export async function addLibraryBookApi(payload: {
  isbn: string;
  title: string;
  author: string;
  category?: string;
  shelfCode?: string;
  totalCopies: number;
}): Promise<{ ok: true; data: LibraryBookView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/library/books`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as LibraryBookView };
  } catch {
    return { ok: false, error: 'Network error while adding book.' };
  }
}

export async function issueLibraryLoanApi(payload: {
  bookId: string;
  borrowerEmail: string;
  borrowerName: string;
  borrowerRef?: string;
}): Promise<{ ok: true; data: LibraryLoanView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/library/loans/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as LibraryLoanView };
  } catch {
    return { ok: false, error: 'Network error while issuing book.' };
  }
}

export async function returnLibraryLoanApi(
  id: string,
): Promise<{ ok: true; data: LibraryLoanView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/library/loans/${encodeURIComponent(id)}/return`, {
      method: 'POST',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as LibraryLoanView };
  } catch {
    return { ok: false, error: 'Network error while returning book.' };
  }
}

export interface HostelRoomView {
  id: string;
  blockName: string;
  roomNumber: string;
  roomType: string;
  capacity: number;
  occupiedCount: number;
  monthlyFeePaise: string;
  displayMonthlyFee: string;
}

export interface HostelAllocationView {
  id: string;
  roomId: string;
  blockName: string;
  roomNumber: string;
  studentEmail: string;
  studentName: string;
  status: string;
  allocatedAt: string;
}

export interface TransportRouteView {
  id: string;
  routeCode: string;
  name: string;
  vehicleNo: string | null;
  driverName: string | null;
  stops: string[];
  capacity: number;
  passCount: number;
  termFarePaise: string;
  displayTermFare: string;
}

export interface TransportPassView {
  id: string;
  passNo: string;
  routeId: string;
  routeCode: string;
  routeName: string;
  studentEmail: string;
  studentName: string;
  boardingStop: string;
  status: string;
  issuedAt: string;
}

export async function fetchCampusSnapshot(): Promise<{
  ok: true;
  rooms: HostelRoomView[];
  allocations: HostelAllocationView[];
  routes: TransportRouteView[];
  passes: TransportPassView[];
} | { ok: false; error: string }> {
  try {
    const [r, a, rt, p] = await Promise.all([
      apiFetch(`${API_BASE}/campus/hostel/rooms`, { cache: 'no-store' }),
      apiFetch(`${API_BASE}/campus/hostel/allocations`, { cache: 'no-store' }),
      apiFetch(`${API_BASE}/campus/transport/routes`, { cache: 'no-store' }),
      apiFetch(`${API_BASE}/campus/transport/passes`, { cache: 'no-store' }),
    ]);
    if (!r.ok || !rt.ok) return { ok: false, error: 'Failed to load hostel/transport data.' };
    const [rB, aB, rtB, pB] = await Promise.all([r.json(), a.json(), rt.json(), p.json()]);
    return {
      ok: true,
      rooms: rB.data ?? [],
      allocations: aB.data ?? [],
      routes: rtB.data ?? [],
      passes: pB.data ?? [],
    };
  } catch {
    return { ok: false, error: 'Network error while loading hostel and transport records.' };
  }
}

export async function postCampusJson(path: string, payload: Record<string, unknown>) {
  try {
    const res = await apiFetch(`${API_BASE}/campus/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false as const, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true as const, data: await res.json() };
  } catch {
    return { ok: false as const, error: 'Network error while saving campus record.' };
  }
}

export interface PayrollRunView {
  id: string;
  periodMonth: string;
  status: string;
  staffCount: number;
  totalNetPaise: string;
  displayTotalNet: string;
  approvedAt: string | null;
  createdAt: string;
}

export interface PayrollSlipView {
  id: string;
  runId: string;
  employeeCode: string;
  employeeName: string;
  employeeEmail: string;
  designation: string;
  periodMonth: string;
  status: string;
  displayBasic: string;
  displayAllowances: string;
  displayDeductions: string;
  displayNet: string;
}

export async function fetchPayrollRuns(): Promise<{ ok: true; data: PayrollRunView[] } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/hr/runs`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    const body = (await res.json()) as { data?: PayrollRunView[] };
    return { ok: true, data: body.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading payroll runs.' };
  }
}

export async function fetchPayrollSlips(periodMonth?: string): Promise<{ ok: true; data: PayrollSlipView[] } | { ok: false; error: string }> {
  try {
    const url = new URL(`${API_BASE}/hr/slips`);
    if (periodMonth?.trim()) url.searchParams.set('periodMonth', periodMonth.trim());
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    const body = (await res.json()) as { data?: PayrollSlipView[] };
    return { ok: true, data: body.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading payslips.' };
  }
}

export async function postHrJson(path: string, payload: Record<string, unknown>) {
  try {
    const res = await apiFetch(`${API_BASE}/hr/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false as const, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true as const, data: await res.json() };
  } catch {
    return { ok: false as const, error: 'Network error while updating payroll.' };
  }
}

export interface CampusView {
  id: string;
  code: string;
  name: string;
}

export interface DepartmentAdminView {
  id: string;
  code: string;
  name: string;
  campusId: string;
  campusCode: string;
  campusName: string;
  studentCount: number;
  staffCount: number;
  programmeCount: number;
  hod: { displayName: string; email: string } | null;
}

export interface HodAdminView {
  userId: string;
  staffId: string | null;
  employeeCode: string | null;
  displayName: string;
  email: string;
  designation: string;
  departmentId: string;
  departmentCode: string;
  departmentName: string;
}

export interface DegreeAdminView {
  id: string;
  code: string;
  name: string;
  durationYrs: number;
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  studentCount: number;
  courseCount: number;
}

export async function fetchDegrees(): Promise<
  { ok: true; data: DegreeAdminView[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/institution/degrees`, { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as { data?: DegreeAdminView[] };
    return { ok: true, data: body.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading degrees.' };
  }
}

export async function deleteDepartmentApi(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/institution/departments/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while deleting department.' };
  }
}

export async function unassignHodApi(
  userId: string,
  departmentId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(
      `${API_BASE}/institution/hods/${encodeURIComponent(userId)}/${encodeURIComponent(departmentId)}`,
      { method: 'DELETE' },
    );
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while unassigning HOD.' };
  }
}

export async function updateDepartmentApi(
  id: string,
  payload: { name?: string; campusId?: string },
): Promise<{ ok: true; data: { id: string; code: string; name: string } } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/institution/departments/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, error: 'Network error while updating department.' };
  }
}

export async function updateDegreeApi(
  id: string,
  payload: { name?: string; departmentId?: string; durationYrs?: number },
): Promise<{ ok: true; data: { id: string; code: string; name: string; durationYrs: number } } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/institution/degrees/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, error: 'Network error while updating degree.' };
  }
}

export async function updateCourseApi(
  id: string,
  payload: { title?: string; credits?: number; semester?: number },
): Promise<
  | { ok: true; data: { id: string; code: string; title: string; credits: number; semester: number } }
  | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/institution/courses/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: await res.json() };
  } catch {
    return { ok: false, error: 'Network error while updating course.' };
  }
}

export async function deleteDegreeApi(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/institution/degrees/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while deleting degree.' };
  }
}

export interface CourseAdminView {
  id: string;
  code: string;
  title: string;
  credits: number;
  semester: number;
  programmeId: string;
  programmeCode: string;
  departmentCode: string;
  offeringCount: number;
}

export async function fetchCourses(): Promise<
  { ok: true; data: CourseAdminView[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/institution/courses`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    const body = (await res.json()) as { data?: CourseAdminView[] };
    return { ok: true, data: body.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading courses.' };
  }
}

export async function deleteCourseApi(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/institution/courses/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Network error while deleting course.' };
  }
}

export interface IdCardView {
  id: string;
  cardNumber: string;
  holderType: 'STUDENT' | 'FACULTY' | 'HOD' | 'ADMIN';
  holderId: string;
  holderCode: string;
  holderName: string;
  holderEmail: string;
  departmentCode: string;
  designationOrProgramme: string;
  status: 'ACTIVE' | 'REPLACED' | 'REVOKED';
  issuedAt: string;
  validUntil: string;
}

export async function fetchInstitutionOverview(): Promise<
  | { ok: true; campuses: CampusView[]; departments: DepartmentAdminView[]; hods: HodAdminView[] }
  | { ok: false; error: string }
> {
  try {
    const [cRes, dRes, hRes] = await Promise.all([
      apiFetch(`${API_BASE}/institution/campuses`, { cache: 'no-store' }),
      apiFetch(`${API_BASE}/institution/departments`, { cache: 'no-store' }),
      apiFetch(`${API_BASE}/institution/hods`, { cache: 'no-store' }),
    ]);
    if (!dRes.ok) {
      const err = await dRes.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${dRes.status}.` };
    }
    const [cB, dB, hB] = await Promise.all([
      cRes.ok ? cRes.json() : { data: [] },
      dRes.json(),
      hRes.ok ? hRes.json() : { data: [] },
    ]);
    return { ok: true, campuses: cB.data ?? [], departments: dB.data ?? [], hods: hB.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading departments and HODs.' };
  }
}

export async function postInstitutionJson(path: string, payload: Record<string, unknown>) {
  try {
    const res = await apiFetch(`${API_BASE}/institution/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false as const, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true as const, data: await res.json() };
  } catch {
    return { ok: false as const, error: 'Network error while saving institution record.' };
  }
}

export interface UnpublishedIdCardsSummary {
  students: number;
  faculty: number;
  hods: number;
  total: number;
  departments: Array<{
    code: string;
    name: string;
    students: number;
    faculty: number;
    hods: number;
    total: number;
  }>;
}

export interface BulkPublishIdCardsResult {
  dryRun: boolean;
  holderType: 'ALL' | 'STUDENT' | 'FACULTY' | 'HOD';
  departmentCode: string;
  publishedCount: number;
  eligibleCount: number;
  byRole: {
    students: number;
    faculty: number;
    hods: number;
  };
  sampleHolders: Array<{
    holderType: 'STUDENT' | 'FACULTY' | 'HOD' | 'ADMIN';
    holderCode: string;
    holderName: string;
    departmentCode: string;
    designationOrProgramme: string;
  }>;
  sampleCards: IdCardView[];
  remainingUnpublished: number;
}

export async function fetchIdCards(params?: {
  holderType?: string;
  status?: string;
  q?: string;
}): Promise<
  | { ok: true; institutionName: string; data: IdCardView[]; totalCount: number; scope: string }
  | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/id-cards`);
    if (params?.holderType && params.holderType !== 'ALL') url.searchParams.set('holderType', params.holderType);
    if (params?.status && params.status !== 'ALL') url.searchParams.set('status', params.status);
    if (params?.q?.trim()) url.searchParams.set('q', params.q.trim());
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as {
      institutionName?: string;
      data?: IdCardView[];
      totalCount?: number;
      scope?: string;
    };
    const data = body.data ?? [];
    return {
      ok: true,
      institutionName: body.institutionName ?? 'CKMOS University',
      data,
      totalCount: body.totalCount ?? data.length,
      scope: body.scope ?? 'unknown',
    };
  } catch {
    return { ok: false, error: 'Network error while loading ID cards.' };
  }
}

export async function fetchUnpublishedIdCardsSummary(
  departmentCode?: string,
): Promise<{ ok: true; data: UnpublishedIdCardsSummary } | { ok: false; error: string }> {
  try {
    const url = new URL(`${API_BASE}/id-cards/unpublished-summary`);
    if (departmentCode && departmentCode !== 'ALL') {
      url.searchParams.set('departmentCode', departmentCode);
    }
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as UnpublishedIdCardsSummary };
  } catch {
    return { ok: false, error: 'Network error while loading unpublished ID card counts.' };
  }
}

export async function bulkPublishIdCardsApi(payload: {
  holderType: 'ALL' | 'STUDENT' | 'FACULTY' | 'HOD';
  departmentCode?: string;
  dryRun?: boolean;
}): Promise<{ ok: true; data: BulkPublishIdCardsResult } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/id-cards/bulk-publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as BulkPublishIdCardsResult };
  } catch {
    return { ok: false, error: 'Network error while bulk publishing ID cards.' };
  }
}

export async function issueIdCardApi(payload: {
  holderType: 'STUDENT' | 'FACULTY' | 'HOD';
  holderId: string;
}): Promise<{ ok: true; data: IdCardView } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/id-cards/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true, data: (await res.json()) as IdCardView };
  } catch {
    return { ok: false, error: 'Network error while issuing ID card.' };
  }
}

export async function revokeIdCardApi(
  id: string,
): Promise<{ ok: true; status: string } | { ok: false; error: string }> {
  try {
    const res = await apiFetch(`${API_BASE}/id-cards/${encodeURIComponent(id)}/revoke`, {
      method: 'POST',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    const body = (await res.json()) as { status: string };
    return { ok: true, status: body.status };
  } catch {
    return { ok: false, error: 'Network error while revoking ID card.' };
  }
}

export interface PlacementDriveView {
  id: string;
  driveCode: string;
  companyName: string;
  roleTitle: string;
  location: string;
  packagePaise: string;
  displayPackage: string;
  eligibleDepts: string[];
  driveDate: string;
  status: string;
}

export interface PlacementApplicationView {
  id: string;
  driveId: string;
  driveCode: string;
  companyName: string;
  roleTitle: string;
  studentEmail: string;
  studentName: string;
  department: string | null;
  status: 'APPLIED' | 'SHORTLISTED' | 'OFFERED' | 'REJECTED' | 'ACCEPTED';
  offerPaise: string | null;
  displayOffer: string | null;
  appliedAt: string;
}

export async function fetchPlacementsSnapshot(): Promise<
  | { ok: true; drives: PlacementDriveView[]; applications: PlacementApplicationView[] }
  | { ok: false; error: string }
> {
  try {
    const [dRes, aRes] = await Promise.all([
      apiFetch(`${API_BASE}/placements/drives`, { cache: 'no-store' }),
      apiFetch(`${API_BASE}/placements/applications`, { cache: 'no-store' }),
    ]);
    if (!dRes.ok) return { ok: false, error: `API returned HTTP ${dRes.status}.` };
    const [dB, aB] = await Promise.all([dRes.json(), aRes.json()]);
    return { ok: true, drives: dB.data ?? [], applications: aB.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading placement drives.' };
  }
}

export async function postPlacementsJson(path: string, payload: Record<string, unknown>) {
  try {
    const res = await apiFetch(`${API_BASE}/placements/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false as const, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true as const, data: await res.json() };
  } catch {
    return { ok: false as const, error: 'Network error while updating placements.' };
  }
}

export interface CampusEventView {
  id: string;
  title: string;
  description: string | null;
  eventType: 'HOLIDAY' | 'EXAM' | 'SEMINAR' | 'FEST' | 'DEADLINE' | 'MEETING';
  departmentCode: string | null;
  location: string;
  startDate: string;
  endDate: string;
  capacity: number | null;
  status: string;
  rsvpCount: number;
  myRsvp: boolean;
}

export async function fetchEvents(type?: string): Promise<
  { ok: true; data: CampusEventView[] } | { ok: false; error: string }
> {
  try {
    const url = new URL(`${API_BASE}/events`);
    if (type && type !== 'ALL') url.searchParams.set('type', type);
    const res = await apiFetch(url.toString(), { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    const body = (await res.json()) as { data?: CampusEventView[] };
    return { ok: true, data: body.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading calendar events.' };
  }
}

export async function postEventJson(path: string, payload: Record<string, unknown>, method: 'POST' | 'DELETE' = 'POST') {
  try {
    const res = await apiFetch(`${API_BASE}/events${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(method === 'POST' ? { body: JSON.stringify(payload) } : {}),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false as const, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true as const, data: await res.json() };
  } catch {
    return { ok: false as const, error: 'Network error while updating calendar.' };
  }
}

export interface AssignmentView {
  id: string;
  courseOfferingId: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
  title: string;
  instructions: string;
  dueDate: string;
  maxMarks: number;
  createdByName: string;
  submissionCount: number;
}

export interface AssignmentSubmissionView {
  id: string;
  assignmentId: string;
  studentEmail: string;
  studentName: string;
  content: string;
  attachmentUrl: string | null;
  status: 'SUBMITTED' | 'LATE' | 'GRADED';
  marksAwarded: number | null;
  feedback: string | null;
  submittedAt: string;
}

export async function fetchAssignments(): Promise<
  { ok: true; data: AssignmentView[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/assignments`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    const body = (await res.json()) as { data?: AssignmentView[] };
    return { ok: true, data: body.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading assignments.' };
  }
}

export async function fetchAssignmentSubmissions(id: string): Promise<
  { ok: true; data: AssignmentSubmissionView[] } | { ok: false; error: string }
> {
  try {
    const res = await apiFetch(`${API_BASE}/assignments/${encodeURIComponent(id)}/submissions`, { cache: 'no-store' });
    if (!res.ok) return { ok: false, error: `API returned HTTP ${res.status}.` };
    const body = (await res.json()) as { data?: AssignmentSubmissionView[] };
    return { ok: true, data: body.data ?? [] };
  } catch {
    return { ok: false, error: 'Network error while loading submissions.' };
  }
}

export async function postAssignmentJson(path: string, payload: Record<string, unknown>) {
  try {
    const res = await apiFetch(`${API_BASE}/assignments${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => null);
      return { ok: false as const, error: err?.message || `API returned HTTP ${res.status}.` };
    }
    return { ok: true as const, data: await res.json() };
  } catch {
    return { ok: false as const, error: 'Network error while updating assignment.' };
  }
}
