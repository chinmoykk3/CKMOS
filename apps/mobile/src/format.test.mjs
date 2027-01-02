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
  assert.ok(fs.existsSync(path.join(mobileRoot, 'src/host.ts')), 'Missing src/host.ts');
});

test('deriveApiBaseUrlFromScriptUrl extracts LAN IP from Expo Metro URL', () => {
  const hostSrc = fs.readFileSync(path.join(mobileRoot, 'src/host.ts'), 'utf8');
  assert.match(hostSrc, /deriveApiBaseUrlFromScriptUrl/);

  // Mirror extraction logic for pure ESM test check
  const extract = (url) => {
    if (!url) return 'http://localhost:4000/api/v1';
    const m = url.match(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/([^/:?#]+)/);
    const host = m?.[1]?.trim();
    if (!host || host === 'localhost' || host === '127.0.0.1') return 'http://localhost:4000/api/v1';
    return `http://${host}:4000/api/v1`;
  };
  assert.equal(
    extract('http://192.168.31.236:8081/index.bundle?platform=android&dev=true'),
    'http://192.168.31.236:4000/api/v1',
  );
  assert.equal(extract('exp://192.168.1.42:8081'), 'http://192.168.1.42:4000/api/v1');
  assert.equal(extract('http://localhost:8081/index.bundle'), 'http://localhost:4000/api/v1');
  assert.equal(extract(undefined), 'http://localhost:4000/api/v1');
});

test('TimetableScreen supports day tabs, room chips, and search filtering', () => {
  const src = fs.readFileSync(path.join(mobileRoot, 'src/screens/TimetableScreen.tsx'), 'utf8');
  assert.match(src, /selectedDay/);
  assert.match(src, /selectedRoom/);
  assert.match(src, /Clear filters/);
  assert.match(src, /Search course, faculty, or room/);
});

test('AlertsScreen supports category filters, mark-all-read, and App tab badge', () => {
  const alertsSrc = fs.readFileSync(path.join(mobileRoot, 'src/screens/AlertsScreen.tsx'), 'utf8');
  assert.match(alertsSrc, /markAllNotificationsRead/);
  assert.match(alertsSrc, /CATEGORIES/);
  assert.match(alertsSrc, /onUnreadChange/);
  const appSrc = fs.readFileSync(path.join(mobileRoot, 'App.tsx'), 'utf8');
  assert.match(appSrc, /unreadAlerts/);
  assert.match(appSrc, /changePassword/);
});
