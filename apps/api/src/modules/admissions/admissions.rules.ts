export type AdmissionStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'DOCUMENTS_PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'ENROLLED';

export const DEFAULT_REQUIRED_DOCS = [
  'HIGH_SCHOOL_MARKSHEET',
  'ID_PROOF',
  'TRANSFER_CERTIFICATE',
] as const;

const ALLOWED_TRANSITIONS: Record<AdmissionStatus, AdmissionStatus[]> = {
  SUBMITTED: ['UNDER_REVIEW', 'DOCUMENTS_PENDING', 'REJECTED'],
  UNDER_REVIEW: ['DOCUMENTS_PENDING', 'APPROVED', 'REJECTED'],
  DOCUMENTS_PENDING: ['UNDER_REVIEW', 'REJECTED'],
  APPROVED: ['ENROLLED', 'REJECTED'],
  REJECTED: [],
  ENROLLED: [],
};

export function normalizeDocCodes(docs: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const d of docs) {
    const clean = d.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

export function computeMissingDocuments(
  submittedDocs: string[],
  requiredDocs: readonly string[] = DEFAULT_REQUIRED_DOCS,
): string[] {
  const submitted = new Set(normalizeDocCodes(submittedDocs));
  return requiredDocs.filter((req) => !submitted.has(req));
}

export function canTransitionAdmissionStatus(
  from: AdmissionStatus,
  to: AdmissionStatus,
): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

export function buildApplicationNumber(
  year: number,
  departmentCode: string,
  seqSuffix: string,
): string {
  const dept = departmentCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'GEN';
  const suffix = seqSuffix.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || '000001';
  return `ADM${year}-${dept}-${suffix}`;
}
