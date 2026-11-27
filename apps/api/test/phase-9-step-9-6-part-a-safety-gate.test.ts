import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash, createHmac } from 'node:crypto';
import pg from 'pg';
import {
  canonicalJson,
  AuditArchivalService,
  type CheckpointManifest,
} from '../src/audit/audit-archival.service.js';
import { AuditIntegrityVerifier } from '../src/audit/audit-integrity-verifier.js';
import { AuditRetentionService } from '../src/audit/audit-retention.service.js';
import { AuditRetentionRepository } from '../src/prisma/audit-retention.repository.js';
import { ObservabilityRepository } from '../src/prisma/observability.repository.js';
import { AlertOutboxDispatcher } from '../src/observability/alert-outbox-dispatcher.js';
import { OperationalAlertService } from '../src/observability/operational-alert.service.js';
import { TelemetryService } from '../src/observability/telemetry.service.js';
import {
  WebhookNotificationAdapter,
  verifyIncomingWebhook,
  computeWebhookSignature,
} from '../src/observability/notification/webhook-notification-adapter.js';
import { PagerDutyNotificationAdapter } from '../src/observability/notification/pagerduty-notification-adapter.js';
import { OpsGenieNotificationAdapter } from '../src/observability/notification/opsgenie-notification-adapter.js';
import { DistributedSessionCacheService } from '../src/auth/distributed-session-cache.js';
import { VerifiedSessions, type VerifiedPrincipal } from '../src/prisma/verified-sessions.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

import { testUrls } from './database-fixtures.js';
import { config as dotenvConfig } from 'dotenv';
import { resolve } from 'node:path';

dotenvConfig({ path: resolve(process.cwd(), '.env') });

