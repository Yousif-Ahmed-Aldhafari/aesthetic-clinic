import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';

export interface CachedSessionData {
  sessionId: string;
  userId: string;
  clinicId: string;
  role: string;
  authorizationHash: string;
  cachedAt: number;
  expiresAt: number;
}

export interface SessionCacheTransport {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  ping(): Promise<string>;
}

@Injectable()
export class DistributedSessionCacheService {
  private readonly logger = new Logger(DistributedSessionCacheService.name);
  private customTransport?: SessionCacheTransport;
  private readonly inMemoryCache = new Map<string, { data: CachedSessionData; expiry: number }>();
  private readonly userSessions = new Map<string, Set<string>>();

  // Maximum cache TTL is strictly 60 seconds to ensure prompt revocation propagation
  private readonly defaultTtlSeconds = 60;

  setTransport(transport: SessionCacheTransport): void {
    this.customTransport = transport;
  }

  /**
   * Hashes the session identifier so raw session tokens are never stored in cache keys.
   */
  private cacheKey(sessionId: string): string {
    const hashed = createHash('sha256').update(sessionId).digest('hex');
    return `sess:v1:${hashed}`;
  }

  async get(sessionId: string): Promise<CachedSessionData | null> {
    const key = this.cacheKey(sessionId);

    // 1. Try Redis transport if configured
    if (this.customTransport) {
      try {
        const raw = await this.customTransport.get(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as CachedSessionData;
        if (Date.now() > parsed.expiresAt) {
          await this.customTransport.del(key).catch(() => undefined);
          return null;
        }
        return parsed;
      } catch (err) {
        this.logger.warn(`Redis session cache get failed; falling back to authoritative database: ${err instanceof Error ? err.message : String(err)}`);
        return null;
      }
    }

    // 2. In-memory fallback
    const entry = this.inMemoryCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiry) {
      this.inMemoryCache.delete(key);
      return null;
    }
    return entry.data;
  }

  async set(sessionId: string, data: CachedSessionData, ttlSeconds = this.defaultTtlSeconds): Promise<void> {
    const key = this.cacheKey(sessionId);
    const ttl = Math.min(ttlSeconds, 60); // Cap at 60s
    const expiry = Date.now() + ttl * 1000;

    if (this.customTransport) {
      try {
        await this.customTransport.set(key, JSON.stringify(data), ttl);
      } catch (err) {
        this.logger.warn(`Redis session cache set failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    this.inMemoryCache.set(key, { data, expiry });

    if (!this.userSessions.has(data.userId)) {
      this.userSessions.set(data.userId, new Set());
    }
    this.userSessions.get(data.userId)!.add(sessionId);
  }

  async invalidate(sessionId: string): Promise<void> {
    const key = this.cacheKey(sessionId);

    if (this.customTransport) {
      try {
        await this.customTransport.del(key);
      } catch (err) {
        this.logger.warn(`Redis session cache invalidate failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    this.inMemoryCache.delete(key);
  }

  async invalidateUser(userId: string): Promise<void> {
    const sessions = this.userSessions.get(userId);
    if (sessions) {
      for (const sid of sessions) {
        await this.invalidate(sid);
      }
      this.userSessions.delete(userId);
    }
  }

  async healthCheck(): Promise<{ ok: boolean; cachedEntries: number }> {
    let ok = true;
    if (this.customTransport) {
      try {
        await this.customTransport.ping();
      } catch {
        ok = false;
      }
    }
    return {
      ok,
      cachedEntries: this.inMemoryCache.size,
    };
  }
}
