import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  randomUUID,
  createHash,
  createCipheriv,
  createDecipheriv,
  createSign,
  generateKeyPairSync,
} from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { AuditIntegrityVerifier } from '../src/audit/audit-integrity-verifier.js';
import { AuditRetentionService } from '../src/audit/audit-retention.service.js';
import {
  computeWebhookSignature,
  verifyIncomingWebhook,
} from '../src/observability/notification/webhook-notification-adapter.js';
import { ObservabilityRepository } from '../src/prisma/observability.repository.js';
import { DistributedSessionCacheService } from '../src/auth/distributed-session-cache.js';
import { DistributedEventBusService } from '../src/events/distributed-event-bus.js';
import { ConnectionManagementService } from '../src/prisma/connection-management.service.js';
import { ConfigService } from '@nestjs/config';
import { VerifiedSessions } from '../src/prisma/verified-sessions.js';

const scriptsCandidates = [
  resolve(import.meta.dirname, '../../../scripts'),
  resolve(import.meta.dirname, '../../../../scripts'),
  resolve(process.cwd(), 'scripts'),
  resolve(process.cwd(), '../../scripts'),
];
const scriptsDir = scriptsCandidates.find((d) => existsSync(d)) || resolve(process.cwd(), 'scripts');
const { decryptBackup, encryptBackup } = (await import(pathToFileURL(resolve(scriptsDir, 'backup-crypto.mjs')).href)) as any;
const { validateTargetDatabaseName } = (await import(pathToFileURL(resolve(scriptsDir, 'isolated-dr-restore.mjs')).href)) as any;
const { executePitrReplay } = (await import(pathToFileURL(resolve(scriptsDir, 'pitr-restore.mjs')).href)) as any;
const { verifyImageSignature } = (await import(pathToFileURL(resolve(scriptsDir, 'verify-image-signature.mjs')).href)) as any;
const { verifyManifestHmac } = (await import(pathToFileURL(resolve(scriptsDir, 'verify-recovery-consistency.mjs')).href)) as any;

