export function isValidPeriodMonth(raw: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(raw.trim());
}

/**
 * Computes net salary strictly in integer minor units (paise), clamped to >= 0n.
 */
export function computeNetSalaryPaise(
  basicPaise: bigint,
  allowancesPaise: bigint,
  deductionsPaise: bigint,
): bigint {
  const gross = basicPaise + allowancesPaise;
  if (deductionsPaise >= gross) return 0n;
  return gross - deductionsPaise;
}

export function sumPayrollNetPaise(slips: Array<{ netPaise: bigint }>): bigint {
  return slips.reduce((acc, s) => acc + s.netPaise, 0n);
}

export function canApprovePayrollRun(status: string): boolean {
  return status.toUpperCase() === 'DRAFT';
}

export function defaultBasicPaiseForDesignation(designation: string): bigint {
  const d = designation.toLowerCase();
  if (d.includes('head') || d.includes('hod') || d.includes('dean')) return 12500000n; // ₹1,25,000
  if (d.includes('associate')) return 9500000n; // ₹95,000
  if (d.includes('assistant')) return 7200000n; // ₹72,000
  if (d.includes('professor')) return 11000000n; // ₹1,10,000
  return 5500000n; // ₹55,000 default
}
