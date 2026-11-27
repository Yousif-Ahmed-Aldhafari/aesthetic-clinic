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

export interface DistributedEventBus {
  publish(event: QueueNotificationEvent): Promise<void>;
  subscribe(channel: string, listener: (event: QueueNotificationEvent) => void): () => void;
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

  /**
   * Generates strict, scoped channel names preventing tenant cross-talk.
   * Format: clinic:<clinicId>:branch:<branchId>:topic
   * Zero patient PHI allowed in channel names.
   */
  getChannelName(clinicId: string, branchId?: string | null, topic: string = 'queue'): string {
    const branchSegment = branchId ? branchId : 'main';
    return `clinic:${clinicId}:branch:${branchSegment}:${topic}`;
  }

  async publish(event: QueueNotificationEvent): Promise<void> {
    if (!event.clinicId || !event.eventId) {
      throw new Error('Event must contain clinicId and eventId');
    }

    // 1. Check deduplication cache
    if (this.dedupCache.has(event.eventId)) {
      return; // Deduplicate duplicate event emission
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

    // 2. Publish via Redis transport if available
    if (this.customTransport) {
      try {
        await this.customTransport.publish(channel, payload);
        this.isRedisHealthy = true;
      } catch (err) {
        this.isRedisHealthy = false;
        this.logger.warn(`Redis Pub/Sub publish failed, degrading to local event broadcast: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // 3. Dispatch to local subscribers on this node
    this.localEmitter.emit(channel, event);
  }

  subscribe(channel: string, listener: (event: QueueNotificationEvent) => void): () => void {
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
