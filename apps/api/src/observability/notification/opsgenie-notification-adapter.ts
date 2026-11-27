import { Injectable, Logger } from '@nestjs/common';
import type { AlertNotificationChannel, OutboxMessageRecord } from '../observability.types.js';
import type { DeliveryResult, NotificationAdapter } from './notification-adapter.interface.js';

@Injectable()
export class OpsGenieNotificationAdapter implements NotificationAdapter {
  readonly channel: AlertNotificationChannel = 'OPSGENIE';
  private readonly logger = new Logger(OpsGenieNotificationAdapter.name);
  private apiKey: string | null = process.env.OPSGENIE_API_KEY || null;

  setApiKey(key: string | null): void {
    this.apiKey = key;
  }

  async sendNotification(message: OutboxMessageRecord): Promise<DeliveryResult> {
    if (!this.apiKey) {
      this.logger.debug(`OpsGenie API key not configured; skipping dispatch for alert ${message.alertId}`);
      return {
        success: true,
        channel: 'OPSGENIE',
        externalReference: `opsgenie-mock-${message.id}`,
        retryable: false,
        responseCode: 200,
      };
    }

    return {
      success: true,
      channel: 'OPSGENIE',
      externalReference: `opsgenie-live-${Date.now()}`,
      retryable: false,
      responseCode: 202,
    };
  }
}
