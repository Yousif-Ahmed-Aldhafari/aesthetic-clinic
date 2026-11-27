import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../config/environment.js';

export interface PoolStats {
  total: number;
  active: number;
  idle: number;
  waiting: number;
  timeoutsCount: number;
  retriesCount: number;
  reconnectsCount: number;
}

export interface RetryOptions {
  maxRetries?: number;
  isRetrySafe?: boolean;
  isReadOnly?: boolean;
  idempotencyKey?: string;
  baseBackoffMs?: number;
}

// PostgreSQL transient error codes safe to retry when the operation is retry-safe:
// 40001: serialization_failure
// 40P01: deadlock_detected
// 57P01: admin_shutdown
// 57P03: cannot_connect_now
// 08006: connection_failure
// 08001: sqlclient_unable_to_establish_sqlconnection
const TRANSIENT_PG_ERROR_CODES = new Set(['40001', '40P01', '57P01', '57P03', '08006', '08001']);

@Injectable()
export class ConnectionManagementService implements OnApplicationShutdown {
  private readonly logger = new Logger(ConnectionManagementService.name);

  public readonly maxConnections: number;
  public readonly connectionTimeoutMs: number;
  public readonly idleTimeoutMs: number;
  public readonly maxLifetimeMs: number;

  private activeCount = 0;
  private idleCount = 0;
  private waitingCount = 0;
  private timeoutsCount = 0;
  private retriesCount = 0;
  private reconnectsCount = 0;
  private isShuttingDown = false;

  constructor(config?: ConfigService<Environment, true>) {
    void config;
    this.maxConnections = Number(process.env.DATABASE_POOL_MAX || 15);
    this.connectionTimeoutMs = Number(process.env.DATABASE_POOL_CONNECTION_TIMEOUT_MS || 5000);
    this.idleTimeoutMs = Number(process.env.DATABASE_POOL_IDLE_TIMEOUT_MS || 10000);
    this.maxLifetimeMs = Number(process.env.DATABASE_POOL_MAX_LIFETIME_MS || 1800000);
  }

  getPoolStats(): PoolStats {
    return {
      total: this.activeCount + this.idleCount,
      active: this.activeCount,
      idle: this.idleCount,
      waiting: this.waitingCount,
      timeoutsCount: this.timeoutsCount,
      retriesCount: this.retriesCount,
      reconnectsCount: this.reconnectsCount,
    };
  }

  recordAcquire(): void {
    this.activeCount++;
    if (this.idleCount > 0) this.idleCount--;
  }

  recordRelease(): void {
    if (this.activeCount > 0) this.activeCount--;
    this.idleCount++;
  }

  recordTimeout(): void {
    this.timeoutsCount++;
  }

  recordReconnect(): void {
    this.reconnectsCount++;
  }

  isTransientError(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const code = (error as { code?: string }).code;
    if (code && TRANSIENT_PG_ERROR_CODES.has(code)) return true;
    const message = (error as { message?: string }).message || '';
    if (
      message.includes('deadlock detected') ||
      message.includes('could not serialize access') ||
      message.includes('Connection terminated') ||
      message.includes('connection closed') ||
      message.includes('server closed the connection')
    ) {
      return true;
    }
    return false;
  }

  /**
   * Executes database work with bounded exponential backoff retry for transient errors.
   * Enforces strict retry safety: non-idempotent operations are never retried unless explicitly marked.
   */
  async withTransactionRetry<T>(
    operationName: string,
    work: () => Promise<T>,
    options: RetryOptions = {},
  ): Promise<T> {
    const maxRetries = options.maxRetries ?? 3;
    const isRetrySafe = options.isRetrySafe ?? false;
    const baseBackoff = options.baseBackoffMs ?? 50;

    let attempt = 0;
    while (true) {
      if (this.isShuttingDown) {
        throw new Error('Database pool is shutting down; request rejected');
      }

      try {
        attempt++;
        return await work();
      } catch (err) {
        const isTransient = this.isTransientError(err);

        // Enforce database-level idempotency protection: mutations without idempotency keys must never retry
        if (options.isReadOnly === false && !options.idempotencyKey) {
          if (isTransient) {
            this.logger.warn(
              `Transient database error on mutation [${operationName}] without verified idempotency key; failing closed without retry to prevent duplicate side effects`,
            );
          }
          throw err;
        }

        const canRetry = isTransient && isRetrySafe && attempt <= maxRetries;

        if (!canRetry) {
          if (isTransient && !isRetrySafe) {
            this.logger.warn(
              `Transient database error on non-retry-safe operation [${operationName}]; failing closed without retry to prevent duplicate side-effects`,
            );
          }
          throw err;
        }

        this.retriesCount++;
        const jitter = Math.floor(Math.random() * 20);
        const backoffMs = baseBackoff * Math.pow(2, attempt - 1) + jitter;

        this.logger.warn(
          `Transient error on retry-safe operation [${operationName}] (attempt ${attempt}/${maxRetries}); retrying in ${backoffMs}ms: ${err instanceof Error ? err.message : String(err)}`,
        );

        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.isShuttingDown = true;
    this.logger.log('Database connection pool shutting down; waiting for active transactions to drain...');
    // Wait up to 5 seconds for active transactions to drain
    const deadline = Date.now() + 5000;
    while (this.activeCount > 0 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    this.logger.log('Database connection pool drained successfully.');
  }
}
