export interface GradeBucket {
  grade: string;
  count: number;
  percent: number;
}

export interface FeeInvoiceLike {
  studentId: string;
  registrationNumber: string;
  fullName: string;
  departmentCode: string;
  status: string;
  amountPaise: bigint;
  paidPaise: bigint;
}

export interface FeeDefaulterRow {
  studentId: string;
  registrationNumber: string;
  fullName: string;
  departmentCode: string;
  invoiceCount: number;
  pendingPaise: bigint;
}

const GRADE_ORDER = ['O', 'A+', 'A', 'B+', 'B', 'C', 'D', 'P', 'F'];

export function computeGradeDistribution(grades: string[]): GradeBucket[] {
  if (grades.length === 0) return [];
  const counts = new Map<string, number>();
  for (const raw of grades) {
    const g = (raw || 'N/A').trim().toUpperCase();
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  const total = grades.length;
  return Array.from(counts.entries())
    .sort(([a], [b]) => {
      const ia = GRADE_ORDER.indexOf(a);
      const ib = GRADE_ORDER.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    })
    .map(([grade, count]) => ({
      grade,
      count,
      percent: Number(((count / total) * 100).toFixed(1)),
    }));
}

export function computeCollectionPercent(billedPaise: bigint, collectedPaise: bigint): number {
  if (billedPaise <= 0n) return 0;
  if (collectedPaise >= billedPaise) return 100;
  if (collectedPaise <= 0n) return 0;
  return Number((collectedPaise * 1000n) / billedPaise) / 10;
}

export function aggregateFeeDefaulters(
  invoices: FeeInvoiceLike[],
  limit = 20,
): FeeDefaulterRow[] {
  const map = new Map<string, FeeDefaulterRow>();
  for (const inv of invoices) {
    const balance = inv.amountPaise > inv.paidPaise ? inv.amountPaise - inv.paidPaise : 0n;
    if (balance <= 0n) continue;
    const existing = map.get(inv.studentId);
    if (existing) {
      existing.pendingPaise += balance;
      existing.invoiceCount += 1;
    } else {
      map.set(inv.studentId, {
        studentId: inv.studentId,
        registrationNumber: inv.registrationNumber,
        fullName: inv.fullName,
        departmentCode: inv.departmentCode,
        invoiceCount: 1,
        pendingPaise: balance,
      });
    }
  }
  return Array.from(map.values())
    .sort((a, b) => (b.pendingPaise > a.pendingPaise ? 1 : b.pendingPaise < a.pendingPaise ? -1 : 0))
    .slice(0, Math.max(1, limit));
}
