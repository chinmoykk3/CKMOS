import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  dispatchNotificationEnvelope,
  sanitizeEmailSubject,
  sanitizePreviewForChannel,
} from './notification-dispatcher';

test('sanitizeEmailSubject strips CRLF header injection characters', () => {
  assert.equal(sanitizeEmailSubject('Fee Due\r\nBcc: evil@attacker.test'), 'Fee Due Bcc: evil@attacker.test');
});

test('sanitizePreviewForChannel redacts emails, INR amounts, and long IDs for SMS/push', () => {
  const sms = sanitizePreviewForChannel(
    'sms',
    'Fee Reminder',
    'Student student@uni.edu owes ₹ 45,000.00 for invoice 2026001234.',
    'https://erp.uni.edu',
  );
  assert.doesNotMatch(sms, /student@uni\.edu/);
  assert.doesNotMatch(sms, /45,000/);
  assert.doesNotMatch(sms, /2026001234/);
  assert.match(sms, /\[redacted-email\]/);
  assert.match(sms, /\[amount\]/);
  assert.match(sms, /\[redacted-id\]/);
  assert.match(sms, /erp\.uni\.edu/);
});

test('dispatchNotificationEnvelope blocks SSRF relay URLs and succeeds in log mode', async () => {
  const logRes = await dispatchNotificationEnvelope(
    {
      notificationId: 'n-1',
      tenantId: 't-1',
      channel: 'email',
      recipientRole: 'STUDENT',
      category: 'NOTICE',
      title: 'Timetable',
      body: 'Updated schedule available.',
    },
    { mode: 'log' },
  );
  assert.equal(logRes.status, 'DELIVERED');
  assert.equal(logRes.provider, 'log');

  const blocked = await dispatchNotificationEnvelope(
    {
      notificationId: 'n-2',
      tenantId: 't-1',
      channel: 'sms',
      recipientRole: 'STUDENT',
      category: 'FINANCE',
      title: 'Reminder',
      body: 'Invoice pending.',
    },
    { mode: 'webhook', webhookUrl: 'http://169.254.169.254/latest/meta-data/' },
  );
  assert.equal(blocked.status, 'FAILED');
  assert.match(blocked.reason || '', /Blocked relay URL/);
});

test('dispatchNotificationEnvelope sends sanitized email via Resend adapter and skips when unconfigured', async () => {
  const skipped = await dispatchNotificationEnvelope(
    {
      notificationId: 'n-3',
      tenantId: 't-1',
      channel: 'email',
      recipientRole: 'STUDENT',
      category: 'NOTICE',
      title: 'Exam Schedule',
      body: 'Finals start Monday.',
    },
    { mode: 'resend' },
  );
  assert.equal(skipped.status, 'SKIPPED');
  assert.equal(skipped.provider, 'resend');

  let capturedSubject = '';
  const delivered = await dispatchNotificationEnvelope(
    {
      notificationId: 'n-4',
      tenantId: 't-1',
      channel: 'email',
      recipientRole: 'STUDENT',
      category: 'NOTICE',
      title: 'Exam\r\nBcc: evil@attacker.test',
      body: 'Finals start Monday.',
    },
    {
      mode: 'resend',
      resendApiKey: 're_test_key',
      emailFrom: 'noreply@university.edu',
      emailTo: 'student@university.edu',
      fetchImpl: (async (_url, init) => {
        const payload = JSON.parse(String(init?.body || '{}'));
        capturedSubject = payload.subject;
        return new Response(JSON.stringify({ id: 'email_123' }), { status: 200 });
      }) as typeof fetch,
    },
  );
  assert.equal(delivered.status, 'DELIVERED');
  assert.equal(capturedSubject, 'Exam Bcc: evil@attacker.test');
});
