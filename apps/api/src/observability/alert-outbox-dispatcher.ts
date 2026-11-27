import { Injectable, Logger } from '@nestjs/common';
import { ObservabilityRepository } from '../prisma/observability.repository.js';
import type { AlertNotificationChannel } from './observability.types.js';
import { WebhookNotificationAdapter } from './notification/webhook-notification-adapter.js';
import { PagerDutyNotificationAdapter } from './notification/pagerduty-notification-adapter.js';
import { OpsGenieNotificationAdapter } from './notification/opsgenie-notification-adapter.js';
import type { NotificationAdapter } from './notification/notification-adapter.interface.js';

export interface DispatchSummary {
  leasedCount: number;
  deliveredCount: number;
  failedCount: number;
  deadLetterCount: number;
}

@Injectable()
export class AlertOutboxDispatcher {
  private readonly logger = new Logger(AlertOutboxDispatcher.name);
  private readonly adapters = new Map<AlertNotificationChannel, NotificationAdapter>();
  private readonly leaseDurationMs = 30000;

  constructor(
    private readonly repo: ObservabilityRepository,
    webhookAdapter: WebhookNotificationAdapter,
    pagerDutyAdapter: PagerDutyNotificationAdapter,
    opsGenieAdapter: OpsGenieNotificationAdapter,
  ) {
    this.adapters.set('WEBHOOK', webhookAdapter);
    this.adapters.set('PAGERDUTY', pagerDutyAdapter);
    this.adapters.set('OPSGENIE', opsGenieAdapter);
  }

  async dispatchBatch(workerId: string, batchSize = 10): Promise<DispatchSummary> {
    const leasedMessages = await this.repo.leaseOutboxBatch(workerId, this.leaseDurationMs, batchSize);

    const summary: DispatchSummary = {
      leasedCount: leasedMessages.length,
      deliveredCount: 0,
      failedCount: 0,
      deadLetterCount: 0,
    };

    if (leasedMessages.length === 0) {
      return summary;
    }

    for (const msg of leasedMessages) {
      const adapter = this.adapters.get(msg.channel as AlertNotificationChannel);

      if (!adapter) {
        this.logger.error(`No notification adapter registered for channel: ${msg.channel}`);
        const dl = await this.repo.markOutboxDeadLetter(msg.id, `Unrecognized notification channel: ${msg.channel}`, workerId);
        if (dl) summary.deadLetterCount++;
        continue;
      }

      try {
        const result = await adapter.sendNotification(msg);

        if (result.success) {
          const acknowledged = await this.repo.markOutboxDelivered(msg.id, workerId);
          if (acknowledged) summary.deliveredCount++;
        } else {
          const nextAttempt = msg.attempts + 1;
          if (!result.retryable || nextAttempt >= msg.maxAttempts) {
            const dl = await this.repo.markOutboxDeadLetter(msg.id, result.error ?? 'Delivery rejected as non-retryable', workerId);
            if (dl) summary.deadLetterCount++;
          } else {
            const backoffMs = Math.min(300000, 1000 * Math.pow(2, nextAttempt) + Math.floor(Math.random() * 500));
            const nextAttemptAt = new Date(Date.now() + backoffMs);
            const failed = await this.repo.markOutboxFailed(msg.id, nextAttempt, nextAttemptAt, result.error ?? 'Unknown delivery failure', workerId);
            if (failed) summary.failedCount++;
          }
        }
      } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        const nextAttempt = msg.attempts + 1;
        if (nextAttempt >= msg.maxAttempts) {
          const dl = await this.repo.markOutboxDeadLetter(msg.id, `Unhandled exception: ${errorMsg}`, workerId);
          if (dl) summary.deadLetterCount++;
        } else {
          const backoffMs = Math.min(300000, 1000 * Math.pow(2, nextAttempt) + Math.floor(Math.random() * 500));
          const failed = await this.repo.markOutboxFailed(msg.id, nextAttempt, new Date(Date.now() + backoffMs), errorMsg, workerId);
          if (failed) summary.failedCount++;
        }
      }
    }

    return summary;
  }

  async recoverDeadLetter(messageId: string): Promise<void> {
    await this.repo.recoverDeadLetter(messageId);
    this.logger.log(`Dead-lettered alert message ${messageId} recovered for retry`);
  }

  async releaseLeases(workerId: string): Promise<number> {
    const count = await this.repo.releaseOutboxLeases(workerId);
    this.logger.log(`Released ${count} leases for worker ${workerId}`);
    return count;
  }
}
