import { validateWebhookUrl } from '../webhooks/webhook-signing';

export type DeliveryChannel = 'in_app' | 'email' | 'push' | 'sms';
export type NotificationProviderMode = 'log' | 'webhook' | 'resend';

export interface NotificationEnvelope {
  notificationId: string;
  tenantId: string;
  channel: DeliveryChannel;
  recipientRole: string;
  category: string;
  title: string;
  body: string;
  portalUrl?: string;
}

export interface DeliveryResult {
  channel: DeliveryChannel;
  provider: string;
  status: 'DELIVERED' | 'SKIPPED' | 'FAILED';
  preview: string;
  reason?: string;
}

/**
 * Strips CR/LF characters to prevent email header injection attacks.
 */
export function sanitizeEmailSubject(title: string): string {
  return title.replace(/[\r\n]+/g, ' ').trim().slice(0, 180);
}

/**
 * Redacts sensitive details (currency amounts, emails, long numeric IDs) from push/SMS previews
 * per architecture.md §10 — directs recipients to the authenticated portal instead.
 */
export function sanitizePreviewForChannel(
  channel: DeliveryChannel,
  title: string,
  body: string,
  portalUrl = 'https://portal.university.edu',
): string {
  if (channel === 'in_app' || channel === 'email') {
    return body.trim();
  }
  const redacted = body
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted-email]')
    .replace(/₹\s?[\d,]+(?:\.\d{1,2})?/g, '[amount]')
    .replace(/\b\d{6,}\b/g, '[redacted-id]')
    .replace(/\s+/g, ' ')
    .trim();

  const maxLen = channel === 'sms' ? 120 : 140;
  const snippet = redacted.length > maxLen ? `${redacted.slice(0, maxLen - 1)}…` : redacted;
  const safeTitle = sanitizeEmailSubject(title).slice(0, 50);
  return `${safeTitle}: ${snippet} View details in CKMOS (${portalUrl}).`;
}

export async function dispatchNotificationEnvelope(
  envelope: NotificationEnvelope,
  opts: {
    mode: NotificationProviderMode;
    webhookUrl?: string;
    resendApiKey?: string;
    emailFrom?: string;
    emailTo?: string;
    allowHttpLocalhost?: boolean;
    fetchImpl?: typeof fetch;
  },
): Promise<DeliveryResult> {
  const preview = sanitizePreviewForChannel(
    envelope.channel,
    envelope.title,
    envelope.body,
    envelope.portalUrl,
  );

  if (envelope.channel === 'in_app') {
    return { channel: 'in_app', provider: 'postgres', status: 'DELIVERED', preview };
  }

  if (opts.mode === 'log') {
    return { channel: 'email' === envelope.channel ? 'email' : envelope.channel, provider: 'log', status: 'DELIVERED', preview };
  }

  if (opts.mode === 'resend' && envelope.channel === 'email') {
    if (!opts.resendApiKey || !opts.emailFrom || !opts.emailTo) {
      return {
        channel: 'email',
        provider: 'resend',
        status: 'SKIPPED',
        preview,
        reason: 'RESEND_API_KEY, EMAIL_FROM_ADDRESS, or recipient email is not configured.',
      };
    }
    const doFetch = opts.fetchImpl ?? fetch;
    try {
      const res = await doFetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${opts.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: opts.emailFrom,
          to: [opts.emailTo],
          subject: sanitizeEmailSubject(envelope.title),
          text: preview,
        }),
      });
      if (!res.ok) {
        return {
          channel: 'email',
          provider: 'resend',
          status: 'FAILED',
          preview,
          reason: `Resend returned HTTP ${res.status}`,
        };
      }
      return { channel: 'email', provider: 'resend', status: 'DELIVERED', preview };
    } catch (err) {
      return {
        channel: 'email',
        provider: 'resend',
        status: 'FAILED',
        preview,
        reason: err instanceof Error ? err.message : String(err),
      };
    }
  }

  // Webhook relay mode (e.g. university-managed SMTP/SMS/push relay)
  if (!opts.webhookUrl) {
    return {
      channel: envelope.channel,
      provider: 'webhook',
      status: 'SKIPPED',
      preview,
      reason: 'NOTIFICATION_WEBHOOK_URL is not configured.',
    };
  }

  const urlCheck = validateWebhookUrl(opts.webhookUrl, {
    allowHttpLocalhost: Boolean(opts.allowHttpLocalhost),
  });
  if (!urlCheck.ok) {
    return {
      channel: envelope.channel,
      provider: 'webhook',
      status: 'FAILED',
      preview,
      reason: `Blocked relay URL: ${urlCheck.reason}`,
    };
  }

  const doFetch = opts.fetchImpl ?? fetch;
  try {
    const res = await doFetch(urlCheck.normalized, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: envelope.notificationId,
        tenantId: envelope.tenantId,
        channel: envelope.channel,
        recipientRole: envelope.recipientRole,
        category: envelope.category,
        subject: sanitizeEmailSubject(envelope.title),
        preview,
      }),
    });
    if (!res.ok) {
      return {
        channel: envelope.channel,
        provider: 'webhook',
        status: 'FAILED',
        preview,
        reason: `Relay returned HTTP ${res.status}`,
      };
    }
    return { channel: envelope.channel, provider: 'webhook', status: 'DELIVERED', preview };
  } catch (err) {
    return {
      channel: envelope.channel,
      provider: 'webhook',
      status: 'FAILED',
      preview,
      reason: err instanceof Error ? err.message : String(err),
    };
  }
}
