#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { config } from 'dotenv';

const root = resolve(import.meta.dirname, '..');
config({ path: resolve(root, '.env'), quiet: true });

export function computeFileSha256(filePath) {
  const content = readFileSync(filePath);
  return createHash('sha256').update(content).digest('hex');
}

export function parseArgs(args = process.argv.slice(2)) {
  const options = {
    manifest: '',
    backupDir: resolve(root, 'var/backups'),
    key: process.env.BACKUP_ENCRYPTION_KEY || '',
  };

  for (const arg of args) {
    if (arg.startsWith('--manifest=')) options.manifest = resolve(root, arg.slice(11));
    else if (arg.startsWith('--backup-dir=')) options.backupDir = resolve(root, arg.slice(13));
    else if (arg.startsWith('--key=')) options.key = arg.slice(6);
    else if (!arg.startsWith('--') && !options.manifest) options.manifest = resolve(root, arg);
  }
  return options;
}

export function findLatestManifest(backupDir) {
  if (!existsSync(backupDir)) {
    throw new Error(`Backup directory not found: ${backupDir}`);
  }
  const files = readdirSync(backupDir).filter(
    (f) => (f.startsWith('recovery_consistency_manifest_') || f.startsWith('dr_manifest_')) && f.endsWith('.json'),
  );
  if (files.length === 0) {
    throw new Error(`No disaster recovery consistency manifests found in: ${backupDir}`);
  }
  files.sort((a, b) => statSync(resolve(backupDir, b)).mtimeMs - statSync(resolve(backupDir, a)).mtimeMs);
  return resolve(backupDir, files[0]);
}

export function verifyManifestHmac(manifestRaw, key) {
  const manifest = typeof manifestRaw === 'string' ? JSON.parse(manifestRaw) : manifestRaw;
  const { signature, signedAt, ...payload } = manifest;

  if (!signature || typeof signature !== 'string') {
    return { ok: false, reason: 'MISSING_SIGNATURE' };
  }

  const expectedHmac = createHmac('sha256', key).update(JSON.stringify(payload)).digest('hex');
  const bufActual = Buffer.from(signature, 'hex');
  const bufExpected = Buffer.from(expectedHmac, 'hex');

  if (bufActual.length !== bufExpected.length || !timingSafeEqual(bufActual, bufExpected)) {
    return { ok: false, reason: 'INVALID_SIGNATURE' };
  }

  return { ok: true, payload };
}

export async function verifyRecoveryConsistency(options = {}) {
  const backupDir = resolve(options.backupDir || resolve(root, 'var/backups'));
  const manifestPath = options.manifest ? resolve(options.manifest) : findLatestManifest(backupDir);
  const key = options.key || process.env.BACKUP_ENCRYPTION_KEY;

  if (!key || key.length < 32) {
    throw new Error('BACKUP_ENCRYPTION_KEY must be provided and have at least 32 characters');
  }

  if (!existsSync(manifestPath)) {
    throw new Error(`Consistency manifest not found: ${manifestPath}`);
  }

  const rawManifest = readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(rawManifest);

  const sigCheck = verifyManifestHmac(manifest, key);
  if (!sigCheck.ok) {
    throw new Error(`[Consistency Verification Abort] Manifest HMAC signature verification failed: ${sigCheck.reason}`);
  }

  const issues = [];
  const manifestDir = dirname(manifestPath);

  // 1. Verify database dump checksum
  const dbDumpFile = manifest.database?.dumpFile;
  if (!dbDumpFile) {
    issues.push('Database dump file not declared in manifest');
  } else {
    const dbDumpPath = resolve(manifestDir, dbDumpFile);
    if (!existsSync(dbDumpPath)) {
      issues.push(`Database dump file missing on disk: ${dbDumpPath}`);
    } else {
      const actualSha256 = computeFileSha256(dbDumpPath);
      if (manifest.database.dumpSha256 && actualSha256 !== manifest.database.dumpSha256) {
        issues.push(`Database dump SHA-256 mismatch: expected ${manifest.database.dumpSha256}, calculated ${actualSha256}`);
      }
    }
  }

  // 2. Verify clinical assets checksum if present
  const assetArchiveFile = manifest.assets?.archiveFile;
  const assetExpectedSha = manifest.assets?.sha256 || manifest.assets?.ciphertextSha256;
  if (assetArchiveFile && assetExpectedSha) {
    const assetPath = resolve(manifestDir, assetArchiveFile);
    if (!existsSync(assetPath)) {
      issues.push(`Asset archive file missing on disk: ${assetPath}`);
    } else {
      const actualSha256 = computeFileSha256(assetPath);
      if (actualSha256 !== assetExpectedSha) {
        issues.push(`Asset archive SHA-256 mismatch: expected ${assetExpectedSha}, calculated ${actualSha256}`);
      }
    }
  }

  // 3. Verify migration completeness
  const migrationCount = manifest.database?.migrationCount || 0;
  if (migrationCount < 48) {
    issues.push(`Manifest migration count (${migrationCount}) is less than required minimum (48)`);
  }

  const isValid = issues.length === 0;

  return {
    isValid,
    manifestPath,
    manifestId: manifest.manifestId,
    manifestTimestamp: manifest.timestamp,
    migrationCount,
    issues,
    verifiedAt: new Date().toISOString(),
  };
}

if (process.argv[1] && process.argv[1].endsWith('verify-recovery-consistency.mjs')) {
  const options = parseArgs();
  verifyRecoveryConsistency(options)
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      process.exit(res.isValid ? 0 : 1);
    })
    .catch((err) => {
      console.error('[Verification Failure]', err.message);
      process.exit(1);
    });
}
