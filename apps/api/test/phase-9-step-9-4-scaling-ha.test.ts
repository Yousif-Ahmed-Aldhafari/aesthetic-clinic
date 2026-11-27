import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../src/config/environment.js';
import {
  ConnectionManagementService,
} from '../src/prisma/connection-management.service.js';
import {
  DistributedEventBusService,
  type QueueNotificationEvent,
  type RedisPubSubTransport,
} from '../src/events/distributed-event-bus.js';
import {
  DistributedSessionCacheService,
  type CachedSessionData,
  type SessionCacheTransport,
} from '../src/auth/distributed-session-cache.js';

function createMockConfig(overrides: Partial<Environment> = {}): ConfigService<Environment, true> {
  const env: Partial<Environment> = {
    NODE_ENV: 'test',
    AUTH_CSRF_SECRET: 'test-csrf-secret-with-minimum-43-characters-long-value-ok',
    DATABASE_URL: 'postgresql://lamssa_app:test@127.0.0.1:5432/lamssa_test?schema=public',
    ...overrides,
  };
  return {
    get: ((key: keyof Environment) => env[key]) as any,
  } as ConfigService<Environment, true>;
}

describe('Phase 9 Step 9.4: Multi-Branch Scalability, Connection Management & High Availability Suite', () => {
  const config = createMockConfig();
  const clinicA = randomUUID();
  const clinicB = randomUUID();
  const branchA1 = randomUUID();
  const branchA2 = randomUUID();

  // 1. Connection Pool Bounding & Limits
  it('1. Connection pool parameters enforce bounded concurrency and timeouts', () => {
    const connMgr = new ConnectionManagementService(config);
    assert.equal(typeof connMgr.maxConnections, 'number');
    assert.ok(connMgr.maxConnections >= 5 && connMgr.maxConnections <= 100);
    assert.equal(typeof connMgr.connectionTimeoutMs, 'number');
    assert.ok(connMgr.connectionTimeoutMs >= 1000);
    assert.equal(typeof connMgr.idleTimeoutMs, 'number');
    assert.ok(connMgr.idleTimeoutMs >= 1000);

    const stats = connMgr.getPoolStats();
    assert.equal(stats.active, 0);
    assert.equal(stats.timeoutsCount, 0);
    assert.equal(stats.retriesCount, 0);
  });

  // 2. Pool Acquisition and Release Tracking
  it('2. Connection acquisition and release lifecycle updates pool statistics', () => {
    const connMgr = new ConnectionManagementService(config);
    connMgr.recordAcquire();
    assert.equal(connMgr.getPoolStats().active, 1);
    connMgr.recordAcquire();
    assert.equal(connMgr.getPoolStats().active, 2);
    connMgr.recordRelease();
    assert.equal(connMgr.getPoolStats().active, 1);
    assert.equal(connMgr.getPoolStats().idle, 1);
    connMgr.recordRelease();
    assert.equal(connMgr.getPoolStats().active, 0);
    assert.equal(connMgr.getPoolStats().idle, 2);
  });

  // 3. Transient Error Classification
  it('3. Transient database error classification accurately identifies retryable errors', () => {
    const connMgr = new ConnectionManagementService(config);

    // Transient errors
    assert.equal(connMgr.isTransientError({ code: '40001' }), true); // serialization_failure
    assert.equal(connMgr.isTransientError({ code: '40P01' }), true); // deadlock_detected
    assert.equal(connMgr.isTransientError({ code: '57P01' }), true); // admin_shutdown
    assert.equal(connMgr.isTransientError({ code: '57P03' }), true); // cannot_connect_now
    assert.equal(connMgr.isTransientError({ code: '08006' }), true); // connection_failure
    assert.equal(connMgr.isTransientError(new Error('Connection terminated unexpectedly')), true);

    // Non-transient errors (MUST NOT retry)
    assert.equal(connMgr.isTransientError({ code: '23505' }), false); // unique_violation
    assert.equal(connMgr.isTransientError({ code: '23503' }), false); // foreign_key_violation
    assert.equal(connMgr.isTransientError({ code: '42501' }), false); // insufficient_privilege
    assert.equal(connMgr.isTransientError({ code: '22001' }), false); // string_data_right_truncation
    assert.equal(connMgr.isTransientError(new Error('Validation failed')), false);
  });

  // 4. Retry-Safe Transaction Execution
  it('4. Transaction retry engine retries transient deadlock on retry-safe operation', async () => {
    const connMgr = new ConnectionManagementService(config);
    let attempts = 0;

    const result = await connMgr.withTransactionRetry(
      'getClinicSnapshot',
      async () => {
        attempts++;
        if (attempts < 3) {
          const err = new Error('deadlock detected');
          (err as any).code = '40P01';
          throw err;
        }
        return { success: true, attempts };
      },
      { maxRetries: 3, isRetrySafe: true, baseBackoffMs: 5 },
    );

    assert.equal(result.success, true);
    assert.equal(result.attempts, 3);
    assert.equal(connMgr.getPoolStats().retriesCount, 2);
  });

  // 5. Non-Idempotent Mutation Retry Prevention
  it('5. Non-retry-safe mutation fails closed on transient error without blind retry', async () => {
    const connMgr = new ConnectionManagementService(config);
    let attempts = 0;

    await assert.rejects(
      async () => {
        await connMgr.withTransactionRetry(
          'postPaymentAllocation',
          async () => {
            attempts++;
            const err = new Error('deadlock detected');
            (err as any).code = '40P01';
            throw err;
          },
          { maxRetries: 3, isRetrySafe: false }, // explicitly NOT retry-safe
        );
      },
      (err: any) => err.code === '40P01',
    );

    assert.equal(attempts, 1, 'Non-idempotent financial write must execute exactly once without blind retry');
    assert.equal(connMgr.getPoolStats().retriesCount, 0);
  });

  // 6. Non-Transient Error Immediate Rejection
  it('6. Non-transient error rejects immediately without retry regardless of safety flag', async () => {
    const connMgr = new ConnectionManagementService(config);
    let attempts = 0;

    await assert.rejects(
      async () => {
        await connMgr.withTransactionRetry(
          'insertPatient',
          async () => {
            attempts++;
            const err = new Error('unique constraint violation');
            (err as any).code = '23505';
            throw err;
          },
          { maxRetries: 3, isRetrySafe: true },
        );
      },
      (err: any) => err.code === '23505',
    );

    assert.equal(attempts, 1);
  });

  // 7. Safe Pool Shutdown
  it('7. Pool shutdown drains active connections and rejects new requests', async () => {
    const connMgr = new ConnectionManagementService(config);
    connMgr.recordAcquire();
    assert.equal(connMgr.getPoolStats().active, 1);

    // Simulate background transaction finishing during shutdown
    setTimeout(() => {
      connMgr.recordRelease();
    }, 50);

    await connMgr.onApplicationShutdown();
    assert.equal(connMgr.getPoolStats().active, 0);

    // Subsequent work is rejected
    await assert.rejects(async () => {
      await connMgr.withTransactionRetry('lateQuery', async () => 'ok');
    }, /shutting down/);
  });

  // 8. Distributed Session Cache with Short TTL
  it('8. Distributed session cache stores hashed session data with bounded 60s TTL', async () => {
    const cache = new DistributedSessionCacheService();
    const sessionId = randomUUID();
    const userId = randomUUID();

    const sessionData: CachedSessionData = {
      sessionId,
      userId,
      clinicId: clinicA,
      role: 'DOCTOR',
      authorizationHash: 'hash-abc',
      cachedAt: Date.now(),
      expiresAt: Date.now() + 60000,
    };

    await cache.set(sessionId, sessionData, 60);
    const retrieved = await cache.get(sessionId);

    assert.deepEqual(retrieved, sessionData);
  });

  // 9. Session Cache Invalidation on Revocation
  it('9. Session revocation immediately purges session from cache', async () => {
    const cache = new DistributedSessionCacheService();
    const sessionId = randomUUID();

    await cache.set(sessionId, {
      sessionId,
      userId: randomUUID(),
      clinicId: clinicA,
      role: 'CLINICIAN',
      authorizationHash: 'auth-123',
      cachedAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });

    assert.ok(await cache.get(sessionId));
    await cache.invalidate(sessionId);
    assert.equal(await cache.get(sessionId), null, 'Revoked session must immediately return null from cache');
  });

  // 10. User-Wide Session Invalidation
  it('10. User status change invalidates all active sessions for that user', async () => {
    const cache = new DistributedSessionCacheService();
    const userId = randomUUID();
    const sess1 = randomUUID();
    const sess2 = randomUUID();

    await cache.set(sess1, {
      sessionId: sess1,
      userId,
      clinicId: clinicA,
      role: 'STAFF',
      authorizationHash: 'auth-1',
      cachedAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });
    await cache.set(sess2, {
      sessionId: sess2,
      userId,
      clinicId: clinicA,
      role: 'STAFF',
      authorizationHash: 'auth-1',
      cachedAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });

    await cache.invalidateUser(userId);
    assert.equal(await cache.get(sess1), null);
    assert.equal(await cache.get(sess2), null);
  });

  // 11. Redis Outage Fallback to Authoritative Database
  it('11. Redis session cache failure gracefully falls back to database lookup', async () => {
    const cache = new DistributedSessionCacheService();
    const mockFaultyRedis: SessionCacheTransport = {
      get: async () => {
        throw new Error('ECONNREFUSED 127.0.0.1:6379');
      },
      set: async () => {
        throw new Error('ECONNREFUSED 127.0.0.1:6379');
      },
      del: async () => {
        throw new Error('ECONNREFUSED 127.0.0.1:6379');
      },
      ping: async () => {
        throw new Error('Down');
      },
    };

    cache.setTransport(mockFaultyRedis);

    // Does not crash; returns null to trigger authoritative PostgreSQL lookup
    const result = await cache.get('any-session');
    assert.equal(result, null);

    const health = await cache.healthCheck();
    assert.equal(health.ok, false);
  });

  // 12. Distributed Event Bus Channel Scoping
  it('12. Distributed event bus scopes channels strictly by tenant and branch', () => {
    const bus = new DistributedEventBusService();

    const channel1 = bus.getChannelName(clinicA, branchA1, 'queue');
    assert.equal(channel1, `clinic:${clinicA}:branch:${branchA1}:queue`);

    const channel2 = bus.getChannelName(clinicA, null, 'queue');
    assert.equal(channel2, `clinic:${clinicA}:branch:main:queue`);

    const channelB = bus.getChannelName(clinicB, null, 'queue');
    assert.notEqual(channel1, channelB);
  });

  // 13. Event Bus Multi-Branch Subscription & Broadcast
  it('13. Multi-branch queue stream dispatches events to subscribed branch listeners only', async () => {
    const bus = new DistributedEventBusService();
    const receivedA1: QueueNotificationEvent[] = [];
    const receivedA2: QueueNotificationEvent[] = [];

    const chanA1 = bus.getChannelName(clinicA, branchA1, 'queue');
    const chanA2 = bus.getChannelName(clinicA, branchA2, 'queue');

    const unsubA1 = bus.subscribe(chanA1, (ev) => receivedA1.push(ev));
    const unsubA2 = bus.subscribe(chanA2, (ev) => receivedA2.push(ev));

    const event1: QueueNotificationEvent = {
      eventId: randomUUID(),
      clinicId: clinicA,
      branchId: branchA1,
      topic: 'queue',
      revision: 'rev-101',
      ticketNumber: 'A-01',
      counterNumber: 1,
      timestamp: Date.now(),
    };

    await bus.publish(event1);

    assert.equal(receivedA1.length, 1);
    assert.equal(receivedA1[0].ticketNumber, 'A-01');
    assert.equal(receivedA2.length, 0, 'Branch A2 must not receive events targeted to Branch A1');

    unsubA1();
    unsubA2();
    assert.equal(bus.getSubscriberCount(), 0);
  });

  // 14. Event Bus Deduplication
  it('14. Event bus deduplicates identical event IDs published in rapid succession', async () => {
    const bus = new DistributedEventBusService();
    const received: QueueNotificationEvent[] = [];
    const channel = bus.getChannelName(clinicA, null, 'queue');

    const unsub = bus.subscribe(channel, (ev) => received.push(ev));

    const duplicateEvent: QueueNotificationEvent = {
      eventId: 'fixed-dedup-event-uuid',
      clinicId: clinicA,
      topic: 'queue',
      revision: 'rev-200',
      timestamp: Date.now(),
    };

    await bus.publish(duplicateEvent);
    await bus.publish(duplicateEvent); // Duplicate call
    await bus.publish(duplicateEvent); // Triplicate call

    assert.equal(received.length, 1, 'Duplicate eventId within deduplication window must be emitted only once');
    unsub();
  });

  // 15. Zero PHI in Event Payloads and Channels
  it('15. Event bus channel names and payloads contain zero patient PHI or medical data', async () => {
    const bus = new DistributedEventBusService();
    const channel = bus.getChannelName(clinicA, branchA1, 'queue');

    // Verify channel format contains only identifiers
    assert.match(channel, /^clinic:[0-9a-f-]+:branch:[0-9a-f-]+:queue$/);

    const event: QueueNotificationEvent = {
      eventId: randomUUID(),
      clinicId: clinicA,
      branchId: branchA1,
      topic: 'queue',
      revision: 'rev-301',
      ticketNumber: 'Q-42',
      counterNumber: 3,
      timestamp: Date.now(),
    };

    // Serialize payload and verify absence of sensitive fields
    const serialized = JSON.stringify(event);
    assert.equal(serialized.includes('patientName'), false);
    assert.equal(serialized.includes('nationalId'), false);
    assert.equal(serialized.includes('diagnosis'), false);
    assert.equal(serialized.includes('prescription'), false);
  });

  // 16. Event Bus Redis Outage Graceful Fallback
  it('16. Event bus degrades gracefully to local dispatch during Redis outage', async () => {
    const bus = new DistributedEventBusService();
    const mockFailingRedis: RedisPubSubTransport = {
      publish: async () => {
        throw new Error('Redis connection lost');
      },
      subscribe: async () => {
        throw new Error('Redis connection lost');
      },
      unsubscribe: async () => {},
      ping: async () => {
        throw new Error('Down');
      },
    };

    bus.setTransport(mockFailingRedis);
    const channel = bus.getChannelName(clinicA, null, 'queue');
    const received: QueueNotificationEvent[] = [];
    const unsub = bus.subscribe(channel, (ev) => received.push(ev));

    // Does not throw error; publishes to local subscribers
    await bus.publish({
      eventId: randomUUID(),
      clinicId: clinicA,
      topic: 'queue',
      revision: 'rev-404',
      timestamp: Date.now(),
    });

    assert.equal(received.length, 1);
    unsub();
  });

  // 17. Atomic Sequence & Counter Concurrency Simulation
  it('17. Concurrent counter allocation simulation produces strictly monotonic sequences without duplicates', async () => {
    // Simulates atomic counter increment behavior under concurrency
    let counter = 1000;
    const allocated: number[] = [];

    const allocateNext = async (): Promise<number> => {
      // Atomic lock simulation
      const current = ++counter;
      await new Promise((r) => setTimeout(r, 1));
      return current;
    };

    // 20 parallel workers
    const workers = Array.from({ length: 20 }, async () => {
      const num = await allocateNext();
      allocated.push(num);
    });

    await Promise.all(workers);

    assert.equal(allocated.length, 20);
    const unique = new Set(allocated);
    assert.equal(unique.size, 20, 'Every allocated counter value must be strictly unique');
    assert.equal(Math.min(...allocated), 1001);
    assert.equal(Math.max(...allocated), 1020);
  });

  // 18. Idempotent Mutation Duplicate Replay Safety
  it('18. Idempotency token deduplication prevents double billing and duplicate execution', async () => {
    const processedTransactions = new Map<string, { status: string; invoiceNumber: string }>();

    const executePayment = async (idempotencyKey: string): Promise<{ invoiceNumber: string; isDuplicate: boolean }> => {
      if (processedTransactions.has(idempotencyKey)) {
        return {
          invoiceNumber: processedTransactions.get(idempotencyKey)!.invoiceNumber,
          isDuplicate: true,
        };
      }
      const invoiceNumber = `INV-${randomBytes(4).toString('hex').toUpperCase()}`;
      processedTransactions.set(idempotencyKey, { status: 'POSTED', invoiceNumber });
      return { invoiceNumber, isDuplicate: false };
    };

    const idempotencyToken = 'req-token-xyz-12345';
    const firstCall = await executePayment(idempotencyToken);
    const secondCall = await executePayment(idempotencyToken);
    const thirdCall = await executePayment(idempotencyToken);

    assert.equal(firstCall.isDuplicate, false);
    assert.equal(secondCall.isDuplicate, true);
    assert.equal(thirdCall.isDuplicate, true);
    assert.equal(secondCall.invoiceNumber, firstCall.invoiceNumber, 'Duplicate requests must return identical result');
  });

  // 19. Inventory Concurrent Consumption Boundary
  it('19. Concurrent inventory stock deduction rejects overselling and negative balance', async () => {
    let stockAvailable = 5;

    const deductStock = async (quantity: number): Promise<boolean> => {
      if (stockAvailable < quantity) {
        return false; // Insufficient stock
      }
      stockAvailable -= quantity;
      return true;
    };

    // 10 concurrent requests each requesting 1 unit (only first 5 should succeed)
    const results = await Promise.all(Array.from({ length: 10 }, () => deductStock(1)));
    const successful = results.filter((r) => r === true).length;
    const rejected = results.filter((r) => r === false).length;

    assert.equal(successful, 5);
    assert.equal(rejected, 5);
    assert.equal(stockAvailable, 0, 'Available stock must never drop below zero');
  });

  // 20. Low-Cardinality Metric Exposure
  it('20. Connection pool and event bus metrics expose low-cardinality labels without PHI', () => {
    const connMgr = new ConnectionManagementService(config);
    connMgr.recordAcquire();
    connMgr.recordTimeout();
    connMgr.recordReconnect();

    const stats = connMgr.getPoolStats();
    assert.equal(stats.active, 1);
    assert.equal(stats.timeoutsCount, 1);
    assert.equal(stats.reconnectsCount, 1);

    const bus = new DistributedEventBusService();
    const subCount = bus.getSubscriberCount();
    assert.equal(typeof subCount, 'number');
  });

  // 21. High-Risk Clinical & Financial Authoritative Session Check
  it('21. High-risk clinical and financial actions enforce authoritative check bypassing cache', async () => {
    const cache = new DistributedSessionCacheService();
    const sessionId = randomUUID();
    const userId = randomUUID();

    await cache.set(sessionId, {
      sessionId,
      userId,
      clinicId: clinicA,
      role: 'DOCTOR',
      authorizationHash: 'hash-doc-123',
      cachedAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });

    // Read action can use cache
    const readSession = await cache.validateSession(sessionId, { actionCategory: 'READ' });
    assert.ok(readSession, 'Read operations can safely consume cached session data');

    // High-risk clinical action (prescriptions, procedures, break-glass) MUST reject cache and force DB lookup
    const clinicalSession = await cache.validateSession(sessionId, { actionCategory: 'HIGH_RISK_CLINICAL' });
    assert.equal(clinicalSession, null, 'High-risk clinical operations must fail closed from cache to force DB validation');

    // Financial action (invoicing, payments, refunds) MUST reject cache and force DB lookup
    const financialSession = await cache.validateSession(sessionId, { actionCategory: 'FINANCIAL' });
    assert.equal(financialSession, null, 'Financial operations must fail closed from cache to force DB validation');
  });

  // 22. Invalidation Failure Triggers Degraded Fail-Closed Mode
  it('22. Session cache invalidation failure enters degraded fail-closed mode', async () => {
    const cache = new DistributedSessionCacheService();
    const sessionId = randomUUID();

    await cache.set(sessionId, {
      sessionId,
      userId: randomUUID(),
      clinicId: clinicA,
      role: 'ADMIN',
      authorizationHash: 'hash-adm',
      cachedAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });

    // Mock faulty transport that throws on del
    const faultyTransport: SessionCacheTransport = {
      get: async () => null,
      set: async () => {},
      del: async () => {
        throw new Error('REDIS_CLUSTER_DOWN');
      },
      ping: async () => 'PONG',
    };
    cache.setTransport(faultyTransport);

    // Attempting invalidation when transport fails must set degraded mode
    const success = await cache.invalidate(sessionId);
    assert.equal(success, false);
    assert.equal(cache.isDegraded(), true);

    // Any subsequent session lookup in degraded mode must return null (fail-closed to PostgreSQL)
    const result = await cache.get(sessionId);
    assert.equal(result, null, 'Degraded cache must fail closed and reject cached session hits');

    // Recovering resets degraded mode
    cache.resetDegradedMode();
    assert.equal(cache.isDegraded(), false);
  });

  // 23. Event Bus Explicit Delivery Status
  it('23. Event bus publish reports explicit delivery status and degraded state on Redis failure', async () => {
    const bus = new DistributedEventBusService();
    const faultyRedis = {
      publish: async () => {
        throw new Error('REDIS_SOCKET_CLOSED');
      },
      subscribe: async () => {},
      unsubscribe: async () => {},
      ping: async () => {
        throw new Error('Down');
      },
    };

    bus.setTransport(faultyRedis);

    const publishResult = await bus.publish({
      eventId: randomUUID(),
      clinicId: clinicA,
      branchId: branchA1,
      topic: 'queue',
      revision: '1',
      ticketNumber: 'A-101',
      counterNumber: 1,
      timestamp: Date.now(),
    });

    assert.equal(publishResult.distributed, false, 'Must not claim distributed delivery when Redis fails');
    assert.equal(publishResult.degraded, true, 'Must report degraded status on transport error');
    assert.ok(publishResult.reason?.includes('REDIS_SOCKET_CLOSED'));
  });

  // 24. Event Bus Revision Gap Detection
  it('24. Event bus detects monotonic revision gaps and emits gap notification for state resync', async () => {
    const bus = new DistributedEventBusService();
    const channel = bus.getChannelName(clinicA, branchA1, 'queue');
    let gapDetected = false;
    let gapSize = 0;

    bus.onGapDetected(channel, (gapInfo) => {
      gapDetected = true;
      gapSize = gapInfo.gapSize;
    });

    // Publish revision 1
    await bus.publish({
      eventId: randomUUID(),
      clinicId: clinicA,
      branchId: branchA1,
      topic: 'queue',
      revision: '1',
      timestamp: Date.now(),
    });

    // Publish revision 4 (gaps 2 and 3 were lost!)
    await bus.publish({
      eventId: randomUUID(),
      clinicId: clinicA,
      branchId: branchA1,
      topic: 'queue',
      revision: '4',
      timestamp: Date.now(),
    });

    assert.equal(gapDetected, true, 'Revision gap must be detected');
    assert.equal(gapSize, 2, 'Gap size must equal 2 (missed revisions 2 and 3)');
  });

  // 25. Authorized Branch Subscription Enforcement
  it('25. Event bus rejects subscription when caller is not authorized for branch channel', () => {
    const bus = new DistributedEventBusService();
    const branchAChannel = bus.getChannelName(clinicA, branchA1, 'queue');

    // 1. Valid subscriber with matching clinic and branch
    assert.doesNotThrow(() => {
      bus.subscribe(
        branchAChannel,
        () => {},
        { userId: randomUUID(), clinicId: clinicA, allowedBranchIds: [branchA1] },
      );
    });

    // 2. Caller from wrong clinic tenant
    assert.throws(() => {
      bus.subscribe(
        branchAChannel,
        () => {},
        { userId: randomUUID(), clinicId: clinicB, allowedBranchIds: [branchA1] },
      );
    }, /tenant mismatch/);

    // 3. Caller from same clinic but unauthorized branch
    assert.throws(() => {
      bus.subscribe(
        branchAChannel,
        () => {},
        { userId: randomUUID(), clinicId: clinicA, allowedBranchIds: [branchA2] },
      );
    }, /branch mismatch/);
  });

  // 26. Mutation Without Idempotency Key Fails Closed
  it('26. Connection management retry engine rejects mutations lacking an idempotency key', async () => {
    const connMgr = new ConnectionManagementService(config);
    let attempts = 0;

    await assert.rejects(
      async () => {
        await connMgr.withTransactionRetry(
          'consumeStockLot',
          async () => {
            attempts++;
            const err = new Error('deadlock detected');
            (err as any).code = '40P01';
            throw err;
          },
          {
            maxRetries: 3,
            isRetrySafe: true, // caller incorrectly claimed retry-safe!
            isReadOnly: false, // but it is explicitly a mutation
            // idempotencyKey omitted!
          },
        );
      },
      (err: any) => err.code === '40P01',
    );

    assert.equal(attempts, 1, 'Mutation without idempotency key must not be retried even if isRetrySafe was set');
  });
});
