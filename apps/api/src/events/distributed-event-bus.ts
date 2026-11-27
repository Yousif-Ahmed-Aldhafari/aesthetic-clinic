import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { EventEmitter } from 'node:events';

export interface QueueNotificationEvent {
  eventId: string;
  clinicId: string;
  branchId?: string | null;
  topic: 'queue' | 'appointments' | 'consultations';
  revision: string;
  ticketNumber?: string;
  counterNumber?: number;
  timestamp: number;
}

export interface PublishResult {
  delivered: boolean;
  distributed: boolean;
  degraded: boolean;
  eventId: string;
  subscribersCount: number;
  reason?: string;
}

export interface SubscriptionContext {
  userId: string;
  clinicId: string;
  allowedBranchIds?: string[];
}

export interface RevisionGapInfo {
  channel: string;
  expectedRevision: number;
  receivedRevision: number;
  gapSize: number;
}

export interface DistributedEventBus {
  publish(event: QueueNotificationEvent): Promise<PublishResult>;
  subscribe(
    channel: string,
    listener: (event: QueueNotificationEvent) => void,
    authContext?: SubscriptionContext,
  ): () => void;
  getSubscriberCount(channel?: string): number;
  healthCheck(): Promise<{ ok: boolean; provider: string; activeSubscriptions: number }>;
}

export interface RedisPubSubTransport {
  publish(channel: string, message: string): Promise<number>;
  subscribe(channel: string, callback: (channel: string, message: string) => void): Promise<void>;
  unsubscribe(channel: string): Promise<void>;
  ping(): Promise<string>;
}

@Injectable()
export class DistributedEventBusService implements DistributedEventBus, OnApplicationShutdown {
  private readonly logger = new Logger(DistributedEventBusService.name);
  private readonly localEmitter = new EventEmitter();
  private readonly dedupCache = new Map<string, number>();
  private readonly subscriptions = new Map<string, Set<(event: QueueNotificationEvent) => void>>();
  private readonly channelRevisions = new Map<string, number>();
  private customTransport?: RedisPubSubTransport;
  private isRedisHealthy = true;

  constructor() {
    this.localEmitter.setMaxListeners(200);

    // Periodic sweep of deduplication cache (every 60s)
    const cleanupInterval = setInterval(() => {
      const now = Date.now();
      for (const [id, ts] of this.dedupCache.entries()) {
        if (now - ts > 60000) {
          this.dedupCache.delete(id);
        }
      }
    }, 60000);
    cleanupInterval.unref();
  }

  setTransport(transport: RedisPubSubTransport): void {
    this.customTransport = transport;
  }

  get isHealthy(): boolean {
    return this.isRedisHealthy;
  }

  /**
   * Generates strict, scoped channel names preventing tenant cross-talk.
   * Format: clinic:<clinicId>:branch:<branchId>:topic
   * Zero patient PHI allowed in channel names.
   */
  getChannelName(clinicId: string, branchId?: string | null, topic: string = 'queue'): string {
    const branchSegment = branchId ? branchId : 'main';
    return `clinic:${clinicId}:branch:${branchSegment}:${topic}`;
  }

