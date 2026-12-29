import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_IMPORT_ROWS,
  parseCsv,
  validateStudentImportCsv,
} from './bulk-import';

const sampleLookups = () => ({
  departmentsByCode: new Map([['CSE', 'dept-cse']]),
  programmesByCode: new Map([['BTECH-CSE', { id: 'prog-cse', departmentId: 'dept-cse' }]]),
  existingRegNumbers: new Set(['CKM26-CSE-0001']),
});

describe('bulk student CSV import', () => {
  it('parses RFC-4180 CSV with BOM, CRLF, quoted commas, and escaped quotes', () => {
    const csv =
      '\uFEFFregistrationNumber,fullName,email,departmentCode,programmeCode,semester\r\n' +
      'CKM26-CSE-0010,"Rao, ""Avi"" K",avi@example.edu,CSE,BTECH-CSE,3\r\n';
    const parsed = parseCsv(csv);
    assert.equal(parsed.headers.length, 6);
    assert.equal(parsed.rows.length, 1);
    assert.equal(parsed.rows[0][1], 'Rao, "Avi" K');
  });

  it('reports missing headers clearly', () => {
    const res = validateStudentImportCsv('fullName,email\nAsha,asha@example.edu', sampleLookups());
    assert.ok(res.missingHeaders.includes('registrationNumber'));
    assert.ok(res.missingHeaders.includes('departmentCode'));
  });

  it('validates rows and skips DB/in-file duplicates without dropping valid rows', () => {
    const csv = [
      'registrationNumber,fullName,email,departmentCode,programmeCode,semester',
      'CKM26-CSE-0001,Existing Student,existing@example.edu,CSE,BTECH-CSE,1',
      'CKM26-CSE-0002,New Student,new@example.edu,CSE,BTECH-CSE,2',
      'CKM26-CSE-0002,Duplicate In File,dup@example.edu,CSE,BTECH-CSE,2',
      'CKM26-CSE-0003,Bad Email,not-an-email,CSE,BTECH-CSE,2',
      'CKM26-CSE-0004,Bad Dept,ok@example.edu,ZZZ,BTECH-CSE,2',
      'CKM26-CSE-0005,Bad Sem,ok2@example.edu,CSE,BTECH-CSE,99',
    ].join('\n');

    const res = validateStudentImportCsv(csv, sampleLookups());
    assert.equal(res.totalRows, 6);
    assert.equal(res.validRows.length, 1);
    assert.equal(res.validRows[0].registrationNumber, 'CKM26-CSE-0002');
    assert.equal(res.skippedDuplicateCount, 2);
    assert.equal(res.errorCount, 5);
    assert.deepEqual(
      res.errors.map((e) => e.code),
      [
        'DUPLICATE_IN_DATABASE',
        'DUPLICATE_IN_FILE',
        'INVALID_EMAIL',
        'UNKNOWN_DEPARTMENT',
        'INVALID_SEMESTER',
      ],
    );
  });

  it('guards against excessively large synchronous CSV payloads', () => {
    const header = 'registrationNumber,fullName,email,departmentCode,programmeCode,semester';
    const body = Array.from(
      { length: MAX_IMPORT_ROWS + 1 },
      (_, i) => `REG-${i},Student ${i},s${i}@example.edu,CSE,BTECH-CSE,1`,
    );
    const res = validateStudentImportCsv([header, ...body].join('\n'), sampleLookups());
    assert.equal(res.exceedsLimit, true);
    assert.equal(res.validRows.length, 0);
  });
});
