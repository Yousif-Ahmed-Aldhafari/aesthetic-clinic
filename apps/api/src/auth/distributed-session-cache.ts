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
  clinicRevocationVersion?: number;
}

export type ActionSecurityCategory = 'READ' | 'WRITE' | 'HIGH_RISK_CLINICAL' | 'FINANCIAL';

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
  private isDegradedMode = false;

  setTransport(transport: SessionCacheTransport): void {
    this.customTransport = transport;
  }

  isDegraded(): boolean {
    return this.isDegradedMode;
  }

  resetDegradedMode(): void {
    this.isDegradedMode = false;
    this.inMemoryCache.clear();
  }

  /**
   * For high-risk clinical (procedures, prescriptions, consultations, break-glass)
   * and financial (invoicing, payments, refunds, settlements) actions,
   * cached sessions are NOT sufficient. They must be validated against PostgreSQL.
   */
  isAuthoritativeCheckRequired(actionCategory?: ActionSecurityCategory): boolean {
    return actionCategory === 'HIGH_RISK_CLINICAL' || actionCategory === 'FINANCIAL';
  }

  /**
   * Hashes the session identifier so raw session tokens are never stored in cache keys.
   */
  private cacheKey(sessionId: string): string {
    const hashed = createHash('sha256').update(sessionId).digest('hex');
    return `sess:v1:${hashed}`;
  }

  async get(sessionId: string): Promise<CachedSessionData | null> {
    if (this.isDegradedMode) {
      this.logger.warn(`Session cache is in degraded fail-closed mode due to previous invalidation failure; bypassing cache and falling back to authoritative database`);
      return null;
    }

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

  async validateSession(
    sessionId: string,
    options?: {
      actionCategory?: ActionSecurityCategory;
      requireAuthoritative?: boolean;
    },
  ): Promise<CachedSessionData | null> {
    if (options?.requireAuthoritative || this.isAuthoritativeCheckRequired(options?.actionCategory)) {
      return null;
    }
    return this.get(sessionId);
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

  async invalidate(sessionId: string): Promise<boolean> {
    let success = true;
    const key = this.cacheKey(sessionId);

    if (this.customTransport) {
      try {
        await this.customTransport.del(key);
      } catch (err) {
        success = false;
        this.isDegradedMode = true;
        this.logger.error(`CRITICAL: Redis session cache invalidate failed for session ${sessionId}; entering fail-closed mode: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    this.inMemoryCache.delete(key);
    return success;
  }

  async invalidateUser(userId: string): Promise<boolean> {
    let allSuccess = true;
    const sessions = this.userSessions.get(userId);
    if (sessions) {
      for (const sid of sessions) {
        const ok = await this.invalidate(sid);
        if (!ok) allSuccess = false;
      }
      this.userSessions.delete(userId);
    }
    return allSuccess;
  }

  async invalidateClinic(clinicId: string): Promise<void> {
    for (const [key, entry] of this.inMemoryCache.entries()) {
      if (entry.data.clinicId === clinicId) {
        this.inMemoryCache.delete(key);
      }
    }
  }

  async healthCheck(): Promise<{ ok: boolean; cachedEntries: number; degraded: boolean }> {
    let ok = !this.isDegradedMode;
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
      degraded: this.isDegradedMode,
    };
  }
}
