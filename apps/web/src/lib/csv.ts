import {
  buildCsv as buildCsvRaw,
  sanitizeCsvCell as sanitizeCsvCellRaw,
} from './csv-format.mjs';

export function sanitizeCsvCell(value: unknown): string {
  return sanitizeCsvCellRaw(value);
}

export function buildCsv(headers: string[], rows: unknown[][]): string {
  return buildCsvRaw(headers, rows);
}

export function downloadCsv(
  filename: string,
  headers: string[],
  rows: unknown[][],
): number {
  const csv = buildCsv(headers, rows);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return rows.length;
}