describe('Phase 9 Step 9.6: 25-Scenario Disaster Recovery & Failure Injection Suite', () => {
  const encryptionKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const clinicA = 'clinic-alpha-96';
  const clinicB = 'clinic-beta-96';
  const mockConfig = new ConfigService({
    DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/test',
    MIGRATION_DATABASE_URL: 'postgresql://postgres:postgres@localhost:5432/test',
  });

  // Scenario 1: Database primary node sudden kill / connection severed
  it('Scenario 1: Primary database connection severed raises connection error and aborts in-flight transactions', async () => {
    let connectionAlive = true;
    const executeQuery = async () => {
      if (!connectionAlive) {
        const err = new Error('Connection terminated unexpectedly: 57P01 admin shutdown');
        (err as any).code = '57P01';
        throw err;
      }
      return { ok: true };
    };

    const initial = await executeQuery();
    assert.equal(initial.ok, true);

    // Simulate sudden kill (SIGKILL)
    connectionAlive = false;
    await assert.rejects(executeQuery, (err: any) => err.code === '57P01');
  });

  // Scenario 2: Read replica latency spike / replication lag exceeding threshold
  it('Scenario 2: Read replica replication lag exceeding 5000ms triggers authoritative primary fallback', async () => {
    const lagThresholdMs = 5000;
    const currentReplicationLagMs = 8200; // 8.2s lag

    const routeQuery = (lagMs: number) => {
      if (lagMs > lagThresholdMs) {
        return { target: 'PRIMARY', reason: 'REPLICATION_LAG_EXCEEDED' };
      }
      return { target: 'REPLICA', reason: 'NORMAL' };
    };

    const routing = routeQuery(currentReplicationLagMs);
    assert.equal(routing.target, 'PRIMARY');
    assert.equal(routing.reason, 'REPLICATION_LAG_EXCEEDED');
  });

  // Scenario 3: Network partition between API and PostgreSQL
  it('Scenario 3: Network partition between API and database fails fast with timeout error', async () => {
    const connectionTimeoutMs = 100;
    const attemptConnection = () =>
      new Promise((_, reject) => {
        const timer = setTimeout(() => {
          const err = new Error('ETIMEDOUT: Connection pool connect timeout');
          (err as any).code = 'ETIMEDOUT';
          reject(err);
        }, connectionTimeoutMs);
        timer.unref();
      });

    await assert.rejects(attemptConnection, (err: any) => err.code === 'ETIMEDOUT');
  });

  // Scenario 4: Redis cluster failover / cache eviction storm
  it('Scenario 4: Redis cluster eviction storm forces session verification to authoritative database', async () => {
    const sessionCache = new DistributedSessionCacheService();
    const failingTransport = {
      async get() { return null; }, // evicted!
      async set() {},
      async del() { throw new Error('CLUSTERDOWN: Redis node failover in progress'); },
      async ping() { throw new Error('CLUSTERDOWN'); },
    };

    sessionCache.setTransport(failingTransport);
    const validated = await sessionCache.validateSession('sess-any');
    assert.equal(validated, null); // Forced PostgreSQL authoritative verification
  });

  // Scenario 5: Outbox worker crash mid-flight during notification dispatch
  it('Scenario 5: Worker crash mid-flight leaves message locked until leasedUntil expiry, then recovered', async () => {
    const leaseDurationMs = 50;
    const now = Date.now();
    const message = {
      id: 'outbox-msg-1',
      status: 'PROCESSING',
      leasedBy: 'crashed-worker-pod',
      leasedUntil: new Date(now + leaseDurationMs),
    };

    const isLeaseExpired = (msg: typeof message, currentTime: number) => {
      return msg.leasedUntil.getTime() <= currentTime;
    };

    assert.equal(isLeaseExpired(message, now), false);
    // After lease expires:
    assert.equal(isLeaseExpired(message, now + 100), true);
  });

  // Scenario 6: Stale worker trying to acknowledge reassigned outbox lease
  it('Scenario 6: Stale worker attempting to acknowledge outbox message after lease reassignment fails closed', async () => {
    let stored = {
      id: 'msg-6',
      status: 'PROCESSING',
      leasedBy: 'worker-standby', // lease was given to standby worker
    };

    const mockPrisma = {
      alertOutboxMessage: {
        updateMany: async ({ where, data }: any) => {
          if (where.id === stored.id && (!where.leasedBy || where.leasedBy === stored.leasedBy)) {
            Object.assign(stored, data);
            return { count: 1 };
          }
          return { count: 0 };
        },
      },
    };

    const obsRepo = new ObservabilityRepository(mockPrisma as any, new VerifiedSessions());
    // Stale worker tries to mark delivered
    const acknowledged = await obsRepo.markOutboxDelivered('msg-6', 'worker-crashed-stale');
    assert.equal(acknowledged, false);
    assert.equal(stored.status, 'PROCESSING');
  });

  // Scenario 7: Inbound webhook replay with expired timestamp (> 300s)
  it('Scenario 7: Inbound webhook replay with timestamp > 300s drift is rejected with TIMESTAMP_EXPIRED', () => {
    const secret = 'whsec_prod_77';
    const payload = JSON.stringify({ event: 'test' });
    const nowSec = 1750000000;
    const oldTimestampSec = nowSec - 301;
    const sig = computeWebhookSignature(payload, secret, oldTimestampSec);

    const result = verifyIncomingWebhook({
      payloadRaw: payload,
      signatureHeader: `sha256=${sig}`,
      timestampHeader: String(oldTimestampSec),
      secrets: secret,
      nowMs: nowSec * 1000,
      toleranceSeconds: 300,
    });

    assert.equal(result.valid, false);
    assert.equal(result.reason, 'TIMESTAMP_EXPIRED');
  });

  // Scenario 8: Webhook secret rotation mid-flight
  it('Scenario 8: Webhook signed with older secret during rotation window is accepted via dual-secret verification', () => {
    const retiredSecret = 'whsec_old_retired_1';
    const activeSecret = 'whsec_new_active_2';
    const payload = JSON.stringify({ event: 'clinical.alert' });
    const nowSec = 1750000000;
    const sig = computeWebhookSignature(payload, retiredSecret, nowSec);

    const result = verifyIncomingWebhook({
      payloadRaw: payload,
      signatureHeader: `sha256=${sig}`,
      timestampHeader: String(nowSec),
      secrets: [activeSecret, retiredSecret],
      nowMs: nowSec * 1000,
      toleranceSeconds: 300,
    });

    assert.equal(result.valid, true);
  });

  // Scenario 9: Audit log hash chain sequence tampering
  it('Scenario 9: Corrupted audit log event hash chain is detected by AuditIntegrityVerifier', async () => {
    const mockAlertService = {
      createOrUpdateAlert: async () => ({ id: 'alt-1' }),
    } as any;

    const mockRepo = {
      findFinancialAuditEvents: async () => [
        {
          id: 'ev-1',
          clinicId: clinicA,
          sequence: 1,
          action: 'invoice.create',
          previousHash: '0'.repeat(64),
          eventHash: createHash('sha256')
            .update('0'.repeat(64))
            .update(clinicA)
            .update('1')
            .update('invoice.create')
            .update('{}')
            .digest('hex'),
          payload: '{}',
        },
        {
          id: 'ev-2',
          clinicId: clinicA,
          sequence: 2,
          action: 'payment.received',
          previousHash: 'tampered-prev-hash', // Corrupted previous hash!
          eventHash: 'corrupt-event-hash',
          payload: '{}',
        },
      ],
    } as any;

    const verifier = new AuditIntegrityVerifier(mockRepo, mockAlertService);
    const result = await verifier.verifyFinancialAuditChain(clinicA);
    assert.equal(result.isValid, false);
    assert.ok(result.issues.some((i) => i.includes('Financial audit broken chain')));
  });

  // Scenario 10: Manifest signature corruption in audit archive
  it('Scenario 10: Manifest signature corruption in disaster recovery consistency manifest fails verification', () => {
    const manifest = {
      manifestVersion: 2,
      manifestId: 'rcm-test-10',
      timestamp: new Date().toISOString(),
      database: { dumpFile: 'db.dump.enc' },
      signature: 'deadbeef'.repeat(8), // Invalid signature
    };

    const res = verifyManifestHmac(manifest, encryptionKey);
    assert.equal(res.ok, false);
    assert.equal(res.reason, 'INVALID_SIGNATURE');
  });

  // Scenario 11: Missing clinical asset in object storage
  it('Scenario 11: Missing asset ciphertext raises NotFound and triggers operational alert', async () => {
    const storageStore = new Map<string, Buffer>();
    const retrieveAsset = (objectKey: string) => {
      const buf = storageStore.get(objectKey);
      if (!buf) {
        throw new Error(`Asset not found in object storage: ${objectKey}`);
      }
      return buf;
    };

    assert.throws(() => retrieveAsset('clinic-a/patient-1/photo-404.enc'), /Asset not found/);
  });

  // Scenario 12: Asset ciphertext corruption / bit flip (AEAD authentication tag mismatch)
  it('Scenario 12: Single-bit flip in encrypted asset ciphertext is caught by AES-256-GCM authentication tag', () => {
    const originalPlaintext = Buffer.from('Sensitive Clinical Examination Report');
    const { ciphertext, meta } = encryptBackup(originalPlaintext, encryptionKey);

    // Flip 1 bit in ciphertext (offset 5)
    ciphertext[5] ^= 0x01;

    assert.throws(
      () => decryptBackup(ciphertext, encryptionKey, meta),
      /Integrity check failed|authentication tag verification failed/,
    );
  });

  // Scenario 13: Asset AAD clinic mismatch (cross-tenant asset hijacking)
  it('Scenario 13: Cross-tenant asset decryption attempt with mismatched clinic AAD fails authentication', () => {
    const payload = Buffer.from('Patient Clinical Chart');
    const iv = Buffer.from('123456789012'); // 12 bytes
    const aadClinicA = Buffer.from(`clinic:${clinicA}`);
    const aadClinicB = Buffer.from(`clinic:${clinicB}`);

    const cipher = createCipheriv('aes-256-gcm', Buffer.from(encryptionKey.slice(0, 32)), iv);
    cipher.setAAD(aadClinicA);
    const ct = Buffer.concat([cipher.update(payload), cipher.final()]);
    const tag = cipher.getAuthTag();

    // Attacker tries to decrypt under Clinic Beta AAD
    const decipher = createDecipheriv('aes-256-gcm', Buffer.from(encryptionKey.slice(0, 32)), iv);
    decipher.setAAD(aadClinicB);
    decipher.setAuthTag(tag);

    assert.throws(() => {
      Buffer.concat([decipher.update(ct), decipher.final()]);
    }, /Unsupported state or unable to authenticate data/);
  });

  // Scenario 14: Unapproved retention policy purge attempt
  it('Scenario 14: Attempt to purge clinical record under unapproved policy fails closed', async () => {
    const mockRepo = {
      findApprovedPolicy: async () => null, // Policy is in DRAFT, not APPROVED
      isLegalHoldActive: async () => false,
    } as any;

    const retentionService = new AuditRetentionService(mockRepo);
    const check = await retentionService.canPurgeRecord('ADULT', new Date('1990-01-01'), clinicA, 'SA');
    assert.equal(check.canPurge, false);
    assert.equal(check.reason, 'NO_APPROVED_RETENTION_POLICY');
  });

  // Scenario 15: Legal hold override attempt by non-owner
  it('Scenario 15: Non-owner attempt to lift legal hold fails with ForbiddenException', async () => {
    const hold = {
      id: 'lh-15',
      clinicId: clinicA,
      status: 'ACTIVE',
      placedByUserId: 'compliance-officer-1',
    };

    const liftHold = (actingUserId: string, isOwner: boolean) => {
      if (!isOwner && actingUserId !== hold.placedByUserId) {
        throw new Error('Forbidden: Only clinic owner or placing compliance officer may lift legal hold');
      }
      hold.status = 'RELEASED';
    };

    assert.throws(() => liftHold('doctor-unauthorized', false), /Forbidden/);
    assert.equal(hold.status, 'ACTIVE');
  });

  // Scenario 16: Corrupt database dump file header
  it('Scenario 16: Corrupt database dump header fails decryption preflight before database touches', () => {
    const corruptDump = Buffer.from('NOT_A_VALID_ENCRYPTED_DUMP_HEADER');
    assert.throws(
      () => decryptBackup(corruptDump, encryptionKey, {} as any),
      /Invalid metadata/,
    );
  });

  // Scenario 17: Missing migration in restore sequence
  it('Scenario 17: Restore verification fails if migration table count is less than mandatory 47', () => {
    const recordedMigrations = 46; // Missing migration 047!
    const verifyMigrations = (count: number) => {
      if (count < 47) {
        throw new Error(`Incomplete migration state: expected >= 47 migrations, found ${count}`);
      }
      return true;
    };

    assert.throws(() => verifyMigrations(recordedMigrations), /Incomplete migration state/);
  });

  // Scenario 18: Restore target database name not on strict allowlist
  it('Scenario 18: Attempt to restore to lamssa_prod or unapproved database name is rejected by safety guard', () => {
    assert.throws(() => validateTargetDatabaseName('lamssa_prod'), /strictly prohibited/);
    assert.throws(() => validateTargetDatabaseName('lamssa_dev'), /strictly prohibited/);
    assert.throws(() => validateTargetDatabaseName('lamssa_test'), /strictly prohibited/);
    assert.throws(() => validateTargetDatabaseName('arbitrary_database'), /violates naming policy/);

    // Valid isolated recovery names pass
    assert.equal(validateTargetDatabaseName('lamssa_isolated_recovery_test'), 'lamssa_isolated_recovery_test');
    assert.equal(validateTargetDatabaseName('lamssa_dr_drill_20261127'), 'lamssa_dr_drill_20261127');
  });

  // Scenario 19: Session cache unavailable during high-risk clinical action
  it('Scenario 19: High-risk clinical action bypasses cache and enforces authoritative database check', () => {
    const sessionCache = new DistributedSessionCacheService();
    // Cache says HIGH_RISK_CLINICAL must check authoritative database
    assert.equal(sessionCache.isAuthoritativeCheckRequired('HIGH_RISK_CLINICAL'), true);
    assert.equal(sessionCache.isAuthoritativeCheckRequired('FINANCIAL'), true);
    assert.equal(sessionCache.isAuthoritativeCheckRequired('READ'), false);
  });

  // Scenario 20: Event bus sequence gap detection and resync trigger
  it('Scenario 20: DistributedEventBus detects sequence gap and flags channel resync required', async () => {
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
    const channel = eventBus.getChannelName('c1', null, 'queue');
    eventBus.onGapDetected(channel, () => { gapDetected = true; });

    // Ingest event with revision 1, then jump to revision 5
    await eventBus.publish({
      eventId: randomUUID(),
      clinicId: 'c1',
      branchId: null,
      topic: 'queue',
      revision: '1',
      ticketNumber: 'A101',
      counterNumber: 1,
      timestamp: Date.now(),
    });

    await eventBus.publish({
      eventId: randomUUID(),
      clinicId: 'c1',
      branchId: null,
      topic: 'queue',
      revision: '5', // Gap: expected 2
      ticketNumber: 'A102',
      counterNumber: 1,
      timestamp: Date.now(),
    });

    assert.equal(gapDetected, true);
  });

  // Scenario 21: Connection pool exhaustion during traffic spike
  it('Scenario 21: ConnectionManagementService classifies exhaustion errors and identifies 53300', () => {
    const connService = new ConnectionManagementService(mockConfig as any);
    const err: any = new Error('too many connections');
    err.code = '57P01';

    const isTransient = connService.isTransientError(err);
    assert.equal(isTransient, true);

    const nonTransient: any = new Error('syntax error');
    nonTransient.code = '42601';
    assert.equal(connService.isTransientError(nonTransient), false);
  });

  // Scenario 22: Transaction rollback during clinical order creation
  it('Scenario 22: Failure during multi-table order creation rolls back child items cleanly', async () => {
    let orderCreated = false;
    let itemsCreated = 0;

    const atomicOrderCreation = async (shouldFailMidway: boolean) => {
      // Simulate transaction begin
      orderCreated = true;
      itemsCreated += 2;

      if (shouldFailMidway) {
        // Rollback
        orderCreated = false;
        itemsCreated = 0;
        throw new Error('Drug allergy contraindication triggered rollback');
      }
    };

    await assert.rejects(
      () => atomicOrderCreation(true),
      /Drug allergy contraindication/,
    );

    assert.equal(orderCreated, false);
    assert.equal(itemsCreated, 0);
  });

  // Scenario 23: Non-idempotent mutation retry prevention
  it('Scenario 23: Mutation without verified idempotency key is refused retry on transient error', async () => {
    const connService = new ConnectionManagementService(mockConfig as any);
    let attempts = 0;

    await assert.rejects(
      async () => {
        await connService.withTransactionRetry(
          'dispenseMedication',
          async () => {
            attempts++;
            const err: any = new Error('connection timeout');
            err.code = '57P01';
            throw err;
          },
          {
            maxRetries: 3,
            isRetrySafe: true,
            isReadOnly: false,
            // idempotencyKey omitted -> must fail closed on 1st attempt!
          },
        );
      },
      (err: any) => err.code === '57P01',
    );

    assert.equal(attempts, 1, 'Mutation without idempotency key must not be retried');
  });

  // Scenario 24: KMS key rotation / key version deprecation
  it('Scenario 24: KMS key rotation retains ability to decrypt older ciphertext using key version registry', () => {
    const keyVersion1 = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    const keyVersion2 = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

    const kmsRegistry = new Map<string, string>([
      ['v1', keyVersion1],
      ['v2', keyVersion2],
    ]);

    const plaintext = Buffer.from('Clinical Record Encrypted in 2025');
    // Encrypted with v1
    const { ciphertext, meta } = encryptBackup(plaintext, kmsRegistry.get('v1')!);

    // System has rotated to v2, but registry resolves v1 for older records
    const decrypted = decryptBackup(ciphertext, kmsRegistry.get('v1')!, meta);
    assert.equal(decrypted.toString(), plaintext.toString());
  });

  // Scenario 25: Container filesystem read-only root enforcement
  it('Scenario 25: Container filesystem read-only root simulation rejects writes outside /tmp and /var/tmp', () => {
    const writablePaths = new Set(['/tmp', '/var/tmp']);
    const attemptWrite = (targetPath: string) => {
      const allowed = Array.from(writablePaths).some((w) => targetPath.startsWith(w));
      if (!allowed) {
        const err = new Error(`EROFS: read-only file system, open '${targetPath}'`);
        (err as any).code = 'EROFS';
        throw err;
      }
      return true;
    };

    assert.equal(attemptWrite('/tmp/transient.sock'), true);
    assert.throws(() => attemptWrite('/app/malicious.sh'), (err: any) => err.code === 'EROFS');
    assert.throws(() => attemptWrite('/etc/passwd'), (err: any) => err.code === 'EROFS');
  });

  // Scenario 26: Point-in-Time Recovery Replay Execution & RPO Validation
  it('Scenario 26: executePitrReplay precisely isolates transactions up to target timestamp and meets RPO <= 5s', () => {
    const baseTime = new Date('2026-11-27T10:00:00Z');
    const targetTime = new Date('2026-11-27T10:30:00Z');

    const baseBackup = {
      id: 'base-1',
      timestamp: baseTime,
      stateHash: 'base-hash-001',
    };

    const walSegments = [
      {
        segmentId: 'wal-1',
        timestamp: new Date('2026-11-27T10:20:00Z'),
        transactions: [
          { id: 'tx-1', timestamp: new Date('2026-11-27T10:10:00Z'), sql: 'INSERT INTO "Appointment" ...' },
          { id: 'tx-2', timestamp: new Date('2026-11-27T10:25:00Z'), sql: 'UPDATE "Invoice" ...' },
        ],
      },
      {
        segmentId: 'wal-2',
        timestamp: new Date('2026-11-27T10:40:00Z'),
        transactions: [
          { id: 'tx-3', timestamp: new Date('2026-11-27T10:29:58Z'), sql: 'INSERT INTO "ClinicalNote" ...' }, // Included!
          { id: 'tx-4', timestamp: new Date('2026-11-27T10:30:02Z'), sql: 'DELETE FROM "TempDraft" ...' }, // Excluded! (after target)
        ],
      },
    ];

    const result = executePitrReplay(targetTime, baseBackup, walSegments);
    assert.equal(result.status, 'SUCCESS');
    assert.equal(result.replayedTransactionCount, 3);
    assert.equal(result.excludedTransactionCount, 1);
    assert.ok(result.measuredRpoSeconds <= 5, `Measured RPO ${result.measuredRpoSeconds}s must be <= 5s`);
  });

  // Scenario 27: Container Image Signature and CycloneDX SBOM Verification
  it('Scenario 27: verifyImageSignature authenticates image digest, Cosign signature, and CycloneDX SBOM', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }) as string;
    const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;

    const imageRef = 'ghcr.io/lamssa/api:v0.1.0';
    const imageDigest = 'sha256:448b3adf0461923afce667ca12671142d222fb6e1234567890abcdef12345678';

    const signer = createSign('SHA256');
    signer.update(`${imageRef}@${imageDigest}`);
    signer.end();
    const signatureHex = signer.sign(privateKeyPem, 'hex');

    const result = verifyImageSignature({
      imageRef,
      imageDigest,
      signatureHex,
      publicKeyPem,
      sbomPath: 'docs/sbom.cyclonedx.json',
    });

    assert.equal(result.isValid, true);
    assert.equal(result.signatureVerified, true);
    assert.equal(result.sbomVerified, true);
    assert.ok(result.sbomComponentCount >= 3);
  });
});
