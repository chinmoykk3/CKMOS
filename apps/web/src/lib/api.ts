import type { OverviewSummaryDto, PaginatedResponse, StudentSummaryDto } from '@ckmos/shared-types';

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000/api/v1';

export async function fetchOverviewSummary(): Promise<
  { ok: true; data: OverviewSummaryDto } | { ok: false; error: string }
> {
  try {
    const res = await fetch(`${API_BASE}/overview/summary`, {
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

    const res = await fetch(url.toString(), { cache: 'no-store' });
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
