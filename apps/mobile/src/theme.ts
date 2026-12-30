export const COLORS = {
  ivory: '#F7F7F3',
  white: '#FFFFFF',
  ink: '#171918',
  green: '#168344',
  mint: '#D0EBDD',
  grey: '#E5E2D9',
  blue: '#347FC1',
  yellow: '#F1DE56',
  amber: '#B87919',
} as const;

export const DAY_LABELS: Record<number, string> = {
  1: 'Mon',
  2: 'Tue',
  3: 'Wed',
  4: 'Thu',
  5: 'Fri',
  6: 'Sat',
};

/**
 * Formats integer minor units (paise) using Indian digit grouping without floating-point math.
 */
export function formatPaiseInr(paiseRaw: string | bigint, currency = 'INR'): string {
  let value: bigint;
  try {
    value = typeof paiseRaw === 'bigint' ? paiseRaw : BigInt(paiseRaw || '0');
  } catch {
    return currency === 'INR' ? '₹ 0' : `${currency} 0`;
  }
  const neg = value < 0n;
  const abs = neg ? -value : value;
  const major = abs / 100n;
  const minor = abs % 100n;
  const majorStr = major.toString();

  // Indian digit grouping: last 3 digits, then groups of 2
  let grouped = majorStr;
  if (currency === 'INR' && majorStr.length > 3) {
    const last3 = majorStr.slice(-3);
    const rest = majorStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${rest},${last3}`;
  } else if (majorStr.length > 3) {
    grouped = majorStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  const suffix = minor > 0n ? `.${minor.toString().padStart(2, '0')}` : '';
  const sign = neg ? '-' : '';
  return currency === 'INR' ? `${sign}₹ ${grouped}${suffix}` : `${sign}${currency} ${grouped}${suffix}`;
}
