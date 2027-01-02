/**
 * Pure RFC-4180 CSV formatter with Excel/Sheets formula-injection neutralization.
 * Shared across Next.js client exports and Node unit tests with zero runtime dependencies.
 */

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;
const PLAIN_NUMBER_RE = /^-?\d+(\.\d+)?$/;

/**
 * Neutralizes spreadsheet formula injection (e.g. `=SUM(...)`, `+1`, `@cmd`)
 * while preserving genuine negative numbers (`-42`, `-10.50`).
 *
 * @param {unknown} value
 * @returns {string}
 */
export function sanitizeCsvCell(value) {
  const raw = value === null || value === undefined ? '' : String(value);
  const singleLine = raw.replace(/\r?\n/g, ' ');
  const safe =
    FORMULA_PREFIX_RE.test(singleLine) && !PLAIN_NUMBER_RE.test(singleLine)
      ? `'${singleLine}`
      : singleLine;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Builds a UTF-8 BOM + CRLF RFC-4180 CSV payload so Excel opens Unicode/INR symbols cleanly.
 *
 * @param {string[]} headers
 * @param {unknown[][]} rows
 * @returns {string}
 */
export function buildCsv(headers, rows) {
  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(sanitizeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}`;
}
