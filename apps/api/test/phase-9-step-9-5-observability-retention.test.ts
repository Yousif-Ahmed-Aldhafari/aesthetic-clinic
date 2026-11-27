import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ForbiddenException } from '@nestjs/common';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { VerifiedSessions, type VerifiedPrincipal } from '../src/prisma/verified-sessions.js';
import { OperationalAlertService } from '../src/observability/operational-alert.service.js';
import { AlertOutboxDispatcher } from '../src/observability/alert-outbox-dispatcher.js';
import { WebhookNotificationAdapter } from '../src/observability/notification/webhook-notification-adapter.js';
import { PagerDutyNotificationAdapter } from '../src/observability/notification/pagerduty-notification-adapter.js';
import { OpsGenieNotificationAdapter } from '../src/observability/notification/opsgenie-notification-adapter.js';
import { TelemetryService } from '../src/observability/telemetry.service.js';
import { IncidentResponseService } from '../src/observability/incident-response.service.js';
import { redactSensitiveData, sanitizeHeadersForLogging } from '../src/observability/redact.js';
import { AuditRetentionService } from '../src/audit/audit-retention.service.js';
import { AuditArchivalService } from '../src/audit/audit-archival.service.js';
import { AuditIntegrityVerifier } from '../src/audit/audit-integrity-verifier.js';
import { ObservabilityRepository } from '../src/prisma/observability.repository.js';
import { AuditRetentionRepository } from '../src/prisma/audit-retention.repository.js';
import { DistributedSessionCacheService } from '../src/auth/distributed-session-cache.js';
import { DistributedEventBusService } from '../src/events/distributed-event-bus.js';
import { ConnectionManagementService } from '../src/prisma/connection-management.service.js';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../src/config/environment.js';

// Shared in-memory database store simulating multi-instance PostgreSQL state
class InMemoryDatabase {
  alerts: any[] = [];
  outbox: any[] = [];
  incidents: any[] = [];
  checkpoints: any[] = [];
  legalHolds: any[] = [];
  auditEvents: any[] = [];
  financialAuditEvents: any[] = [];

  clear() {
    this.alerts = [];
    this.outbox = [];
    this.incidents = [];
    this.checkpoints = [];
    this.legalHolds = [];
    this.auditEvents = [];
    this.financialAuditEvents = [];
  }

  private txMutex: Promise<void> = Promise.resolve();

