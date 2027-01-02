import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, '../..');
const appDir = path.join(webRoot, 'src/app');
const appShellSrc = fs.readFileSync(path.join(webRoot, 'src/components/AppShell.tsx'), 'utf8');
const authSrc = fs.readFileSync(path.join(webRoot, 'src/lib/auth.tsx'), 'utf8');

function extractNavHrefs() {
  const matches = [...appShellSrc.matchAll(/href:\s*'([^']+)'/g)];
  return [...new Set(matches.map((m) => m[1]))];
}

function extractArray(name) {
  const re = new RegExp(`const\\s+${name}\\s*=\\s*\\[([\\s\\S]*?)\\];`);
  const match = authSrc.match(re);
  assert.ok(match, `Could not locate ${name} in auth.tsx`);
  return [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
}

test('every AppShell navigation link resolves to an existing Next.js page.tsx route', () => {
  const hrefs = extractNavHrefs();
  assert.ok(hrefs.length >= 20, `Expected at least 20 nav routes, found ${hrefs.length}`);

  for (const href of hrefs) {
    const pagePath =
      href === '/'
        ? path.join(appDir, 'page.tsx')
        : path.join(appDir, href.replace(/^\//, ''), 'page.tsx');
    assert.ok(
      fs.existsSync(pagePath),
      `Missing Next.js route file for nav href "${href}": ${pagePath}`,
    );
  }
});

test('student and faculty route allowlists block privileged admin consoles', () => {
  const facultyAllowed = extractArray('FACULTY_ALLOWED_PREFIXES');
  const studentAllowed = extractArray('STUDENT_ALLOWED_PREFIXES');

  for (const restricted of ['/departments', '/finance', '/workflows', '/ops', '/audit', '/webhooks']) {
    assert.ok(!facultyAllowed.includes(restricted), `Faculty must not access ${restricted}`);
    assert.ok(!studentAllowed.includes(restricted), `Student must not access ${restricted}`);
  }
  assert.ok(!studentAllowed.includes('/payroll'), 'Student must not access /payroll');
  assert.ok(facultyAllowed.includes('/payroll'), 'Faculty must access own /payroll payslips');

  for (const shared of ['/timetable', '/grievances', '/library', '/campus', '/id-cards', '/placements', '/notifications', '/assistant']) {
    assert.ok(facultyAllowed.includes(shared), `Faculty should access ${shared}`);
    assert.ok(studentAllowed.includes(shared), `Student should access ${shared}`);
  }
});

test('public login and ID card verification routes exist', () => {
  for (const pub of ['/login', '/login/admin', '/login/faculty', '/login/student', '/auth/callback', '/id-cards/verify']) {
    const pagePath = path.join(appDir, pub.replace(/^\//, ''), 'page.tsx');
    assert.ok(fs.existsSync(pagePath), `Missing public route: ${pagePath}`);
  }
});

test('FeedbackProvider is mounted globally and no native browser dialogs remain', () => {
  const layoutSrc = fs.readFileSync(path.join(appDir, 'layout.tsx'), 'utf8');
  assert.ok(layoutSrc.includes('FeedbackProvider'), 'layout.tsx must mount FeedbackProvider');

  const tsxFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.tsx')) tsxFiles.push(full);
    }
  };
  walk(path.join(webRoot, 'src'));

  for (const file of tsxFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(
      !/\bwindow\.(confirm|alert|prompt)\s*\(/.test(content),
      `Native browser dialog found in ${file}; use useFeedback() instead.`,
    );
  }
});

test('CommandPalette is mounted in AppShell', () => {
  assert.ok(appShellSrc.includes('CommandPalette'), 'AppShell.tsx must mount CommandPalette');
  assert.ok(
    fs.existsSync(path.join(webRoot, 'src/components/CommandPalette.tsx')),
    'Missing CommandPalette.tsx component',
  );
});
