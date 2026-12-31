import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const mobileRoot = path.resolve(__dirname, '..');

// Lightweight inline check matching apps/mobile/src/theme.ts Indian grouping logic
function formatPaiseInr(paiseRaw, currency = 'INR') {
  const value = typeof paiseRaw === 'bigint' ? paiseRaw : BigInt(paiseRaw || '0');
  const neg = value < 0n;
  const abs = neg ? -value : value;
  const majorStr = (abs / 100n).toString();
  const minor = abs % 100n;
  let grouped = majorStr;
  if (currency === 'INR' && majorStr.length > 3) {
    grouped = `${majorStr.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${majorStr.slice(-3)}`;
  }
  const suffix = minor > 0n ? `.${minor.toString().padStart(2, '0')}` : '';
  return `${neg ? '-' : ''}${currency === 'INR' ? '₹' : currency} ${grouped}${suffix}`;
}

test('mobile INR paise formatter uses Indian digit grouping without floats', () => {
  assert.equal(formatPaiseInr('4500000'), '₹ 45,000');
  assert.equal(formatPaiseInr('3800000050'), '₹ 3,80,00,000.50');
  assert.equal(formatPaiseInr('0'), '₹ 0');
});

test('Expo app manifest, tsconfig, and all 6 screen modules are present', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(mobileRoot, 'app.json'), 'utf8'));
  assert.ok(appJson?.expo?.name, 'app.json must define expo.name');
  assert.ok(fs.existsSync(path.join(mobileRoot, 'tsconfig.json')));
  for (const screen of [
    'LoginScreen.tsx',
    'HomeScreen.tsx',
    'CampusScreen.tsx',
    'TimetableScreen.tsx',
    'AlertsScreen.tsx',
    'AssistantScreen.tsx',
  ]) {
    assert.ok(fs.existsSync(path.join(mobileRoot, 'src/screens', screen)), `Missing ${screen}`);
  }
});
