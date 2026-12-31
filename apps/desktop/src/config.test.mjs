import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.resolve(__dirname, '..');
const tauriRoot = path.join(desktopRoot, 'src-tauri');

test('tauri.conf.json defines labeled main window, local launcher dist, and explicit CSP', () => {
  const conf = JSON.parse(fs.readFileSync(path.join(tauriRoot, 'tauri.conf.json'), 'utf8'));
  assert.equal(conf.productName, 'CKMOS');
  assert.equal(conf.identifier, 'edu.ckmos.desktop');
  assert.equal(conf.build.frontendDist, '../dist');
  assert.equal(conf.app.windows[0].label, 'main');
  assert.equal(conf.app.windows[0].center, true);
  assert.ok(typeof conf.app.security.csp === 'string' && conf.app.security.csp.includes("default-src 'self'"));
  assert.ok(fs.existsSync(path.join(desktopRoot, 'dist/index.html')));
});

test('capabilities/default.json enforces least-privilege online-first permissions', () => {
  const cap = JSON.parse(
    fs.readFileSync(path.join(tauriRoot, 'capabilities/default.json'), 'utf8'),
  );
  assert.deepEqual(cap.windows, ['main']);
  assert.deepEqual(cap.permissions, ['core:default']);
  const joined = cap.permissions.join(' ');
  assert.doesNotMatch(joined, /fs:|shell:|process:/);
});

test('desktop launcher HTML enforces HTTPS or localhost only', () => {
  const html = fs.readFileSync(path.join(desktopRoot, 'dist/index.html'), 'utf8');
  assert.match(html, /u\.protocol === 'https:'/);
  assert.match(html, /http:\/\/localhost:3000\/login\/admin/);
  assert.match(html, /http:\/\/localhost:3000\/login\/faculty/);
  assert.match(html, /http:\/\/localhost:3000\/login\/student/);
});
