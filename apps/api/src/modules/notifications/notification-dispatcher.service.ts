import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  type DeliveryChannel,
  dispatchNotificationEnvelope,
  type NotificationProviderMode,
} from './notification-dispatcher';

@Injectable()
export class NotificationDispatcherService {
  private readonly logger = new Logger(NotificationDispatcherService.name);

  constructor(private readonly config: ConfigService) {}

  getProviderStatus() {
    const rawMode = (this.config.get<string>('NOTIFICATION_PROVIDER', 'log') || 'log').toLowerCase();
    const mode: NotificationProviderMode =
      rawMode === 'webhook' ? 'webhook' : rawMode === 'resend' ? 'resend' : 'log';
    const hasRelayUrl = Boolean(this.config.get<string>('NOTIFICATION_WEBHOOK_URL'));
    const hasResendKey = Boolean(this.config.get<string>('RESEND_API_KEY'));
    const hasSmtpHost = Boolean(this.config.get<string>('SMTP_HOST'));
    return {
      mode,
      relayConfigured: hasRelayUrl,
      resendConfigured: hasResendKey,
      smtpConfigured: hasSmtpHost,
      channels: ['in_app', 'email', 'push', 'sms'] as DeliveryChannel[],
      piiRedactionOnPushSms: true,
    };
  }

  async sendNotice(params: {
    notificationId: string;
    tenantId: string;
    recipientRole: string;
    category: string;
    title: string;
    body: string;
    emailTo?: string;
    channels?: DeliveryChannel[];
  }) {
    const rawMode = (this.config.get<string>('NOTIFICATION_PROVIDER', 'log') || 'log').toLowerCase();
    const mode: NotificationProviderMode =
      rawMode === 'webhook' ? 'webhook' : rawMode === 'resend' ? 'resend' : 'log';
    const webhookUrl = this.config.get<string>('NOTIFICATION_WEBHOOK_URL');
    const resendApiKey = this.config.get<string>('RESEND_API_KEY');
    const emailFrom = this.config.get<string>('EMAIL_FROM_ADDRESS');
    const portalUrl = this.config.get<string>('APP_BASE_URL', 'http://localhost:3000');
    const isDev = process.env.NODE_ENV !== 'production';
    const channels = params.channels ?? ['in_app', 'email', 'push'];

    const results = await Promise.all(
      channels.map((channel) =>
        dispatchNotificationEnvelope(
          {
            notificationId: params.notificationId,
            tenantId: params.tenantId,
            channel,
            recipientRole: params.recipientRole,
            category: params.category,
            title: params.title,
            body: params.body,
            portalUrl,
          },
          {
            mode,
            webhookUrl,
            resendApiKey,
            emailFrom,
            emailTo: params.emailTo,
            allowHttpLocalhost: isDev,
          },
        ),
      ),
    );

    if (mode === 'log') {
      this.logger.log(
        `Notification ${params.notificationId} (${params.category} -> ${params.recipientRole}) dispatched via [${results.map((r) => `${r.channel}:${r.status}`).join(', ')}]`,
      );
    }

    return results;
  }
}
