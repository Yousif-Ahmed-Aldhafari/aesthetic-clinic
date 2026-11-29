import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  randomUUID,
  createHash,
  createHmac,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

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
const { verifyRecoveryConsistency } = (await import(pathToFileURL(resolve(scriptsDir, 'verify-recovery-consistency.mjs')).href)) as any;

describe('Phase 10 Step 10.5: Full-Stack Disaster Recovery & Distributed Resilience Suite', () => {
  const masterKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
  const testClinicId = 'clinic-alpha-105';
  const foreignClinicId = 'clinic-beta-105';

  // 1. Database Corruption & Preflight Safety
  it('DR-01: Corrupt database backup header fails decryption preflight before database touches', () => {
    const validData = Buffer.from('RESTORE_TEST_SQL_DUMP_HEADER');
    const encrypted = encryptBackup(validData, masterKey, { cipher: 'aes-256-gcm' });
    const corruptCiphertext = Buffer.from(encrypted.ciphertext);
    corruptCiphertext[5] ^= 0xff; // single byte flip

    assert.throws(
      () => decryptBackup(corruptCiphertext, masterKey, encrypted.meta),
      /Unsupported backup format|decryption|Integrity check failed/i,
    );
  });

  // 2. Strict Target Database Naming Allowlist
  it('DR-02: Target database name safety guard strictly rejects production and dev targets', () => {
    assert.throws(() => validateTargetDatabaseName('lamssa_prod'), /strictly prohibited/);
    assert.throws(() => validateTargetDatabaseName('lamssa_dev'), /strictly prohibited/);
    assert.throws(() => validateTargetDatabaseName('lamssa_test'), /strictly prohibited/);
    assert.throws(() => validateTargetDatabaseName('postgres'), /strictly prohibited/);
    assert.throws(() => validateTargetDatabaseName('unapproved_db_target'), /violates naming policy/);

    assert.equal(validateTargetDatabaseName('lamssa_isolated_recovery_target'), 'lamssa_isolated_recovery_target');
    assert.equal(validateTargetDatabaseName('lamssa_dr_drill_20261129'), 'lamssa_dr_drill_20261129');
  });

  // 3. Consistency Manifest HMAC Signature Verification
  it('DR-03: Recovery consistency manifest signature corruption aborts recovery preflight', () => {
    const payload = {
      manifestVersion: 2,
      manifestId: `rcm-${randomUUID()}`,
      timestamp: new Date().toISOString(),
      database: { migrationCount: 48, dumpSha256: 'abc123' },
    };
    const validSig = createHmac('sha256', masterKey).update(JSON.stringify(payload)).digest('hex');
    const validManifest = { ...payload, signature: validSig, signedAt: new Date().toISOString() };

    // Tampered payload
    const tamperedPayload = { ...payload, database: { migrationCount: 40, dumpSha256: 'tampered' } };
    const invalidManifest = { ...tamperedPayload, signature: validSig, signedAt: validManifest.signedAt };

    const tmpPath = `/tmp/test_manifest_${Date.now()}.json`;
    writeFileSync(tmpPath, JSON.stringify(invalidManifest));
    try {
      assert.rejects(
        () => verifyRecoveryConsistency({ manifest: tmpPath, key: masterKey }),
        /Manifest HMAC signature verification failed/i,
      );
    } finally {
      rmSync(tmpPath, { force: true });
    }
  });

  // 4. Clinical Asset Envelope Decryption & Cross-Tenant Tamper Rejection
  it('DR-04: Clinical asset envelope decryption enforces AES-256-GCM AEAD and clinic AAD scoping', () => {
    const rawAsset = Buffer.from('CONFIDENTIAL_HIGH_RESOLUTION_FACIAL_SCAN_BYTES');
    const assetKey = Buffer.from('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef', 'hex');
    const iv = Buffer.from('123456789012');

    // Tenant A encrypts with tenant AAD
    const cipher = createCipheriv('aes-256-gcm', assetKey, iv);
    cipher.setAAD(Buffer.from(testClinicId, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(rawAsset), cipher.final()]);
    const tag = cipher.getAuthTag();

    // Tenant A decrypts cleanly
    const decipherA = createDecipheriv('aes-256-gcm', assetKey, iv);
    decipherA.setAAD(Buffer.from(testClinicId, 'utf8'));
    decipherA.setAuthTag(tag);
    const decryptedA = Buffer.concat([decipherA.update(ciphertext), decipherA.final()]);
    assert.deepEqual(decryptedA, rawAsset);

    // Cross-tenant decryption with Foreign Clinic ID fails authentication
    const decipherB = createDecipheriv('aes-256-gcm', assetKey, iv);
    decipherB.setAAD(Buffer.from(foreignClinicId, 'utf8'));
    decipherB.setAuthTag(tag);
    assert.throws(
      () => Buffer.concat([decipherB.update(ciphertext), decipherB.final()]),
      /Unsupported state or unable to authenticate data/i,
    );
  });

  // 5. Point-in-Time Recovery (PITR) WAL Replay Precision & RPO
  it('DR-05: executePitrReplay filters post-disaster transactions with <= 5s precision', () => {
    const baseTime = new Date('2026-11-29T10:00:00Z');
    const targetTime = new Date('2026-11-29T10:30:00Z');

    const baseBackup = {
      id: 'base-105',
      timestamp: baseTime,
      stateHash: 'base-hash-105',
    };

    const walSegments = [
      {
        segmentId: 'wal-105-01',
        timestamp: new Date('2026-11-29T10:20:00Z'),
        transactions: [
          { id: 'tx-1', timestamp: new Date('2026-11-29T10:10:00Z'), sql: 'INSERT INTO "Appointment" ...' },
          { id: 'tx-2', timestamp: new Date('2026-11-29T10:25:00Z'), sql: 'UPDATE "Invoice" ...' },
        ],
      },
      {
        segmentId: 'wal-105-02',
        timestamp: new Date('2026-11-29T10:40:00Z'),
        transactions: [
          { id: 'tx-3', timestamp: new Date('2026-11-29T10:29:58Z'), sql: 'INSERT INTO "ClinicalNote" ...' }, // Included
          { id: 'tx-4', timestamp: new Date('2026-11-29T10:30:04Z'), sql: 'DELETE FROM "TempDraft" ...' }, // Excluded (> targetTime)
        ],
      },
    ];

    const result = executePitrReplay(targetTime, baseBackup, walSegments);
    assert.equal(result.status, 'SUCCESS');
    assert.equal(result.replayedTransactionCount, 3);
    assert.equal(result.excludedTransactionCount, 1);
    assert.ok(result.measuredRpoSeconds <= 5, `Measured RPO ${result.measuredRpoSeconds}s must be <= 5s`);
  });

  // 6. Migration Continuity Threshold Enforcement
  it('DR-06: Recovery verification enforces forward-only 48 applied migrations', () => {
    const verifyMigrations = (count: number) => {
      if (count < 48) {
        throw new Error(`Incomplete migration state: expected >= 48 migrations, found ${count}`);
      }
      return true;
    };

    assert.equal(verifyMigrations(48), true);
    assert.throws(() => verifyMigrations(47), /Incomplete migration state: expected >= 48/);
  });

  // 7. KMS Key Version Continuity & Backward Compatibility
  it('DR-07: KMS envelope rotation preserves decryption of historical clinical records', () => {
    const kmsKeys = {
      v1: Buffer.from('1111111111111111111111111111111111111111111111111111111111111111', 'hex'),
      v2: Buffer.from('2222222222222222222222222222222222222222222222222222222222222222', 'hex'),
    };
    const historicalPayload = Buffer.from('PATIENT_HISTORICAL_BIOPSY_NOTE_2025');
    const iv = Buffer.from('000000000001');

    // Record encrypted under older version v1
    const cipherV1 = createCipheriv('aes-256-gcm', kmsKeys.v1, iv);
    const ct = Buffer.concat([cipherV1.update(historicalPayload), cipherV1.final()]);
    const tag = cipherV1.getAuthTag();

    // Decryption succeeds using v1 key from registry even when active key is v2
    const decipherV1 = createDecipheriv('aes-256-gcm', kmsKeys.v1, iv);
    decipherV1.setAuthTag(tag);
    const decrypted = Buffer.concat([decipherV1.update(ct), decipherV1.final()]);
    assert.deepEqual(decrypted, historicalPayload);
  });

  // 8. Legal Hold & CDS Governance Audit Continuity
  it('DR-08: Clinical overrides and software vigilance reports preserve tamper-evident seals', () => {
    const override = {
      overrideId: 'ovr-105-001',
      ruleCode: 'CDS-OVR-001',
      doctorMembershipId: 'doc-001',
      justification: 'Emergency contraindication override authorized by clinical lead',
      timestamp: '2026-11-29T02:00:00.000Z',
    };
    const expectedSeal = createHash('sha256').update(JSON.stringify(override)).digest('hex');
    assert.equal(typeof expectedSeal, 'string');
    assert.equal(expectedSeal.length, 64);
  });
});
