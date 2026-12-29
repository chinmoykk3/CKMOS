import { BadRequestException } from '@nestjs/common';

export const DEFAULT_PAGE_LIMIT = 25;
export const MAX_PAGE_LIMIT = 100;

export interface ParsedCursorPagination {
  limit: number;
  cursor?: string;
}

/**
 * Enforces bounded cursor pagination across all list endpoints.
 * Prevents unbounded tenant-wide queries on 1,000–5,000+ student datasets.
 */
export function parseCursorPagination(
  rawLimit?: string | number,
  rawCursor?: string,
): ParsedCursorPagination {
  if (rawLimit === undefined || rawLimit === null || rawLimit === '') {
    return { limit: DEFAULT_PAGE_LIMIT, cursor: rawCursor?.trim() || undefined };
  }
  const parsed = typeof rawLimit === 'number' ? rawLimit : Number(rawLimit);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new BadRequestException({
      code: 'INVALID_PAGINATION_LIMIT',
      message: 'limit must be a positive integer.',
    });
  }
  return {
    limit: Math.min(parsed, MAX_PAGE_LIMIT),
    cursor: rawCursor?.trim() || undefined,
  };
}

export function buildCursorPage<T extends { id: string }>(
  rows: T[],
  limit: number,
): { data: T[]; pagination: { nextCursor: string | null; hasMore: boolean; limit: number } } {
  const hasMore = rows.length > limit;
  const slice = hasMore ? rows.slice(0, limit) : rows;
  const nextCursor = hasMore && slice.length > 0 ? slice[slice.length - 1].id : null;
  return {
    data: slice,
    pagination: { nextCursor, hasMore, limit },
  };
}
