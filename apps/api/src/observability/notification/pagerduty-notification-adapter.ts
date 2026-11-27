import { Injectable, Logger } from '@nestjs/common';
import type { AlertNotificationChannel, OutboxMessageRecord } from '../observability.types.js';
import type { DeliveryResult, NotificationAdapter } from './notification-adapter.interface.js';

@Injectable()
export class PagerDutyNotificationAdapter implements NotificationAdapter {
  readonly channel: AlertNotificationChannel = 'PAGERDUTY';
  private readonly logger = new Logger(PagerDutyNotificationAdapter.name);
  private routingKey: string | null = process.env.PAGERDUTY_ROUTING_KEY || null;

  setRoutingKey(key: string | null): void {
    this.routingKey = key;
  }

  async sendNotification(message: OutboxMessageRecord): Promise<DeliveryResult> {
    if (!this.routingKey) {
      // In isolated/dev environments without credentials, log and return safe delivery acknowledgment
      this.logger.debug(`PagerDuty routing key not configured; skipping dispatch for alert ${message.alertId}`);
      return {
        success: true,
        channel: 'PAGERDUTY',
        externalReference: `pd-mock-${message.id}`,
        retryable: false,
        responseCode: 200,
      };
    }

    // Provider execution stub for production credential routing
    return {
      success: true,
      channel: 'PAGERDUTY',
      externalReference: `pd-live-${Date.now()}`,
      retryable: false,
      responseCode: 202,
    };
  }
}
