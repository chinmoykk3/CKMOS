export const tokens = {
  color: {
    ivory: '#F7F7F3',
    white: '#FFFFFF',
    ink: '#171918',
    green: '#168344',
    mint: '#D0EBDD',
    grey: '#E5E2D9',
    blue: '#347FC1',
    blueDark: '#34789D',
    yellow: '#F1DE56',
    amber: '#B87919',
  },
  heatmap: ['#E5E2D9', '#D0EBDD', '#8CCBA6', '#4BA774', '#168344'] as const,
  radius: {
    lg: 28,
    md: 20,
    sm: 12,
  },
  gap: 20,
  font: {
    head: "'Space Grotesk', Inter, system-ui, sans-serif",
    mono: "'IBM Plex Mono', 'JetBrains Mono', monospace",
  },
} as const;

export const segmentPalette = [
  tokens.color.green,
  tokens.color.blue,
  tokens.color.yellow,
  tokens.color.blueDark,
  tokens.color.amber,
] as const;

/**
 * Formats a non-negative integer using Indian digit grouping (e.g., 48230000 -> "4,82,30,000").
 */
export function formatIndianInteger(value: number | bigint): string {
  const raw = typeof value === 'bigint' ? value : BigInt(Math.trunc(value));
  const negative = raw < 0n;
  const digits = (negative ? -raw : raw).toString();
  if (digits.length <= 3) {
    return `${negative ? '-' : ''}${digits}`;
  }
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${negative ? '-' : ''}${rest},${lastThree}`;
}

/**
 * Formats integer paise into INR string using Indian digit grouping without floating-point arithmetic.
 * Example: 48230000 paise -> "₹ 4,82,300" (or "₹ 4,82,300.50" when non-zero paise exist or showDecimals is true).
 */
export function formatPaiseToINR(
  paise: number | bigint,
  options: { showDecimals?: boolean } = {},
): string {
  const amount = typeof paise === 'bigint' ? paise : BigInt(Math.trunc(paise));
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const rupees = abs / 100n;
  const remainder = abs % 100n;
  const formattedRupees = formatIndianInteger(rupees);
  const showDecimals = options.showDecimals ?? remainder !== 0n;
  const decimals = showDecimals ? `.${remainder.toString().padStart(2, '0')}` : '';
  return `${negative ? '-' : ''}₹ ${formattedRupees}${decimals}`;
}

/**
 * Formats integer minor units according to institution currency (defaults to INR paise formatting).
 */
export function formatMinorUnits(
  minorUnits: number | bigint,
  currency: string = 'INR',
  options: { showDecimals?: boolean } = {},
): string {
  if (currency.toUpperCase() === 'INR') {
    return formatPaiseToINR(minorUnits, options);
  }
  const amount = typeof minorUnits === 'bigint' ? minorUnits : BigInt(Math.trunc(minorUnits));
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const major = abs / 100n;
  const minor = abs % 100n;
  const formattedMajor = major.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const showDecimals = options.showDecimals ?? minor !== 0n;
  const decimals = showDecimals ? `.${minor.toString().padStart(2, '0')}` : '';
  return `${negative ? '-' : ''}${currency.toUpperCase()} ${formattedMajor}${decimals}`;
}