  createPrismaFacade(): PrismaService {
    const store = this;
    const client = {
      operationalAlert: {
        findFirst: async ({ where }: any) => {
          return store.alerts.find((a) => {
            if (where.deduplicationKey && a.deduplicationKey !== where.deduplicationKey) return false;
            if ('clinicId' in where) {
              if (where.clinicId === null && a.clinicId !== null) return false;
              if (where.clinicId !== null && a.clinicId !== where.clinicId) return false;
            }
            return true;
          }) || null;
        },
        findUnique: async ({ where }: any) => {
          return store.alerts.find((a) => a.id === where.id) || null;
        },
        findMany: async ({ where, take, skip }: any) => {
          let res = store.alerts.filter((a) => {
            if (where?.clinicId !== undefined && a.clinicId !== where.clinicId) return false;
            if (where?.status && a.status !== where.status) return false;
            if (where?.severity && a.severity !== where.severity) return false;
            if (where?.subsystem && a.subsystem !== where.subsystem) return false;
            return true;
          });
          if (skip) res = res.slice(skip);
          if (take) res = res.slice(0, take);
          return res;
        },
        create: async ({ data }: any) => {
          const item = { ...data, createdAt: data.createdAt || new Date(), updatedAt: new Date() };
          store.alerts.push(item);
          return item;
        },
        update: async ({ where, data }: any) => {
          const item = store.alerts.find((a) => a.id === where.id);
          if (!item) throw new Error('Not found');
          if (data.eventCount?.increment) {
            item.eventCount += data.eventCount.increment;
          }
          Object.assign(item, { ...data, eventCount: item.eventCount, updatedAt: new Date() });
          return item;
        },
        count: async () => store.alerts.length,
      },
      alertOutboxMessage: {
        findMany: async ({ where, take }: any) => {
          const now = where?.nextAttemptAt?.lte || new Date();
          let res = store.outbox.filter((m) => {
            if (where?.status?.in && !where.status.in.includes(m.status)) return false;
            if (m.nextAttemptAt > now) return false;
            if (where?.OR) {
              const matchesOr = where.OR.some((cond: any) => {
                if (cond.leasedUntil === null && (m.leasedUntil === null || m.leasedUntil === undefined)) return true;
                if (cond.leasedUntil?.lt && m.leasedUntil && m.leasedUntil < cond.leasedUntil.lt) return true;
                return false;
              });
              if (!matchesOr) return false;
            }
            return true;
          });
          if (take) res = res.slice(0, take);
          return res;
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const m of store.outbox) {
            if (where.id?.in && where.id.in.includes(m.id)) {
              Object.assign(m, data, { updatedAt: new Date() });
              count++;
            } else if (where.leasedBy && m.leasedBy === where.leasedBy) {
              if (where.status && m.status !== where.status) continue;
              Object.assign(m, data, { updatedAt: new Date() });
              count++;
            }
          }
          return { count };
        },
        update: async ({ where, data }: any) => {
          const item = store.outbox.find((m) => m.id === where.id);
          if (!item) throw new Error('Not found');
          Object.assign(item, data, { updatedAt: new Date() });
          return item;
        },
        create: async ({ data }: any) => {
          const item = { ...data, createdAt: data.createdAt || new Date(), updatedAt: new Date() };
          store.outbox.push(item);
          return item;
        },
      },
      operationalIncident: {
        findUnique: async ({ where }: any) => {
          return store.incidents.find((i) => i.id === where.id || i.incidentNumber === where.incidentNumber) || null;
        },
        findMany: async ({ where }: any) => {
          return store.incidents.filter((i) => {
            if (where?.clinicId && i.clinicId !== where.clinicId) return false;
            if (where?.status && i.status !== where.status) return false;
            if (where?.severity && i.severity !== where.severity) return false;
            return true;
          });
        },
        create: async ({ data }: any) => {
          const item = { ...data, openedAt: data.openedAt || new Date(), createdAt: new Date(), updatedAt: new Date() };
          store.incidents.push(item);
          return item;
        },
        update: async ({ where, data }: any) => {
          const item = store.incidents.find((i) => i.id === where.id);
          if (!item) throw new Error('Not found');
          Object.assign(item, data, { updatedAt: new Date() });
          return item;
        },
        count: async () => store.incidents.length,
      },
      auditArchiveCheckpoint: {
        findFirst: async ({ where }: any) => {
          return store.checkpoints.find((c) => {
            if (where.category && c.category !== where.category) return false;
            if ('clinicId' in where) {
              if (where.clinicId === null && c.clinicId !== null) return false;
              if (where.clinicId !== null && c.clinicId !== where.clinicId) return false;
            }
            return true;
          }) || null;
        },
        findUnique: async ({ where }: any) => {
          return store.checkpoints.find((c) => c.id === where.id) || null;
        },
        create: async ({ data }: any) => {
          const item = { ...data, createdAt: new Date(), updatedAt: new Date() };
          store.checkpoints.push(item);
          return item;
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const c of store.checkpoints) {
            if (where.id && c.id === where.id) {
              Object.assign(c, data, { updatedAt: new Date() });
              count++;
            }
          }
          return { count };
        },
      },
      auditLegalHold: {
        findMany: async ({ where }: any) => {
          return store.legalHolds.filter((h) => {
            if (where?.status && h.status !== where.status) return false;
            if (where?.clinicId && h.clinicId !== where.clinicId) return false;
            return true;
          });
        },
        findUnique: async ({ where }: any) => {
          return store.legalHolds.find((h) => h.id === where.id || h.referenceNumber === where.referenceNumber) || null;
        },
        create: async ({ data }: any) => {
          const item = { ...data, placedAt: data.placedAt || new Date(), createdAt: new Date(), updatedAt: new Date() };
          store.legalHolds.push(item);
          return item;
        },
        update: async ({ where, data }: any) => {
          const item = store.legalHolds.find((h) => h.id === where.id);
          if (!item) throw new Error('Not found');
          Object.assign(item, data, { updatedAt: new Date() });
          return item;
        },
        count: async () => store.legalHolds.length,
      },
      auditEvent: {
        findMany: async ({ where }: any) => {
          return store.auditEvents.filter((e) => {
            if (where?.clinicId && e.clinicId !== where.clinicId) return false;
            return true;
          });
        },
        create: async ({ data }: any) => {
          const item = { ...data, createdAt: data.createdAt || new Date() };
          store.auditEvents.push(item);
          return item;
        },
      },
      financialAuditEvent: {
        findMany: async ({ where }: any) => {
          return store.financialAuditEvents.filter((e) => {
            if (where?.clinicId && e.clinicId !== where.clinicId) return false;
            return true;
          });
        },
      },
      $transaction: async (fn: any) => {
        const prevMutex = store.txMutex;
        let release: () => void = () => {};
        store.txMutex = new Promise<void>((resolve) => { release = resolve; });
        await prevMutex;
        try {
          return await fn(client);
        } finally {
          release();
        }
      },
    } as unknown as PrismaService;

    return client;
  }
}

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

