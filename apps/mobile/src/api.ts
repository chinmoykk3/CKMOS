import type { MobilePortal, MobileSession } from './storage';

export interface ApiResult<T> {
  ok: true;
  data: T;
}

export interface ApiError {
  ok: false;
  error: string;
  status?: number;
}

export interface StudentProfile {
  id: string;
  registrationNumber: string;
  fullName: string;
  email: string;
  departmentCode: string;
  programmeCode: string;
  semester: number;
  attendancePercent: number | null;
}

export interface FeeInvoice {
  id: string;
  invoiceNo: string;
  feeHeadCode: string;
  dueDate: string;
  status: string;
  amountPaise: string;
  balancePaise: string;
  currency: string;
  displayAmount: string;
  displayBalance: string;
}

export interface PublishedResult {
  examId: string;
  title: string;
  examDate: string;
  courseCode: string;
  courseTitle: string;
  maxMarks: number;
  marksObtained: number;
  letterGrade: string;
  gradePoint: number;
}

export interface AssignmentRow {
  id: string;
  staffName: string;
  departmentCode: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
}

export interface AttendanceSessionRow {
  id: string;
  courseOfferingId: string;
  sessionDate: string;
  slotNumber: number;
  totalCount: number;
  presentCount: number;
  attendancePercent: number;
}

export interface ApprovalRow {
  id: string;
  subject: string;
  approverRole: string;
  status: string;
  createdAt: string;
}

export interface TimetableSlot {
  id: string;
  courseCode: string;
  courseTitle: string;
  sectionCode: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
  room: string;
  facultyName: string;
}