  async publish(event: QueueNotificationEvent): Promise<PublishResult> {
    if (!event.clinicId || !event.eventId) {
      throw new Error('Event must contain clinicId and eventId');
    }

    // 1. Check deduplication cache
    if (this.dedupCache.has(event.eventId)) {
      return {
        delivered: true,
        distributed: false,
        degraded: false,
        eventId: event.eventId,
        subscribersCount: 0,
        reason: 'Deduplicated duplicate event emission',
      };
    }
    this.dedupCache.set(event.eventId, Date.now());

    const channel = this.getChannelName(event.clinicId, event.branchId, event.topic);
    const payload = JSON.stringify({
      eventId: event.eventId,
      clinicId: event.clinicId,
      branchId: event.branchId ?? null,
      topic: event.topic,
      revision: event.revision,
      ticketNumber: event.ticketNumber ?? null,
      counterNumber: event.counterNumber ?? null,
      timestamp: event.timestamp || Date.now(),
    });

    let distributed = false;
    let degraded = false;
    let reason: string | undefined;

    // 2. Publish via Redis transport if available
    if (this.customTransport) {
      try {
        await this.customTransport.publish(channel, payload);
        this.isRedisHealthy = true;
        distributed = true;
      } catch (err) {
        this.isRedisHealthy = false;
        degraded = true;
        reason = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Redis Pub/Sub publish failed for channel ${channel}, degrading to local event broadcast: ${reason}`);
      }
    }

    // Gap detection: inspect monotonic revision
    const rev = Number(event.revision);
    if (!isNaN(rev)) {
      const lastRev = this.channelRevisions.get(channel);
      if (lastRev !== undefined && rev > lastRev + 1) {
        const gapInfo: RevisionGapInfo = {
          channel,
          expectedRevision: lastRev + 1,
          receivedRevision: rev,
          gapSize: rev - lastRev - 1,
        };
        this.logger.warn(`Revision gap detected on channel ${channel}: expected ${lastRev + 1}, received ${rev}. State resync required.`);
        this.localEmitter.emit(`${channel}:gap`, gapInfo);
      }
      this.channelRevisions.set(channel, Math.max(lastRev ?? 0, rev));
    }

    // 3. Dispatch to local subscribers on this node
    this.localEmitter.emit(channel, event);
    const localSubs = this.subscriptions.get(channel)?.size ?? 0;

    return {
      delivered: distributed || localSubs > 0,
      distributed,
      degraded,
      eventId: event.eventId,
      subscribersCount: localSubs,
      reason,
    };
  }

  subscribe(
    channel: string,
    listener: (event: QueueNotificationEvent) => void,
    authContext?: SubscriptionContext,
  ): () => void {
    // Enforce tenant and branch boundary on subscription
    if (authContext) {
      const parts = channel.split(':');
      // Format: clinic:<clinicId>:branch:<branchId>:<topic>
      const chanClinicId = parts[1];
      const chanBranchId = parts[3];
      if (chanClinicId !== authContext.clinicId) {
        throw new Error(`Unauthorized event subscription: tenant mismatch (caller ${authContext.clinicId} vs channel ${chanClinicId})`);
      }
      if (
        chanBranchId &&
        chanBranchId !== 'main' &&
        authContext.allowedBranchIds &&
        authContext.allowedBranchIds.length > 0 &&
        !authContext.allowedBranchIds.includes(chanBranchId)
      ) {
        throw new Error(`Unauthorized event subscription: branch mismatch (branch ${chanBranchId} not in caller assignments)`);
      }
    }

    if (!this.subscriptions.has(channel)) {
      this.subscriptions.set(channel, new Set());

      // If Redis transport is active, register remote channel subscription
      if (this.customTransport) {
        this.customTransport.subscribe(channel, (_chan, message) => {
          try {
            const parsed = JSON.parse(message) as QueueNotificationEvent;
            // Deduplicate if already processed
            if (!this.dedupCache.has(parsed.eventId)) {
              this.dedupCache.set(parsed.eventId, Date.now());
              this.localEmitter.emit(channel, parsed);
            }
          } catch (err) {
            this.logger.error('Failed to parse incoming Redis event message', err instanceof Error ? err.message : String(err));
          }
        }).catch((err) => {
          this.logger.warn(`Redis subscription failed for channel ${channel}, using local emitter only: ${err instanceof Error ? err.message : String(err)}`);
        });
      }
    }

    const set = this.subscriptions.get(channel)!;
    set.add(listener);
    this.localEmitter.on(channel, listener);

    return () => {
      set.delete(listener);
      this.localEmitter.off(channel, listener);
      if (set.size === 0) {
        this.subscriptions.delete(channel);
        if (this.customTransport) {
          this.customTransport.unsubscribe(channel).catch(() => undefined);
        }
      }
    };
  }

  onGapDetected(channel: string, listener: (gapInfo: RevisionGapInfo) => void): () => void {
    const gapChannel = `${channel}:gap`;
    this.localEmitter.on(gapChannel, listener);
    return () => {
      this.localEmitter.off(gapChannel, listener);
    };
  }

  getSubscriberCount(channel?: string): number {
    if (channel) {
      return this.subscriptions.get(channel)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.subscriptions.values()) {
      total += set.size;
    }
    return total;
  }

  async healthCheck(): Promise<{ ok: boolean; provider: string; activeSubscriptions: number }> {
    let ok = this.isRedisHealthy;
    if (this.customTransport) {
      try {
        await this.customTransport.ping();
      } catch {
        this.isRedisHealthy = false;
        ok = false;
      }
    }
    return {
      ok,
      provider: this.customTransport ? 'redis' : 'in-memory',
      activeSubscriptions: this.getSubscriberCount(),
    };
  }

  async onApplicationShutdown(): Promise<void> {
    this.localEmitter.removeAllListeners();
    this.subscriptions.clear();
    this.dedupCache.clear();
  }
}
