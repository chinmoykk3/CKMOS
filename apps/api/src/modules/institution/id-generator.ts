export type IdPrefix = 'STU' | 'FAC' | 'HOD' | 'ADM' | 'IDC';
export type IdCardHolderType = 'STUDENT' | 'FACULTY' | 'HOD' | 'ADMIN';

export function normalizeIdSegment(raw: string, maxLen = 6, fallback = 'GEN'): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return (cleaned || fallback).slice(0, maxLen);
}

export function buildSequenceScopeKey(prefix: IdPrefix, yearTwoDigits: string, segment: string): string {
  return `${prefix}:${yearTwoDigits}:${normalizeIdSegment(segment)}`;
}

/**
 * Formats sequential IDs deterministically: e.g. STU26-CSE-0001, HOD26-ECE-0002, IDC26-FAC-0012.
 */
export function formatAllottedId(
  prefix: IdPrefix,
  yearTwoDigits: string,
  segment: string,
  seq: number,
): string {
  const safeSeq = Math.max(1, Math.floor(seq));
  return `${prefix}${yearTwoDigits}-${normalizeIdSegment(segment)}-${String(safeSeq).padStart(4, '0')}`;
}

export function holderTypeToCardSegment(holderType: IdCardHolderType): string {
  switch (holderType) {
    case 'STUDENT':
      return 'STU';
    case 'FACULTY':
      return 'FAC';
    case 'HOD':
      return 'HOD';
    case 'ADMIN':
      return 'ADM';
  }
}

export function computeCardValidUntilIso(
  holderType: IdCardHolderType,
  fromDate: Date = new Date(),
): string {
  const d = new Date(Date.UTC(fromDate.getUTCFullYear(), fromDate.getUTCMonth(), fromDate.getUTCDate()));
  const years = holderType === 'STUDENT' ? 4 : 5;
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d.toISOString().slice(0, 10);
}