export interface NotificationItem {
  id: string;
  category: string;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface AssistantAnswer {
  answer: string;
  grounded: boolean;
  citations: Array<{ chunk_id: string; title: string }>;
}

function normalizeBase(raw: string): string {
  const clean = raw.trim().replace(/\/+$/, '');
  return clean.endsWith('/api/v1') ? clean : `${clean}/api/v1`;
}

async function callApi<T>(
  apiBase: string,
  path: string,
  token: string | null,
  init?: RequestInit,
): Promise<ApiResult<T> | ApiError> {
  try {
    const res = await fetch(`${normalizeBase(apiBase)}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers || {}),
      },
    });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        error: body?.message || `API returned HTTP ${res.status}.`,
      };
    }
    return { ok: true, data: body as T };
  } catch {
    return {
      ok: false,
      error: `Could not reach CKMOS API at ${normalizeBase(apiBase)}. On a physical phone, use your computer's LAN IP instead of localhost.`,
    };
  }
}

export async function signInMobilePortal(params: {
  apiBaseUrl: string;
  portal: MobilePortal;
  identifier: string;
  password?: string;
}): Promise<ApiResult<MobileSession> | ApiError> {
  const res = await callApi<{
    token: string;
    portal: MobilePortal;
    tenantSlug: string;
    user: MobileSession['user'];
  }>(params.apiBaseUrl, '/auth/session', null, {
    method: 'POST',
    body: JSON.stringify({
      portal: params.portal,
      identifier: params.identifier.trim(),
      password: params.password || undefined,
    }),
  });
  if (!res.ok) return res;
  return {
    ok: true,
    data: {
      token: res.data.token,
      portal: res.data.portal,
      tenantSlug: res.data.tenantSlug,
      apiBaseUrl: normalizeBase(params.apiBaseUrl),
      user: res.data.user,
    },
  };
}

export function fetchStudentProfile(session: MobileSession, studentId: string) {
  return callApi<StudentProfile>(session.apiBaseUrl, `/students/${encodeURIComponent(studentId)}`, session.token);
}

export function fetchMyInvoices(session: MobileSession) {
  return callApi<{ data: FeeInvoice[] }>(session.apiBaseUrl, '/finance/invoices?limit=25', session.token);
}

export function fetchMyResults(session: MobileSession) {
  return callApi<PublishedResult[]>(session.apiBaseUrl, '/examinations/my-results', session.token);
}

export function fetchAssignments(session: MobileSession) {
  return callApi<AssignmentRow[]>(session.apiBaseUrl, '/staff/assignments', session.token);
}

export function fetchAttendanceSessions(session: MobileSession) {
  return callApi<{ data: AttendanceSessionRow[] }>(session.apiBaseUrl, '/attendance/sessions?limit=15', session.token);
}

export function fetchApprovals(session: MobileSession) {
  return callApi<ApprovalRow[]>(session.apiBaseUrl, '/workflows/approvals?status=PENDING', session.token);
}

export function decideApproval(session: MobileSession, id: string, decision: 'APPROVED' | 'REJECTED') {
  return callApi<{ id: string; status: string }>(
    session.apiBaseUrl,
    `/workflows/approvals/${encodeURIComponent(id)}/decide`,
    session.token,
    { method: 'POST', body: JSON.stringify({ decision }) },
  );
}

export function fetchTimetable(session: MobileSession) {
  return callApi<TimetableSlot[]>(session.apiBaseUrl, '/staff/timetable', session.token);
}

export function fetchNotifications(session: MobileSession, opts?: { unreadOnly?: boolean; category?: string }) {
  const qs = new URLSearchParams({ limit: '25' });
  if (opts?.unreadOnly) qs.set('unreadOnly', 'true');
  if (opts?.category) qs.set('category', opts.category);
  return callApi<{ data: NotificationItem[]; unreadCount: number }>(
    session.apiBaseUrl,
    `/notifications?${qs.toString()}`,
    session.token,
  );
}

export function markNotificationRead(session: MobileSession, id: string) {
  return callApi<{ id: string; isRead: boolean }>(
    session.apiBaseUrl,
    `/notifications/${encodeURIComponent(id)}/read`,
    session.token,
    { method: 'POST' },
  );
}

export function markAllNotificationsRead(session: MobileSession) {
  return callApi<{ updatedCount: number }>(
    session.apiBaseUrl,
    '/notifications/read-all',
    session.token,
    { method: 'POST' },
  );
}

export function changePassword(
  session: MobileSession,
  payload: { currentPassword?: string; newPassword: string },
) {
  return callApi<{ ok: true; email: string }>(
    session.apiBaseUrl,
    '/auth/change-password',
    session.token,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function queryAssistant(session: MobileSession, question: string) {
  return callApi<AssistantAnswer>(session.apiBaseUrl, '/assistant/query', session.token, {
    method: 'POST',
    body: JSON.stringify({ question }),
  });
}

export interface MobileIdCard {
  id: string;
  cardNumber: string;
  holderType: 'STUDENT' | 'FACULTY' | 'HOD' | 'ADMIN';
  holderCode: string;
  holderName: string;
  departmentCode: string;
  designationOrProgramme: string;
  status: string;
  validUntil: string;
}

export interface MobileLmsAssignment {
  id: string;
  courseCode: string;
  sectionCode: string;
  title: string;
  dueDate: string;
  maxMarks: number;
  submissionCount: number;
}

export interface MobileCampusEvent {
  id: string;
  title: string;
  eventType: string;
  location: string;
  startDate: string;
  endDate: string;
  rsvpCount: number;
  capacity: number | null;
  myRsvp: boolean;
}

export interface MobileLibraryLoan {
  id: string;
  bookTitle: string;
  dueDate: string;
  status: string;
  overdueDays: number;
  displayFine: string;
}

export interface MobileGrievance {
  id: string;
  ticketNo: string;
  category: string;
  subject: string;
  status: string;
}

export interface MobilePlacementDrive {
  id: string;
  driveCode: string;
  companyName: string;
  roleTitle: string;
  displayPackage: string;
  driveDate: string;
  status: string;
}

export function fetchMyIdCards(session: MobileSession) {
  return callApi<{ institutionName: string; data: MobileIdCard[] }>(
    session.apiBaseUrl,
    '/id-cards',
    session.token,
  );
}

export function fetchCourseworkAssignments(session: MobileSession) {
  return callApi<{ data: MobileLmsAssignment[] }>(
    session.apiBaseUrl,
    '/assignments',
    session.token,
  );
}

export function fetchCampusEvents(session: MobileSession) {
  return callApi<{ data: MobileCampusEvent[] }>(
    session.apiBaseUrl,
    '/events',
    session.token,
  );
}

export function toggleEventRsvp(session: MobileSession, id: string) {
  return callApi<{ eventId: string; rsvped: boolean; rsvpCount: number }>(
    session.apiBaseUrl,
    `/events/${encodeURIComponent(id)}/rsvp`,
    session.token,
    { method: 'POST' },
  );
}

export function fetchMyLibraryLoans(session: MobileSession) {
  return callApi<{ data: MobileLibraryLoan[] }>(
    session.apiBaseUrl,
    '/library/loans',
    session.token,
  );
}

export function fetchMyGrievances(session: MobileSession) {
  return callApi<{ data: MobileGrievance[] }>(
    session.apiBaseUrl,
    '/grievances',
    session.token,
  );
}

export function fetchPlacementDrives(session: MobileSession) {
  return callApi<{ data: MobilePlacementDrive[] }>(
    session.apiBaseUrl,
    '/placements/drives',
    session.token,
  );
}
