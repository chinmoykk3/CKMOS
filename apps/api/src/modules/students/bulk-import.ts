import type { BulkStudentImportRowError } from '@ckmos/shared-types';

export const MAX_IMPORT_ROWS = 5000;
export const IMPORT_CHUNK_SIZE = 200;
const MAX_REPORTED_ERRORS = 200;

export const REQUIRED_STUDENT_CSV_HEADERS = [
  'registrationNumber',
  'fullName',
  'email',
  'departmentCode',
  'programmeCode',
  'semester',
] as const;

export interface ParsedStudentRow {
  registrationNumber: string;
  fullName: string;
  email: string;
  departmentId: string;
  programmeId: string;
  semester: number;
}

export interface StudentImportLookups {
  departmentsByCode: Map<string, string>; // UPPER code -> id
  programmesByCode: Map<string, { id: string; departmentId: string }>; // UPPER code -> info
  existingRegNumbers: Set<string>;
}

/**
 * RFC-4180-aware CSV parser (handles UTF-8 BOM, CRLF/LF, quoted fields, and escaped "" quotes).
 */
export function parseCsv(rawText: string): { headers: string[]; rows: string[][] } {
  const text = rawText.replace(/^\uFEFF/, '');
  const allRows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) allRows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) allRows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell !== '')) allRows.push(row);

  if (allRows.length === 0) {
    return { headers: [], rows: [] };
  }

  return { headers: allRows[0], rows: allRows.slice(1) };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateStudentImportCsv(
  csvText: string,
  lookups: StudentImportLookups,
): {
  missingHeaders: string[];
  exceedsLimit: boolean;
  totalRows: number;
  validRows: ParsedStudentRow[];
  skippedDuplicateCount: number;
  errors: BulkStudentImportRowError[];
  hasMoreErrors: boolean;
  errorCount: number;
} {
  const { headers, rows } = parseCsv(csvText);
  const headerIndex = new Map<string, number>();
  headers.forEach((h, idx) => headerIndex.set(h.trim(), idx));

  const missingHeaders = REQUIRED_STUDENT_CSV_HEADERS.filter((h) => !headerIndex.has(h));
  if (missingHeaders.length > 0) {
    return {
      missingHeaders: [...missingHeaders],
      exceedsLimit: false,
      totalRows: 0,
      validRows: [],
      skippedDuplicateCount: 0,
      errors: [],
      hasMoreErrors: false,
      errorCount: 0,
    };
  }

  if (rows.length > MAX_IMPORT_ROWS) {
    return {
      missingHeaders: [],
      exceedsLimit: true,
      totalRows: rows.length,
      validRows: [],
      skippedDuplicateCount: 0,
      errors: [],
      hasMoreErrors: false,
      errorCount: 0,
    };
  }

  const seenInFile = new Set<string>();
  const validRows: ParsedStudentRow[] = [];
  const allErrors: BulkStudentImportRowError[] = [];
  let skippedDuplicateCount = 0;

  const getCell = (cells: string[], name: (typeof REQUIRED_STUDENT_CSV_HEADERS)[number]) =>
    (cells[headerIndex.get(name) ?? -1] ?? '').trim();

  rows.forEach((cells, idx) => {
    const rowNumber = idx + 1;
    const regNo = getCell(cells, 'registrationNumber');
    const fullName = getCell(cells, 'fullName');
    const email = getCell(cells, 'email').toLowerCase();
    const deptCode = getCell(cells, 'departmentCode').toUpperCase();
    const progCode = getCell(cells, 'programmeCode').toUpperCase();
    const semRaw = getCell(cells, 'semester');

    if (regNo.length < 3) {
      allErrors.push({
        rowNumber,
        registrationNumber: regNo || undefined,
        code: 'INVALID_REG_NO',
        message: 'registrationNumber must be at least 3 characters.',
      });
      return;
    }

    if (seenInFile.has(regNo) || lookups.existingRegNumbers.has(regNo)) {
      skippedDuplicateCount += 1;
      allErrors.push({
        rowNumber,
        registrationNumber: regNo,
        code: seenInFile.has(regNo) ? 'DUPLICATE_IN_FILE' : 'DUPLICATE_IN_DATABASE',
        message: seenInFile.has(regNo)
          ? `Duplicate registrationNumber "${regNo}" found earlier in this CSV.`
          : `Student "${regNo}" already exists in this institution.`,
      });
      return;
    }

    if (fullName.length < 2) {
      allErrors.push({
        rowNumber,
        registrationNumber: regNo,
        code: 'INVALID_NAME',
        message: 'fullName must be at least 2 characters.',
      });
      return;
    }

    if (!EMAIL_PATTERN.test(email)) {
      allErrors.push({
        rowNumber,
        registrationNumber: regNo,
        code: 'INVALID_EMAIL',
        message: `Invalid email address "${email}".`,
      });
      return;
    }

    const departmentId = lookups.departmentsByCode.get(deptCode);
    if (!departmentId) {
      allErrors.push({
        rowNumber,
        registrationNumber: regNo,
        code: 'UNKNOWN_DEPARTMENT',
        message: `Unknown departmentCode "${deptCode}".`,
      });
      return;
    }

    const prog = lookups.programmesByCode.get(progCode);
    if (!prog) {
      allErrors.push({
        rowNumber,
        registrationNumber: regNo,
        code: 'UNKNOWN_PROGRAMME',
        message: `Unknown programmeCode "${progCode}".`,
      });
      return;
    }

    const semester = Number(semRaw);
    if (!Number.isInteger(semester) || semester < 1 || semester > 12) {
      allErrors.push({
        rowNumber,
        registrationNumber: regNo,
        code: 'INVALID_SEMESTER',
        message: `semester must be an integer between 1 and 12 (got "${semRaw}").`,
      });
      return;
    }

    seenInFile.add(regNo);
    validRows.push({
      registrationNumber: regNo,
      fullName,
      email,
      departmentId,
      programmeId: prog.id,
      semester,
    });
  });

  return {
    missingHeaders: [],
    exceedsLimit: false,
    totalRows: rows.length,
    validRows,
    skippedDuplicateCount,
    errorCount: allErrors.length,
    errors: allErrors.slice(0, MAX_REPORTED_ERRORS),
    hasMoreErrors: allErrors.length > MAX_REPORTED_ERRORS,
  };
}
