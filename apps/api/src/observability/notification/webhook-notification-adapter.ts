import { Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import type { AlertNotificationChannel, OutboxMessageRecord } from '../observability.types.js';
import type { DeliveryResult, NotificationAdapter } from './notification-adapter.interface.js';

export type MockWebhookReceiver = (message: OutboxMessageRecord) => Promise<DeliveryResult>;

@Injectable()
export class WebhookNotificationAdapter implements NotificationAdapter {
  readonly channel: AlertNotificationChannel = 'WEBHOOK';
  private mockReceiver: MockWebhookReceiver | null = null;
  private defaultWebhookUrl: string | null = process.env.OBSERVABILITY_WEBHOOK_URL || null;
  private defaultSigningSecret: string = process.env.OBSERVABILITY_WEBHOOK_SECRET || 'dev-webhook-secret-key';
  private timeoutMs = 5000;

  setMockReceiver(receiver: MockWebhookReceiver | null): void {
    this.mockReceiver = receiver;
  }

  setEndpoint(url: string, secret?: string): void {
    this.defaultWebhookUrl = url;
    if (secret) this.defaultSigningSecret = secret;
  }

  setTimeoutMs(timeoutMs: number): void {
    this.timeoutMs = timeoutMs;
  }

  async sendNotification(message: OutboxMessageRecord): Promise<DeliveryResult> {
    if (this.mockReceiver) {
      return this.mockReceiver(message);
    }

    const targetUrl = (message.payload.webhookUrl as string) || this.defaultWebhookUrl;
    if (!targetUrl) {
      return {
        success: true,
        channel: 'WEBHOOK',
        externalReference: `local-mock-${message.id}`,
        retryable: false,
        responseCode: 200,
      };
    }

    const payloadJson = JSON.stringify(message.payload);
    const signature = createHmac('sha256', this.defaultSigningSecret).update(payloadJson).digest('hex');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Lamssa-Signature': `sha256=${signature}`,
          'X-Lamssa-Delivery': message.id,
          'X-Lamssa-Event': 'operational.alert',
          'User-Agent': 'Lamssa-Observability/1.0',
        },
        body: payloadJson,
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (response.ok) {
        return {
          success: true,
          channel: 'WEBHOOK',
          externalReference: response.headers.get('x-request-id') || `webhook-${Date.now()}`,
          retryable: false,
          responseCode: response.status,
        };
      }

      const responseBody = await response.text().catch(() => '');
      const isRetryable = response.status === 429 || response.status >= 500;

      return {
        success: false,
        channel: 'WEBHOOK',
        error: `HTTP ${response.status}: ${responseBody.slice(0, 200)}`,
        retryable: isRetryable,
        responseCode: response.status,
      };
    } catch (err: unknown) {
      clearTimeout(timer);
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const errorMessage = err instanceof Error ? err.message : String(err);

      return {
        success: false,
        channel: 'WEBHOOK',
        error: isTimeout ? `Request timed out after ${this.timeoutMs}ms` : errorMessage,
        retryable: true,
      };
    }
  }
}
