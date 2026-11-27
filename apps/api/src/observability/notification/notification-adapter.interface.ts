import type { AlertNotificationChannel, OutboxMessageRecord } from '../observability.types.js';

export interface OutboxPayload {
  alertId: string;
  subsystem: string;
  severity: string;
  ruleKey: string;
  title: string;
  description: string;
  firstObservedAt: string;
  lastObservedAt: string;
  eventCount: number;
  metadata?: Record<string, unknown> | null;
  evidence?: Record<string, unknown> | null;
}

export interface DeliveryResult {
  success: boolean;
  channel: AlertNotificationChannel;
  externalReference?: string;
  error?: string;
  retryable: boolean;
  responseCode?: number;
}

export interface NotificationAdapter {
  readonly channel: AlertNotificationChannel;
  sendNotification(message: OutboxMessageRecord): Promise<DeliveryResult>;
}