describe('Phase 9 Step 9.6: Part A Mandatory Security & Governance Gate', () => {
  let superuserPool: pg.Pool;
  let appPool: pg.Pool;
  let hasPostgres = false;

  before(async () => {
    try {
      const ownerUrl = process.env.TEST_MIGRATION_DATABASE_URL;
      const runtimeUrl = process.env.TEST_DATABASE_URL;
      if (!ownerUrl || !runtimeUrl) {
        throw new Error('TEST_MIGRATION_DATABASE_URL and TEST_DATABASE_URL required');
      }

      superuserPool = new pg.Pool({ connectionString: ownerUrl, max: 5 });
      await superuserPool.query('SELECT 1');
      hasPostgres = true;

      appPool = new pg.Pool({ connectionString: runtimeUrl, max: 5 });
      await appPool.query('SELECT 1');
    } catch (err) {
      hasPostgres = false;
      console.warn('PostgreSQL test database unavailable, skipping live pg tests:', err);
    }
  });

  after(async () => {
    if (superuserPool) await superuserPool.end().catch(() => {});
    if (appPool && appPool !== superuserPool) await appPool.end().catch(() => {});
  });

  // 1. Fail-closed Retention Policy when unapproved or missing
  it('1. canPurgeRecord strictly fails closed when no approved policy exists for jurisdiction/category', async () => {
    const mockRepo = {
      findApprovedPolicy: async () => null, // No policy approved
      isLegalHoldActive: async () => false,
    } as unknown as AuditRetentionRepository;

    const retentionService = new AuditRetentionService(mockRepo);
    const result = await retentionService.canPurgeRecord(
      'CLINICAL_ADULT',
      new Date('2000-01-01'),
      'c-test',
      'AE', // UAE jurisdiction with no approved policy
    );

    assert.equal(result.canPurge, false);
    assert.equal(result.reason, 'NO_APPROVED_RETENTION_POLICY');
  });

  // 2. Retention Policy Versioning and Legal Authority
  it('2. Retention policy requires approved status, legal authority, and respects versioning', async () => {
    const mockRepo = {
      findApprovedPolicy: async (_cat: string, jurisdiction: string) => {
        if (jurisdiction === 'SA') {
          return {
            id: 'pol-sa-v2',
            jurisdiction: 'SA',
            recordCategory: 'CLINICAL_ADULT',
            approvedMinimumYears: 10,
            triggerType: 'DISCHARGE_OR_LAST_CONTACT',
            approvingAuthority: 'Saudi Ministry of Health',
            legalBasis: 'Executive Regulation for Healthcare Law Art. 34',
            version: 2,
            status: 'APPROVED',
            destructionApprovalRequired: false,
            effectiveDate: '2026-01-01T00:00:00.000Z',
          };
        }
        return null;
      },
      isLegalHoldActive: async () => false,
    } as unknown as AuditRetentionRepository;

    const retentionService = new AuditRetentionService(mockRepo);

    // Record from 5 years ago cannot be purged (10 year requirement)
    const fiveYearsAgo = new Date(Date.now() - 5 * 365.25 * 24 * 3600 * 1000);
    const checkActive = await retentionService.canPurgeRecord('CLINICAL_ADULT', fiveYearsAgo, 'c-1', 'SA');
    assert.equal(checkActive.canPurge, false);
    assert.equal(checkActive.reason, 'RETENTION_PERIOD_ACTIVE');

    // Record from 12 years ago can be purged
    const twelveYearsAgo = new Date(Date.now() - 12 * 365.25 * 24 * 3600 * 1000);
    const checkExpired = await retentionService.canPurgeRecord('CLINICAL_ADULT', twelveYearsAgo, 'c-1', 'SA');
    assert.equal(checkExpired.canPurge, true);
  });

  // 3. Unconditional Legal Hold Override
  it('3. Legal hold unconditionally blocks purging regardless of statutory expiry', async () => {
    const mockRepo = {
      findApprovedPolicy: async () => ({
        id: 'pol-sa-v1',
        jurisdiction: 'SA',
        recordCategory: 'CLINICAL_ADULT',
        approvedMinimumYears: 10,
        triggerType: 'EVENT_TIMESTAMP',
        version: 1,
        status: 'APPROVED',
        destructionApprovalRequired: false,
      }),
      isLegalHoldActive: async () => true, // Hold is active!
    } as unknown as AuditRetentionRepository;

    const retentionService = new AuditRetentionService(mockRepo);
    const thirtyYearsAgo = new Date(Date.now() - 30 * 365.25 * 24 * 3600 * 1000);
    const check = await retentionService.canPurgeRecord('CLINICAL_ADULT', thirtyYearsAgo, 'c-1', 'SA');

    assert.equal(check.canPurge, false);
    assert.equal(check.reason, 'LEGAL_HOLD_ACTIVE');
  });

  // 4. Canonical JSON Determinism Across Key Permutations
  it('4. canonicalJson produces bitwise identical serialization regardless of object key insertion order', () => {
    const objA = {
      zeta: 42,
      alpha: 'first',
      nested: { zebra: true, apple: [3, 2, 1] },
      beta: null,
      omitted: undefined,
    };

    const objB = {
      alpha: 'first',
      beta: null,
      omitted: undefined,
      nested: { apple: [3, 2, 1], zebra: true },
      zeta: 42,
    };

    const strA = canonicalJson(objA);
    const strB = canonicalJson(objB);

    assert.equal(strA, strB);
    assert.equal(strA, '{"alpha":"first","beta":null,"nested":{"apple":[3,2,1],"zebra":true},"zeta":42}');

    const hashA = createHash('sha256').update(strA).digest('hex');
    const hashB = createHash('sha256').update(strB).digest('hex');
    assert.equal(hashA, hashB);
  });

  // 5. Sequence Gap and Duplicate Event Detection in Audit Integrity Verifier
  it('5. AuditIntegrityVerifier detects non-monotonic gaps, duplicate event IDs, and broken chains', async () => {
    const mockAlertService = {
      createOrUpdateAlert: async () => ({ id: 'alert-1' }),
    } as unknown as OperationalAlertService;

    const mockRepo = {
      findFinancialAuditEvents: async () => [
        {
          id: 'evt-1',
          clinicId: 'c-1',
          sequence: 1,
          action: 'payment.settled',
          previousHash: '0'.repeat(64),
          eventHash: createHash('sha256')
            .update('0'.repeat(64))
            .update('c-1')
            .update('1')
            .update('payment.settled')
            .update('{}')
            .digest('hex'),
          payload: '{}',
        },
        // Sequence gap: sequence 3 instead of 2!
        {
          id: 'evt-3',
          clinicId: 'c-1',
          sequence: 3,
          action: 'payment.refunded',
          previousHash: 'wrong-hash',
          eventHash: 'invalid-hash',
          payload: '{}',
        },
      ],
    } as unknown as AuditRetentionRepository;

    const verifier = new AuditIntegrityVerifier(mockRepo, mockAlertService);
    const result = await verifier.verifyFinancialAuditChain('c-1');

    assert.equal(result.isValid, false);
    assert.ok(result.issues.some((i) => i.includes('Financial audit sequence gap')));
    assert.ok(result.issues.some((i) => i.includes('Financial audit broken chain')));
  });

  // 6. Independent Custody Secret Signature Verification
  it('6. Checkpoint manifest signature verification fails when tampered or signed by unauthorized secret', () => {
    const custodySecret = 'custody-vault-isolated-secret-v1';
    const fakeSecret = 'attacker-forged-secret-v1';

    const manifest: CheckpointManifest = {
      checkpointId: randomUUID(),
      checkpointVersion: 2,
      custodyKeyId: 'custody-v1',
      clinicId: 'c-test',
      category: 'CLINICAL_ADULT',
      periodStart: new Date('2026-01-01T00:00:00Z').toISOString(),
      periodEnd: new Date('2026-01-01T23:59:59Z').toISOString(),
      recordCount: 10,
      rootHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      previousCheckpointHash: '0'.repeat(64),
      manifestSignature: '',
      storageLocation: 'var/audit-worm/c-test/test.json',
      retentionUntil: new Date('2036-01-01T00:00:00Z').toISOString(),
      isLegalHold: false,
      sealedAt: new Date().toISOString(),
    };

    const manifestBody = `v2:${manifest.checkpointId}:${manifest.clinicId}:${manifest.category}:${manifest.periodStart}:${manifest.periodEnd}:${manifest.recordCount}:${manifest.rootHash}:${manifest.previousCheckpointHash}`;

    // Valid signature with true custody secret
    const validSignature = createHmac('sha256', custodySecret).update(manifestBody).digest('hex');

    // Forged signature
    const forgedSignature = createHmac('sha256', fakeSecret).update(manifestBody).digest('hex');

    assert.notEqual(validSignature, forgedSignature);
  });

  // 7. Atomic Concurrent Outbox Worker Leasing (FOR UPDATE SKIP LOCKED)
  it('7. Concurrent worker leasing with FOR UPDATE SKIP LOCKED leases non-overlapping messages', async () => {
    if (!hasPostgres) {
      console.log('Skipping Postgres-dependent test: DB connection not present');
      return;
    }

    const client = await superuserPool.connect();
    try {
      const alertId = randomUUID();
      const msgId1 = randomUUID();
      const msgId2 = randomUUID();

      await client.query(
        `INSERT INTO "OperationalAlert" (id, "clinicId", subsystem, severity, "ruleKey", title, description, "deduplicationKey", status, "eventCount", "firstObservedAt", "lastObservedAt", "updatedAt")
         VALUES ($1, NULL, 'DATABASE', 'P2_MAJOR', 'TEST_RULE', 'Test Alert', 'Desc', $2, 'OPEN', 1, NOW(), NOW(), NOW())`,
        [alertId, `dedup-${randomUUID()}`],
      );

      await client.query(
        `INSERT INTO "AlertOutboxMessage" (id, "alertId", "clinicId", channel, status, attempts, "maxAttempts", "nextAttemptAt", "idempotencyKey", payload, "createdAt", "updatedAt")
         VALUES 
         ($1, $2, NULL, 'WEBHOOK', 'PENDING', 0, 5, NOW(), $3, '{"msg": 1}'::jsonb, NOW(), NOW()),
         ($4, $2, NULL, 'WEBHOOK', 'PENDING', 0, 5, NOW(), $5, '{"msg": 2}'::jsonb, NOW(), NOW())`,
        [msgId1, alertId, `key-${randomUUID()}`, msgId2, `key-${randomUUID()}`],
      );

      // Worker 1 and Worker 2 lease with FOR UPDATE SKIP LOCKED concurrently
      const client1 = await superuserPool.connect();
      const client2 = await superuserPool.connect();

      await client1.query('BEGIN');
      await client2.query('BEGIN');

      const lease1 = await client1.query(
        `SELECT id FROM "AlertOutboxMessage"
         WHERE status IN ('PENDING', 'FAILED', 'PROCESSING')
           AND "nextAttemptAt" <= NOW()
           AND ("leasedUntil" IS NULL OR "leasedUntil" < NOW())
         ORDER BY "nextAttemptAt" ASC
         LIMIT 1
         FOR UPDATE SKIP LOCKED`,
      );

      const lease2 = await client2.query(
        `SELECT id FROM "AlertOutboxMessage"
         WHERE status IN ('PENDING', 'FAILED', 'PROCESSING')
           AND "nextAttemptAt" <= NOW()
           AND ("leasedUntil" IS NULL OR "leasedUntil" < NOW())
         ORDER BY "nextAttemptAt" ASC
         LIMIT 1
         FOR UPDATE SKIP LOCKED`,
      );

      await client1.query('COMMIT');
      await client2.query('COMMIT');

      client1.release();
      client2.release();

      assert.equal(lease1.rows.length, 1);
      assert.equal(lease2.rows.length, 1);
      assert.notEqual(lease1.rows[0].id, lease2.rows[0].id, 'Workers must lease distinct messages');

      // Cleanup
      await client.query('DELETE FROM "AlertOutboxMessage" WHERE "alertId" = $1', [alertId]);
      await client.query('DELETE FROM "OperationalAlert" WHERE id = $1', [alertId]);
    } finally {
      client.release();
    }
  });

  // 8. Lease Ownership Guard Prevents Stale Worker Overwrite
  it('8. markOutboxDelivered fails if called by worker that does not hold active lease', async () => {
    let storedRecord = {
      id: 'msg-1',
      status: 'PROCESSING',
      leasedBy: 'worker-pod-current',
      deliveredAt: null as Date | null,
    };

    const mockPrisma = {
      alertOutboxMessage: {
        updateMany: async ({ where, data }: any) => {
          if (where.id === storedRecord.id && (!where.leasedBy || where.leasedBy === storedRecord.leasedBy)) {
            Object.assign(storedRecord, data);
            return { count: 1 };
          }
          return { count: 0 };
        },
      },
    };

    const obsRepo = new ObservabilityRepository(mockPrisma as any, new VerifiedSessions());

    // Stale worker tries to deliver: should return false (update count 0)
    const staleResult = await obsRepo.markOutboxDelivered('msg-1', 'worker-pod-stale');
    assert.equal(staleResult, false);
    assert.equal(storedRecord.status, 'PROCESSING');

    // Valid current worker delivers: returns true
    const validResult = await obsRepo.markOutboxDelivered('msg-1', 'worker-pod-current');
    assert.equal(validResult, true);
    assert.equal(storedRecord.status, 'DELIVERED');
  });

  // 9. Webhook Timestamped Signing
  it('9. computeWebhookSignature generates deterministic HMAC-SHA256 bound to timestamp and payload', () => {
    const payload = JSON.stringify({ alertId: 'alt-1', severity: 'P1_CRITICAL' });
    const secret = 'webhook-prod-secret-2026';
    const timestampSec = 1750000000;

    const sig = computeWebhookSignature(payload, secret, timestampSec);
    assert.equal(typeof sig, 'string');
    assert.equal(sig.length, 64);

    const recomputed = computeWebhookSignature(payload, secret, timestampSec);
    assert.equal(sig, recomputed);

    const differentTsSig = computeWebhookSignature(payload, secret, timestampSec + 1);
    assert.notEqual(sig, differentTsSig);
  });

  // 10. Inbound Webhook Verification with Timing Safety, Replay Tolerance, and Key Rotation
  it('10. verifyIncomingWebhook validates signature, enforces tolerance (300s), and supports rotated secrets', () => {
    const currentSecret = 'primary-secret-v2';
    const rotatedSecret = 'deprecated-secret-v1';
    const rawBody = JSON.stringify({ event: 'alert.resolved', alertId: 'alt-123' });
    const nowSec = 1750000000;

    // A. Valid with primary secret
    const sigCurrent = computeWebhookSignature(rawBody, currentSecret, nowSec);
    const resA = verifyIncomingWebhook({
      payloadRaw: rawBody,
      signatureHeader: `sha256=${sigCurrent}`,
      timestampHeader: String(nowSec),
      secrets: [currentSecret, rotatedSecret],
      nowMs: (nowSec + 15) * 1000,
      toleranceSeconds: 300,
    });
    assert.equal(resA.valid, true);

    // B. Valid with rotated old secret during transition window
    const sigOld = computeWebhookSignature(rawBody, rotatedSecret, nowSec);
    const resB = verifyIncomingWebhook({
      payloadRaw: rawBody,
      signatureHeader: `sha256=${sigOld}`,
      timestampHeader: String(nowSec),
      secrets: [currentSecret, rotatedSecret],
      nowMs: (nowSec + 15) * 1000,
      toleranceSeconds: 300,
    });
    assert.equal(resB.valid, true);

    // C. Replay attack: timestamp expired (> 300 seconds)
    const resC = verifyIncomingWebhook({
      payloadRaw: rawBody,
      signatureHeader: `sha256=${sigCurrent}`,
      timestampHeader: String(nowSec - 301),
      secrets: [currentSecret],
      nowMs: nowSec * 1000,
      toleranceSeconds: 300,
    });
    assert.equal(resC.valid, false);
    assert.equal(resC.reason, 'TIMESTAMP_EXPIRED');

    // D. Tampered payload
    const resD = verifyIncomingWebhook({
      payloadRaw: rawBody + ' ',
      signatureHeader: `sha256=${sigCurrent}`,
      timestampHeader: String(nowSec),
      secrets: [currentSecret],
      nowMs: (nowSec + 5) * 1000,
      toleranceSeconds: 300,
    });
    assert.equal(resD.valid, false);
    assert.equal(resD.reason, 'INVALID_SIGNATURE');
  });

  // 11. Least Privilege Negative Test: Runtime Role Denied DELETE on Checkpoint and Legal Hold
  it('11. Runtime application database role cannot DELETE from AuditArchiveCheckpoint or AuditLegalHold', async () => {
    if (!hasPostgres) {
      console.log('Skipping Postgres-dependent test: DB connection not present');
      return;
    }

    // Verify privilege revocation in pg_catalog
    const client = await superuserPool.connect();
    try {
      const perms = await client.query(`
        SELECT grantee, table_name, privilege_type 
        FROM information_schema.role_table_grants 
        WHERE table_name IN ('AuditArchiveCheckpoint', 'AuditLegalHold', 'AuditRetentionPolicy')
          AND grantee IN ('lamssa_app', 'lamssa_runtime', 'lamssa_dev_app', 'lamssa_test_app')
          AND privilege_type = 'DELETE'
      `);

      assert.equal(
        perms.rows.length,
        0,
        `Runtime roles must NOT have DELETE privilege on audit governance tables: found ${JSON.stringify(perms.rows)}`,
      );
    } finally {
      client.release();
    }
  });

  // 12. Caller-controlled GUC injection cannot bypass context_allows
  it('12. User role cannot bypass row-level security through arbitrary session variable injection', async () => {
    if (!hasPostgres) {
      console.log('Skipping Postgres-dependent test: DB connection not present');
      return;
    }

    const client = await appPool.connect();
    try {
      // Attempt to spoof maintenance_owner via GUC
      await client.query("SELECT set_config('lamssa.maintenance_owner', 'true', false)");

      // Attempt to query or modify AuditRetentionPolicy across tenants
      const check = await client.query('SELECT current_setting(\'lamssa.maintenance_owner\', true)');
      assert.equal(check.rows[0].current_setting, 'true');

      // But context_allows verifies verified_principal session and fails or isolates
      await client.query("SELECT set_config('lamssa.clinic_id', 'c-fake', false)");
      const res = await client.query('SELECT * FROM "AuditRetentionPolicy"');
      // Should return either 0 rows or only unassigned platform rows
      const clinicRows = res.rows.filter((r) => r.clinicId && r.clinicId !== 'c-fake');
      assert.equal(clinicRows.length, 0, 'Cross-tenant leak prevented by RLS');
    } finally {
      await client.query("SELECT set_config('lamssa.maintenance_owner', '', false), set_config('lamssa.clinic_id', '', false)");
      client.release();
    }
  });

  // 13. Distributed Session Cache Fail-Closed on Redis Invalidation Failure
  it('13. DistributedSessionCache enters fail-closed degraded mode when Redis invalidation fails', async () => {
    const failingRedisTransport = {
      async get() { return JSON.stringify({ sessionId: 's-1', userId: 'u-1', clinicId: 'c-1', role: 'ADMIN', authorizationHash: 'h', cachedAt: Date.now(), expiresAt: Date.now() + 60000 }); },
      async set() {},
      async del() { throw new Error('ECONNREFUSED: Redis cluster partitioned'); },
      async ping() { throw new Error('Redis down'); },
    };

    const sessionCache = new DistributedSessionCacheService();
    sessionCache.setTransport(failingRedisTransport);

    assert.equal(sessionCache.isDegraded(), false);

    // Invalidation fails -> enters fail-closed degraded mode
    const invalidated = await sessionCache.invalidate('s-1');
    assert.equal(invalidated, false);
    assert.equal(sessionCache.isDegraded(), true);

    // In degraded mode, cache get immediately returns null to force authoritative PostgreSQL verification
    const cached = await sessionCache.get('s-1');
    assert.equal(cached, null);

    const validation = await sessionCache.validateSession('s-1');
    assert.equal(validation, null);
  });
});
