export const DEFAULT_LOAN_DAYS = 14;
export const DEFAULT_DAILY_FINE_PAISE = 1000n; // ₹10 / day

const MS_PER_DAY = 86_400_000;

function toUtcMidnightMs(isoDate: string): number {
  const day = isoDate.slice(0, 10);
  const parsed = Date.parse(`${day}T00:00:00.000Z`);
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid date value: ${isoDate}`);
  }
  return parsed;
}

export function computeOverdueDays(dueDateIso: string, referenceDateIso: string): number {
  const due = toUtcMidnightMs(dueDateIso);
  const ref = toUtcMidnightMs(referenceDateIso);
  if (ref <= due) return 0;
  return Math.floor((ref - due) / MS_PER_DAY);
}

/**
 * Computes overdue fine strictly in integer minor units (paise) using BigInt.
 */
export function computeLibraryFinePaise(
  dueDateIso: string,
  referenceDateIso: string,
  dailyFinePaise: bigint = DEFAULT_DAILY_FINE_PAISE,
): bigint {
  const days = computeOverdueDays(dueDateIso, referenceDateIso);
  return BigInt(days) * dailyFinePaise;
}

export function canIssueBook(availableCopies: number): boolean {
  return Number.isInteger(availableCopies) && availableCopies > 0;
}

export function computeDueDateIso(fromIso: string, loanDays = DEFAULT_LOAN_DAYS): string {
  const startMs = toUtcMidnightMs(fromIso);
  const due = new Date(startMs + loanDays * MS_PER_DAY);
  return due.toISOString().slice(0, 10);
}
