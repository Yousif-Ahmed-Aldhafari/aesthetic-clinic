import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AlertNotificationChannel, OutboxMessageRecord } from '../observability.types.js';
import type { DeliveryResult, NotificationAdapter } from './notification-adapter.interface.js';

export type MockWebhookReceiver = (message: OutboxMessageRecord) => Promise<DeliveryResult>;

export interface VerifyIncomingWebhookOptions {
  payloadRaw: string | Buffer;
  signatureHeader?: string;
  timestampHeader?: string;
  secrets: string | string[];
  nowMs?: number;
  toleranceSeconds?: number;
}

export interface VerifyIncomingWebhookResult {
  valid: boolean;
  reason?: 'MISSING_SIGNATURE' | 'MISSING_TIMESTAMP' | 'INVALID_TIMESTAMP' | 'TIMESTAMP_EXPIRED' | 'INVALID_SIGNATURE';
}

export function computeWebhookSignature(payloadRaw: string | Buffer, secret: string, timestampSec: number): string {
  const payloadStr = typeof payloadRaw === 'string' ? payloadRaw : payloadRaw.toString('utf8');
  const signed = `${timestampSec}.${payloadStr}`;
  return createHmac('sha256', secret).update(signed, 'utf8').digest('hex');
}

export function verifyIncomingWebhook(options: VerifyIncomingWebhookOptions): VerifyIncomingWebhookResult {
  if (!options.signatureHeader) {
    return { valid: false, reason: 'MISSING_SIGNATURE' };
  }
  if (!options.timestampHeader) {
    return { valid: false, reason: 'MISSING_TIMESTAMP' };
  }

  const timestampSec = Number(options.timestampHeader);
  if (!Number.isFinite(timestampSec) || timestampSec <= 0) {
    return { valid: false, reason: 'INVALID_TIMESTAMP' };
  }

  const nowSec = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const tolerance = options.toleranceSeconds ?? 300;
  if (Math.abs(nowSec - timestampSec) > tolerance) {
    return { valid: false, reason: 'TIMESTAMP_EXPIRED' };
  }

  const normalizedSig = options.signatureHeader.startsWith('sha256=')
    ? options.signatureHeader.slice(7).trim().toLowerCase()
    : options.signatureHeader.trim().toLowerCase();

  if (!/^[0-9a-f]{64}$/.test(normalizedSig)) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  const actualBuf = Buffer.from(normalizedSig, 'hex');
  const secretList = Array.isArray(options.secrets) ? options.secrets : [options.secrets];

  for (const sec of secretList) {
    const expectedHex = computeWebhookSignature(options.payloadRaw, sec, timestampSec);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf)) {
      return { valid: true };
    }
  }

  return { valid: false, reason: 'INVALID_SIGNATURE' };
}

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

    const timestampSec = Math.floor(Date.now() / 1000);
    const payloadJson = JSON.stringify(message.payload);
    const signature = computeWebhookSignature(payloadJson, this.defaultSigningSecret, timestampSec);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Lamssa-Timestamp': String(timestampSec),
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