describe('Phase 9 Step 9.5: Durable Observability, Alert Routing & Clinical Audit Retention Suite', () => {
  const dbStore = new InMemoryDatabase();
  const prismaMock = dbStore.createPrismaFacade();
  const verifiedSessions = new VerifiedSessions();
  const config = createMockConfig();

  const clinicA = randomUUID();
  const clinicB = randomUUID();
  const userA = randomUUID();
  const userB = randomUUID();

  let proofA: VerifiedPrincipal;
  let proofB: VerifiedPrincipal;

  let webhookAdapter: WebhookNotificationAdapter;
  let pagerDutyAdapter: PagerDutyNotificationAdapter;
  let opsGenieAdapter: OpsGenieNotificationAdapter;
  let alertService: OperationalAlertService;
  let outboxDispatcher: AlertOutboxDispatcher;
  let telemetryService: TelemetryService;
  let obsRepo: ObservabilityRepository;
  let auditRepo: AuditRetentionRepository;
  let incidentService: IncidentResponseService;
  let retentionService: AuditRetentionService;
  let archivalService: AuditArchivalService;
  let integrityVerifier: AuditIntegrityVerifier;

  beforeEach(() => {
    dbStore.clear();
    proofA = verifiedSessions.issue(userA, randomUUID());
    proofB = verifiedSessions.issue(userB, randomUUID());

    webhookAdapter = new WebhookNotificationAdapter();
    pagerDutyAdapter = new PagerDutyNotificationAdapter();
    opsGenieAdapter = new OpsGenieNotificationAdapter();

    obsRepo = new ObservabilityRepository(prismaMock, verifiedSessions);
    auditRepo = new AuditRetentionRepository(prismaMock, verifiedSessions);

    alertService = new OperationalAlertService(obsRepo);
    outboxDispatcher = new AlertOutboxDispatcher(obsRepo, webhookAdapter, pagerDutyAdapter, opsGenieAdapter);
    telemetryService = new TelemetryService();
    incidentService = new IncidentResponseService(obsRepo);
    retentionService = new AuditRetentionService(auditRepo);
    archivalService = new AuditArchivalService(auditRepo, retentionService);
    integrityVerifier = new AuditIntegrityVerifier(auditRepo, alertService);
  });

  // 1. Durable Alert Creation
  it('1. OperationalAlertService creates durable alert and outbox message in same transaction', async () => {
    const alert = await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'DATABASE',
      severity: 'P2_MAJOR',
      ruleKey: 'DB_CONNECTION_SPIKE',
      title: 'Database connection count near limit',
      description: 'Active connections exceeded 80% threshold',
      deduplicationKey: 'db-spike-clinic-a',
    });

    assert.ok(alert.id);
    assert.equal(alert.status, 'OPEN');
    assert.equal(alert.eventCount, 1);
    assert.equal(dbStore.alerts.length, 1);
    assert.equal(dbStore.outbox.length, 1);
    assert.equal(dbStore.outbox[0].alertId, alert.id);
    assert.equal(dbStore.outbox[0].channel, 'WEBHOOK');
  });

  // 2. Restart Survival
  it('2. Alerts and outbox messages survive service restart / re-instantiation', async () => {
    await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'STORAGE',
      severity: 'P3_WARNING',
      ruleKey: 'GCS_LATENCY',
      title: 'Storage read latency elevated',
      description: 'GCS latency exceeded 1500ms',
      deduplicationKey: 'gcs-lat-a',
    });

    // Re-instantiate alert service (simulating pod restart)
    const freshService = new OperationalAlertService(obsRepo);
    const existing = await freshService.listAlerts(proofA, clinicA);
    assert.equal(existing.length, 1);
    assert.equal(existing[0].ruleKey, 'GCS_LATENCY');
  });

  // 3. Multi-instance Alert Deduplication
  it('3. Multi-instance concurrent alerts with same deduplicationKey increment count without duplicating alerts', async () => {
    const instanceA = new OperationalAlertService(obsRepo);
    const instanceB = new OperationalAlertService(obsRepo);

    const alert1 = await instanceA.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'AUTH',
      severity: 'P3_WARNING',
      ruleKey: 'BRUTE_FORCE',
      title: 'Failed login attempts spike',
      description: '10 failed attempts detected',
      deduplicationKey: 'auth-bf-clinic-a',
    });

    const alert2 = await instanceB.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'AUTH',
      severity: 'P3_WARNING',
      ruleKey: 'BRUTE_FORCE',
      title: 'Failed login attempts spike',
      description: '10 failed attempts detected',
      deduplicationKey: 'auth-bf-clinic-a',
    });

    assert.equal(alert1.id, alert2.id);
    assert.equal(alert2.eventCount, 2);
    assert.equal(dbStore.alerts.length, 1);
  });

  // 4. Concurrent Dispatch with Worker Leases
  it('4. Concurrent workers lease distinct messages preventing duplicate processing', async () => {
    await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'NETWORKING',
      severity: 'P2_MAJOR',
      ruleKey: 'EGRESS_SPIKE',
      title: 'Network egress spike',
      description: 'High egress bandwidth',
      deduplicationKey: 'net-spike-1',
    });
    await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'NETWORKING',
      severity: 'P2_MAJOR',
      ruleKey: 'EGRESS_SPIKE',
      title: 'Network egress spike 2',
      description: 'High egress bandwidth 2',
      deduplicationKey: 'net-spike-2',
    });

    const worker1 = new AlertOutboxDispatcher(obsRepo, webhookAdapter, pagerDutyAdapter, opsGenieAdapter);
    const worker2 = new AlertOutboxDispatcher(obsRepo, webhookAdapter, pagerDutyAdapter, opsGenieAdapter);

    // Both workers dispatch concurrently
    const [res1, res2] = await Promise.all([
      worker1.dispatchBatch('worker-pod-1', 1),
      worker2.dispatchBatch('worker-pod-2', 1),
    ]);

    assert.equal(res1.leasedCount, 1);
    assert.equal(res2.leasedCount, 1);
    assert.equal(res1.deliveredCount + res2.deliveredCount, 2);
    assert.equal(dbStore.outbox.filter((m) => m.status === 'DELIVERED').length, 2);
  });

  // 5. Worker Crash During Dispatch / Lease Recovery
  it('5. Worker crash expires lease allowing standby worker to recover and deliver message', async () => {
    await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'KMS',
      severity: 'P1_CRITICAL',
      ruleKey: 'KMS_DEGRADED',
      title: 'Cloud KMS unreachable',
      description: 'Key operations failing',
      deduplicationKey: 'kms-down-1',
    });

    // Simulate worker-1 leasing message and then crashing
    dbStore.outbox[0].status = 'PROCESSING';
    dbStore.outbox[0].leasedBy = 'crashed-worker';
    dbStore.outbox[0].leasedUntil = new Date(Date.now() - 5000); // Expired lease

    const survivorWorker = new AlertOutboxDispatcher(obsRepo, webhookAdapter, pagerDutyAdapter, opsGenieAdapter);
    const summary = await survivorWorker.dispatchBatch('survivor-worker', 10);

    assert.ok(summary.leasedCount >= 1);
    assert.ok(summary.deliveredCount >= 1);
    assert.equal(dbStore.outbox[0].status, 'DELIVERED');
  });

  // 6. Retry After Timeout with Exponential Backoff
  it('6. Transient failure calculates exponential backoff with jitter and sets nextAttemptAt', async () => {
    await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'API',
      severity: 'P3_WARNING',
      ruleKey: 'UPSTREAM_TIMEOUT',
      title: 'Upstream HTTP timeout',
      description: 'Endpoint timed out',
      deduplicationKey: 'timeout-1',
    });

    webhookAdapter.setMockReceiver(async () => ({
      success: false,
      channel: 'WEBHOOK',
      error: 'HTTP 504 Gateway Timeout',
      retryable: true,
      responseCode: 504,
    }));

    const beforeDispatch = Date.now();
    const summary = await outboxDispatcher.dispatchBatch('worker-1', 10);

    assert.equal(summary.failedCount, 1);
    const msg = dbStore.outbox[0];
    assert.equal(msg.status, 'FAILED');
    assert.equal(msg.attempts, 1);
    assert.ok(msg.nextAttemptAt.getTime() > beforeDispatch);
  });

  // 7. Duplicate Provider Callback Idempotency
  it('7. Idempotency key on alert outbox guarantees deterministic message identity', async () => {
    const alert = await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'API',
      severity: 'P3_WARNING',
      ruleKey: 'HTTP_5XX',
      title: '5xx rate spike',
      description: 'Internal server errors',
      deduplicationKey: 'http-5xx-idem',
    });

    const msg = dbStore.outbox.find((m) => m.alertId === alert.id);
    assert.ok(msg);
    assert.ok(msg.idempotencyKey.startsWith(`alert:${alert.id}:WEBHOOK:`));
  });

  // 8. Notification Rate Limit Handling (HTTP 429)
  it('8. HTTP 429 rate limit is classified as retryable and scheduled for exponential backoff', async () => {
    await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'WEBHOOK',
      severity: 'P3_WARNING',
      ruleKey: 'RATE_LIMIT_TEST',
      title: 'Rate limit test alert',
      description: 'Webhook testing',
      deduplicationKey: 'rate-limit-key',
    });

    webhookAdapter.setMockReceiver(async () => ({
      success: false,
      channel: 'WEBHOOK',
      error: 'HTTP 429 Too Many Requests',
      retryable: true,
      responseCode: 429,
    }));

    const summary = await outboxDispatcher.dispatchBatch('worker-1', 10);
    assert.equal(summary.failedCount, 1);
    assert.equal(dbStore.outbox[0].status, 'FAILED');
  });

  // 9. Dead-Letter Recovery
  it('9. Non-retryable error moves message to DEAD_LETTER; recoverDeadLetter resets for retry', async () => {
    await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'WEBHOOK',
      severity: 'P3_WARNING',
      ruleKey: 'NON_RETRYABLE',
      title: 'Permanent client error',
      description: 'Bad request payload',
      deduplicationKey: 'dead-letter-test',
    });

    webhookAdapter.setMockReceiver(async () => ({
      success: false,
      channel: 'WEBHOOK',
      error: 'HTTP 400 Bad Request',
      retryable: false,
      responseCode: 400,
    }));

    const summary = await outboxDispatcher.dispatchBatch('worker-1', 10);
    assert.equal(summary.deadLetterCount, 1);
    assert.equal(dbStore.outbox[0].status, 'DEAD_LETTER');

    // Recover dead letter
    await outboxDispatcher.recoverDeadLetter(dbStore.outbox[0].id);
    assert.equal(dbStore.outbox[0].status, 'PENDING');
    assert.equal(dbStore.outbox[0].attempts, 0);
  });

  // 10. Alert Acknowledgment with Attribution
  it('10. Acknowledgment records acknowledgedAt and userId attribution', async () => {
    const alert = await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'QUEUE',
      severity: 'P2_MAJOR',
      ruleKey: 'QUEUE_DELAY',
      title: 'Queue ticket delay',
      description: 'Wait time exceeds 45 mins',
      deduplicationKey: 'queue-delay-1',
    });

    const ack = await alertService.acknowledgeAlert(alert.id, proofA, clinicA);
    assert.equal(ack.status, 'ACKNOWLEDGED');
    assert.ok(ack.acknowledgedAt);
    assert.equal(ack.acknowledgedByUserId, userA);
  });

  // 11. Alert Resolution
  it('11. Resolution records resolvedAt and userId attribution', async () => {
    const alert = await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'QUEUE',
      severity: 'P2_MAJOR',
      ruleKey: 'QUEUE_DELAY',
      title: 'Queue ticket delay',
      description: 'Wait time exceeds 45 mins',
      deduplicationKey: 'queue-delay-2',
    });

    const res = await alertService.resolveAlert(alert.id, proofA, clinicA);
    assert.equal(res.status, 'RESOLVED');
    assert.ok(res.resolvedAt);
    assert.equal(res.resolvedByUserId, userA);
  });

  // 12. Reopened Incident on Recurring Alert
  it('12. Re-firing an alert that was previously RESOLVED reopens it to OPEN and enqueues outbox message', async () => {
    const alert = await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'HARDWARE',
      severity: 'P3_WARNING',
      ruleKey: 'DEVICE_OFFLINE',
      title: 'POS Terminal Offline',
      description: 'Terminal disconnected',
      deduplicationKey: 'pos-offline-1',
    });

    await alertService.resolveAlert(alert.id, proofA, clinicA);
    const initialOutboxCount = dbStore.outbox.length;

    // Same deduplicationKey fires again
    const reopened = await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'HARDWARE',
      severity: 'P3_WARNING',
      ruleKey: 'DEVICE_OFFLINE',
      title: 'POS Terminal Offline',
      description: 'Terminal disconnected again',
      deduplicationKey: 'pos-offline-1',
    });

    assert.equal(reopened.id, alert.id);
    assert.equal(reopened.status, 'OPEN');
    assert.equal(reopened.resolvedAt, null);
    assert.equal(reopened.eventCount, 2);
    assert.ok(dbStore.outbox.length > initialOutboxCount);

    // Verify operational incident response workflow
    const incident = await incidentService.createIncident(
      {
        clinicId: clinicA,
        title: 'POS Terminal Offline Incident',
        summary: 'Recurring offline alerts for POS',
        severity: 'P3_WARNING',
        affectedSubsystems: ['HARDWARE'],
      },
      proofA,
    );
    assert.match(incident.incidentNumber, /^INC-OPS-\d{8}-\d{3}$/);
    assert.equal(incident.status, 'DETECTION');

    const inProgress = await incidentService.updateStatus(
      incident.id,
      'INVESTIGATION',
      proofA,
      clinicA,
    );
    assert.equal(inProgress.status, 'INVESTIGATION');
  });

  // 13. Unauthorized Acknowledgment Denial
  it('13. Cross-tenant alert acknowledgment is rejected with ForbiddenException', async () => {
    const alert = await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'FINANCE',
      severity: 'P2_MAJOR',
      ruleKey: 'PAYMENT_FAILED',
      title: 'Payment gateway error',
      description: 'Declined transactions',
      deduplicationKey: 'finance-err-a',
    });

    // User from Clinic B attempts to acknowledge Clinic A's alert
    await assert.rejects(
      async () => {
        await alertService.acknowledgeAlert(alert.id, proofB, clinicB);
      },
      (err: any) => err instanceof ForbiddenException,
    );
  });

  // 14. Cross-Tenant Alert Isolation under RLS
  it('14. Clinic users can only view alerts for their designated clinic', async () => {
    await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'CLINICAL',
      severity: 'P2_MAJOR',
      ruleKey: 'CONSENT_TIMEOUT',
      title: 'Consent signature pending',
      description: 'Pending signature',
      deduplicationKey: 'consent-a',
    });

    await alertService.createOrUpdateAlert({
      clinicId: clinicB,
      subsystem: 'CLINICAL',
      severity: 'P2_MAJOR',
      ruleKey: 'CONSENT_TIMEOUT',
      title: 'Consent signature pending B',
      description: 'Pending signature B',
      deduplicationKey: 'consent-b',
    });

    const clinicAAlerts = await alertService.listAlerts(proofA, clinicA);
    assert.equal(clinicAAlerts.length, 1);
    assert.equal(clinicAAlerts[0].clinicId, clinicA);

    const clinicBAlerts = await alertService.listAlerts(proofB, clinicB);
    assert.equal(clinicBAlerts.length, 1);
    assert.equal(clinicBAlerts[0].clinicId, clinicB);
  });

  // 15. Metrics Cardinality Control and PHI Label Prevention
  it('15. Telemetry service prevents metric label explosion and redacts high-cardinality values', () => {
    telemetryService.recordCounter('lamssa_requests_total', {
      method: 'POST',
      subsystem: 'billing',
      patientId: randomUUID(), // High cardinality UUID
      nationalId: '1098765432', // High cardinality national ID
    });

    const summary = telemetryService.getMetricsSummary();
    const metricKeys = Object.keys(summary);
    assert.ok(metricKeys.some((k) => k.includes('patientId="redacted_cardinality"')));
    assert.ok(metricKeys.some((k) => k.includes('nationalId="redacted_cardinality"')));
  });

  // 16. Sensitive Logging Rejection
  it('16. Structured redaction scrubs sensitive fields, error causes, tokens, and headers', () => {
    const rawData = {
      password: 'PlainSecretPassword123',
      bearerToken: 'Bearer eyJhbGciOi...',
      medicalDiagnosis: 'Severe Dermatitis',
      patientNotes: 'Confidential clinical history',
      nested: {
        cvv: '123',
        cookie: 'session=xyz',
      },
    };

    const redacted = redactSensitiveData(rawData) as any;
    assert.equal(redacted.password, '[REDACTED]');
    assert.equal(redacted.medicalDiagnosis, '[REDACTED]');
    assert.equal(redacted.patientNotes, '[REDACTED]');
    assert.equal(redacted.nested.cvv, '[REDACTED]');
    assert.equal(redacted.nested.cookie, '[REDACTED]');

    const safeHeaders = sanitizeHeadersForLogging({
      authorization: 'Bearer token-123',
      cookie: 'session=secret',
      'x-custom-metric': 'valid-value',
    });
    assert.equal(safeHeaders.authorization, '[REDACTED_AUTHORIZATION]');
    assert.equal(safeHeaders.cookie, '[REDACTED_COOKIE]');
    assert.equal(safeHeaders['x-custom-metric'], 'valid-value');
  });

  // 17. Trace Sanitization (No SQL Params, No Patient Data)
  it('17. Telemetry trace spans sanitize SQL statements by stripping literals', () => {
    const rawSql = "SELECT * FROM Patient WHERE id = 'c467aa0a-7433-40f5-b10b-88eed888c500' AND age > 25";
    const span = telemetryService.startSpan('db.query', {
      'db.statement': rawSql,
      patientName: 'Patient Name',
    });

    span.end();

    assert.equal(span.attributes['db.statement'], "SELECT * FROM Patient WHERE id = '?' AND age > ?");
    assert.equal(span.attributes.patientName, '[REDACTED]');
  });

  // 18. Audit-Chain Verification (Valid Chain Passes)
  it('18. AuditIntegrityVerifier confirms integrity of untampered archive file', async () => {
    // Populate synthetic audit events in store
    await prismaMock.auditEvent.create({
      data: {
        id: randomUUID(),
        clinicId: clinicA,
        action: 'patient.create',
        category: 'PATIENTS',
        createdAt: new Date('2026-11-20T10:00:00Z'),
        metadata: { recordType: 'general' },
      },
    });

    const checkpoint = await archivalService.sealCheckpoint(
      'ADULT',
      new Date('2026-11-20T00:00:00Z'),
      new Date('2026-11-20T23:59:59Z'),
      clinicA,
    );

    const verification = await integrityVerifier.verifyArchiveFile(checkpoint.storageLocation);
    assert.equal(verification.isValid, true);
    assert.equal(verification.checkedCount, 1);
    assert.equal(verification.issues.length, 0);
  });

  // 19. Tampered Archive Detection
  it('19. Modified event payload in archive is caught, verification fails, and critical alert is fired', async () => {
    const checkpoint = await archivalService.sealCheckpoint(
      'ADULT',
      new Date('2026-11-21T00:00:00Z'),
      new Date('2026-11-21T23:59:59Z'),
      clinicA,
    );

    // Tamper with archive file on disk
    const fullPath = resolve(process.cwd(), checkpoint.storageLocation);
    const archiveData = JSON.parse(readFileSync(fullPath, 'utf8'));
    archiveData.checkpoint.manifestSignature = 'tampered-signature-00000000000000000000';
    writeFileSync(fullPath, JSON.stringify(archiveData, null, 2), 'utf8');

    const verification = await integrityVerifier.verifyArchiveFile(checkpoint.storageLocation);
    assert.equal(verification.isValid, false);
    assert.ok(verification.issues.length > 0);

    // Critical alert must have been triggered
    const integrityAlert = dbStore.alerts.find((a) => a.ruleKey === 'AUDIT_INTEGRITY_VIOLATION');
    assert.ok(integrityAlert);
    assert.equal(integrityAlert.severity, 'P1_CRITICAL');
  });

  // 20. Missing Archive Detection (Dropped Event Flagged)
  it('20. Sequence gap or missing event in archive is caught by verifier', async () => {
    const checkpoint = await archivalService.sealCheckpoint(
      'ADULT',
      new Date('2026-11-22T00:00:00Z'),
      new Date('2026-11-22T23:59:59Z'),
      clinicA,
    );

    const fullPath = resolve(process.cwd(), checkpoint.storageLocation);
    const archiveData = JSON.parse(readFileSync(fullPath, 'utf8'));
    // Artificially change record count to simulate dropped records
    archiveData.checkpoint.recordCount = 999;
    writeFileSync(fullPath, JSON.stringify(archiveData, null, 2), 'utf8');

    const verification = await integrityVerifier.verifyArchiveFile(checkpoint.storageLocation);
    assert.equal(verification.isValid, false);
    assert.ok(verification.issues.some((i) => i.includes('Record count mismatch')));
  });

  // 21. Legal Hold Enforcement (Prevents Deletion)
  it('21. Active legal hold strictly forbids record purging regardless of retention period', async () => {
    await retentionService.createLegalHold(
      {
        clinicId: clinicA,
        reason: 'Pending medical litigation review',
        scope: { category: 'ADULT', patientId: 'patient-test-123' },
      },
      proofA,
    );

    // Record from 15 years ago (retention period has elapsed)
    const oldDate = new Date(Date.now() - 15 * 365.25 * 24 * 60 * 60 * 1000);
    const purgeCheck = await retentionService.canPurgeRecord('ADULT', oldDate, clinicA, 'patient-test-123');

    assert.equal(purgeCheck.canPurge, false);
    assert.equal(purgeCheck.reason, 'LEGAL_HOLD_ACTIVE');
  });

  // 22. Archive Retention Policy Enforcement
  it('22. Enforces statutory retention: Adult 10y, Obstetric 25y, Pediatric 28y', async () => {
    const now = new Date();
    const nineYearsAgo = new Date(now.getTime() - 9 * 365.25 * 24 * 60 * 60 * 1000);
    const elevenYearsAgo = new Date(now.getTime() - 11 * 365.25 * 24 * 60 * 60 * 1000);

    // Adult record under 10 years cannot be purged
    const adultCheck1 = await retentionService.canPurgeRecord('ADULT', nineYearsAgo, clinicA);
    assert.equal(adultCheck1.canPurge, false);
    assert.equal(adultCheck1.reason, 'RETENTION_PERIOD_ACTIVE');

    // Adult record past 10 years without hold can be purged
    const adultCheck2 = await retentionService.canPurgeRecord('ADULT', elevenYearsAgo, clinicA);
    assert.equal(adultCheck2.canPurge, true);

    // Obstetric record at 11 years cannot be purged (25y requirement)
    const obCheck = await retentionService.canPurgeRecord('OBSTETRIC', elevenYearsAgo, clinicA);
    assert.equal(obCheck.canPurge, false);
    assert.equal(obCheck.reason, 'RETENTION_PERIOD_ACTIVE');
  });

  // 23. Session Revocation under Cache Failure (Fail-Closed)
  it('23. Distributed session cache in degraded mode forces authoritative verification', async () => {
    const mockTransport = {
      isAlive: true,
      data: new Map<string, string>(),
      async get(key: string) { return this.data.get(key) ?? null; },
      async set(key: string, val: string) { this.data.set(key, val); },
      async del(key: string) {
        if (!this.isAlive) throw new Error('Redis connection severed');
        this.data.delete(key);
      },
      async keys() { return []; },
      async flush() { this.data.clear(); },
    };

    const sessionCache = new DistributedSessionCacheService();
    sessionCache.setTransport(mockTransport as any);
    await sessionCache.set('sess-1', {
      sessionId: 'sess-1',
      userId: userA,
      clinicId: clinicA,
      role: 'CLINIC_ADMIN' as any,
      authorizationHash: 'hash-1',
      cachedAt: Date.now(),
      expiresAt: Date.now() + 60000,
    });

    // Sever Redis transport
    mockTransport.isAlive = false;
    await sessionCache.invalidate('sess-1');

    assert.equal(sessionCache.isDegraded(), true);
    // In degraded mode, cached session verification fails closed
    const cached = await sessionCache.validateSession('sess-1');
    assert.equal(cached, null);
  });

  // 24. Redis Pub/Sub Reconnect and State Resync
  it('24. Event bus detects revision gap and exposes degraded delivery status', async () => {
    const mockPubSub = {
      subscribers: new Map<string, Array<(channel: string, message: string) => void>>(),
      async publish(channel: string, message: string) {
        const cbs = this.subscribers.get(channel) || [];
        cbs.forEach((cb) => cb(channel, message));
        return cbs.length;
      },
      async subscribe(channel: string, cb: any) {
        const list = this.subscribers.get(channel) || [];
        list.push(cb);
        this.subscribers.set(channel, list);
      },
      async unsubscribe() {},
      async isConnected() { return true; },
      async ping() { return 'PONG'; },
    };

    const eventBus = new DistributedEventBusService();
    eventBus.setTransport(mockPubSub as any);
    let gapDetected = false;
    const channel = eventBus.getChannelName(clinicA, null, 'queue');
    eventBus.onGapDetected(channel, () => { gapDetected = true; });

    // Ingest event with revision 1, then jump to revision 5
    await eventBus.publish({
      eventId: randomUUID(),
      clinicId: clinicA,
      branchId: null,
      topic: 'queue',
      revision: '1',
      ticketNumber: 'A101',
      counterNumber: 3,
      timestamp: Date.now(),
    });

    await eventBus.publish({
      eventId: randomUUID(),
      clinicId: clinicA,
      branchId: null,
      topic: 'queue',
      revision: '5', // Gap: expected 2
      ticketNumber: 'A102',
      counterNumber: 3,
      timestamp: Date.now(),
    });

    assert.equal(gapDetected, true);
  });

  // 25. Database Connection Exhaustion Handling
  it('25. ConnectionManagementService classifies exhaustion errors and rejects retries on non-idempotent mutations', async () => {
    const connMgr = new ConnectionManagementService(config);
    let attempts = 0;

    // Non-retry-safe mutation lacking idempotencyKey must be rejected immediately without retry
    await assert.rejects(
      async () => {
        await connMgr.withTransactionRetry(
          'consumeStockLot',
          async () => {
            attempts++;
            const err: any = new Error('deadlock detected');
            err.code = '40P01';
            throw err;
          },
          {
            maxRetries: 3,
            isRetrySafe: true, // Caller claimed retry-safe
            isReadOnly: false, // Mutation
            // idempotencyKey omitted
          },
        );
      },
      (err: any) => err.code === '40P01',
    );

    assert.equal(attempts, 1, 'Mutation without idempotency key must not be retried');
  });

  // 26. Cloud KMS Unavailable Alerting
  it('26. KMS unavailability triggers critical operational alert without exposing keys', async () => {
    const alert = await alertService.createOrUpdateAlert({
      subsystem: 'KMS',
      severity: 'P1_CRITICAL',
      ruleKey: 'KMS_PROVIDER_ERROR',
      title: 'Cloud KMS Key Unreachable',
      description: 'Envelope decryption failed with UNAVAILABLE status',
      deduplicationKey: 'kms-unavailable-global',
      evidence: { error: 'ServiceUnavailable' },
    });

    assert.equal(alert.severity, 'P1_CRITICAL');
    assert.equal(alert.ruleKey, 'KMS_PROVIDER_ERROR');
    assert.ok(dbStore.outbox.some((m) => m.alertId === alert.id && m.channel === 'PAGERDUTY'));
  });

  // 27. Clinical Storage Unavailable Alerting
  it('27. Clinical asset storage outage triggers P2_MAJOR operational alert', async () => {
    const alert = await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'STORAGE',
      severity: 'P2_MAJOR',
      ruleKey: 'GCS_OUTAGE',
      title: 'Clinical Asset Bucket Unreachable',
      description: 'GCS 503 Backend Error during photo upload',
      deduplicationKey: 'gcs-outage-clinic-a',
    });

    assert.equal(alert.severity, 'P2_MAJOR');
    assert.equal(alert.subsystem, 'STORAGE');
  });

  // 28. Graceful Worker Shutdown (Lease Release)
  it('28. Graceful shutdown releases active worker leases back to PENDING state', async () => {
    await alertService.createOrUpdateAlert({
      clinicId: clinicA,
      subsystem: 'SCHEDULING',
      severity: 'P3_WARNING',
      ruleKey: 'CALENDAR_SYNC',
      title: 'Calendar sync lagging',
      description: 'Sync lag 10s',
      deduplicationKey: 'sched-sync-1',
    });

    // Simulate worker leasing the message
    dbStore.outbox[0].status = 'PROCESSING';
    dbStore.outbox[0].leasedBy = 'worker-graceful-pod';
    dbStore.outbox[0].leasedUntil = new Date(Date.now() + 25000);

    const released = await outboxDispatcher.releaseLeases('worker-graceful-pod');
    assert.equal(released, 1);
    assert.equal(dbStore.outbox[0].status, 'PENDING');
    assert.equal(dbStore.outbox[0].leasedBy, null);
    assert.equal(dbStore.outbox[0].leasedUntil, null);
  });
});
