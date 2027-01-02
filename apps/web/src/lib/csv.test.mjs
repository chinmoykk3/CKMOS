import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCsv, sanitizeCsvCell } from './csv-format.mjs';

test('sanitizeCsvCell neutralizes spreadsheet formula injection prefixes', () => {
  assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('=cmd|\' /C calc\'!A0'), "'=cmd|' /C calc'!A0");
  assert.equal(sanitizeCsvCell('+123456'), "'+123456");
  assert.equal(sanitizeCsvCell('@HYPERLINK("https://evil.example")'), "\"'@HYPERLINK(\"\"https://evil.example\"\")\"");
  assert.equal(sanitizeCsvCell('-cmd'), "'-cmd");
  assert.equal(sanitizeCsvCell('\t=1+1'), "'\t=1+1");
});

test('sanitizeCsvCell preserves plain numbers, quotes commas, and flattens newlines', () => {
  assert.equal(sanitizeCsvCell(-42), '-42');
  assert.equal(sanitizeCsvCell('-125.50'), '-125.50');
  assert.equal(sanitizeCsvCell(null), '');
  assert.equal(sanitizeCsvCell(undefined), '');
  assert.equal(sanitizeCsvCell('Smith, Jr.'), '"Smith, Jr."');
  assert.equal(sanitizeCsvCell('Line 1\nLine 2'), 'Line 1 Line 2');
  assert.equal(sanitizeCsvCell('Say "hi"'), '"Say ""hi"""');
});

test('buildCsv emits UTF-8 BOM and CRLF line endings with sanitized cells', () => {
  const csv = buildCsv(
    ['Name', 'Note', 'Amount'],
    [
      ['Asha', '=1+1', 45000],
      ['Rohan, K.', 'Line A\r\nLine B', '-50.00'],
    ],
  );
  assert.ok(csv.startsWith('\uFEFF'), 'CSV must start with UTF-8 BOM');
  assert.equal(
    csv,
    "\uFEFFName,Note,Amount\r\nAsha,'=1+1,45000\r\n\"Rohan, K.\",Line A Line B,-50.00",
  );
});
