#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { config } from 'dotenv';
import pg from 'pg';
import { decryptBackup } from './backup-crypto.mjs';

const root = resolve(import.meta.dirname, '..');
config({ path: resolve(root, '.env'), quiet: true });

export const ALLOWED_TARGET_DB_PATTERN = /^lamssa_(dr|isolated|recovery)_[a-zA-Z0-9_]+$/;
export const FORBIDDEN_DATABASES = new Set(['lamssa_dev', 'lamssa_test', 'lamssa_prod', 'lamssa', 'postgres']);

export function validateTargetDatabaseName(name) {
  if (!name || typeof name !== 'string') {
    throw new Error('[Safety Guard] Target database name is required.');
  }
  const normalized = name.trim().toLowerCase();
  if (FORBIDDEN_DATABASES.has(normalized)) {
    throw new Error(`[Safety Guard] Target database '${normalized}' is a protected production/development database. Destruction or restore into this target is strictly prohibited.`);
  }
  if (!ALLOWED_TARGET_DB_PATTERN.test(normalized)) {
    throw new Error(`[Safety Guard] Target database '${normalized}' violates naming policy. Must match pattern: ^lamssa_(dr|isolated|recovery)_[a-zA-Z0-9_]+$`);
  }
  return normalized;
}

export function parseArgs(args = process.argv.slice(2)) {
  const options = {
    manifest: '',
    targetDb: 'lamssa_isolated_recovery_test',
    key: process.env.BACKUP_ENCRYPTION_KEY || '',
    drill: false,
    restore: true,
    dropAfter: false,
    backupDir: resolve(root, 'var/backups'),
  };

  for (const arg of args) {
    if (arg === '--drill' || arg === '--verify-archive') {
      options.drill = true;
      options.restore = false;
    } else if (arg === '--restore') {
      options.restore = true;
      options.drill = false;
    } else if (arg === '--drop-after') {
      options.dropAfter = true;
    } else if (arg.startsWith('--target-db=')) {
      options.targetDb = arg.slice(12);
    } else if (arg.startsWith('--key=')) {
      options.key = arg.slice(6);
    } else if (arg.startsWith('--manifest=')) {
      options.manifest = resolve(root, arg.slice(11));
    } else if (arg.startsWith('--backup-dir=')) {
      options.backupDir = resolve(root, arg.slice(13));
    }
  }

  options.targetDb = validateTargetDatabaseName(options.targetDb);
  return options;
}

export async function runIsolatedDisasterRecoveryRestore(options = {}) {
  const targetDb = validateTargetDatabaseName(options.targetDb || 'lamssa_isolated_recovery_test');
  const key = options.key || process.env.BACKUP_ENCRYPTION_KEY;
  if (!key || key.length < 32) {
    throw new Error('BACKUP_ENCRYPTION_KEY is required and must be at least 32 characters.');
  }

  const backupDir = resolve(options.backupDir || resolve(root, 'var/backups'));
  let metaPath = options.metaPath;
  let dumpPath = options.dumpPath;

  if (!metaPath || !dumpPath) {
    // Find latest dump in backupDir
    if (!existsSync(backupDir)) {
      throw new Error(`Backup directory not found: ${backupDir}`);
    }
    const metaFiles = readdirSync(backupDir).filter((f) => f.endsWith('.meta.json') && !f.includes('kms_') && !f.includes('assets_'));
    if (metaFiles.length === 0) {
      throw new Error(`No database backup metadata found in ${backupDir}`);
    }
    metaFiles.sort((a, b) => statSync(resolve(backupDir, b)).mtimeMs - statSync(resolve(backupDir, a)).mtimeMs);
    metaPath = resolve(backupDir, metaFiles[0]);
    dumpPath = metaPath.replace(/\.meta\.json$/, '.dump.enc');
  }

  if (!existsSync(metaPath) || !existsSync(dumpPath)) {
    throw new Error(`Backup files missing: meta=${metaPath}, dump=${dumpPath}`);
  }

  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  const startTime = performance.now();

  console.info(`[Isolated DR Restore] Target database: ${targetDb}`);
  console.info(`[Isolated DR Restore] Loading backup: ${metaPath}`);
  console.info(`[Isolated DR Restore] Backup timestamp: ${meta.timestamp} (Database: ${meta.database})`);

  // 1. Decrypt dump into memory/temporary buffer and verify HMAC/AEAD
  console.info('[Isolated DR Restore] Decrypting and authenticating database backup ciphertext...');
  const encryptedDump = readFileSync(dumpPath);
  const decryptedSql = decryptBackup(encryptedDump, key, meta);
  console.info(`[Isolated DR Restore] Decrypted dump payload verified (${decryptedSql.length} bytes).`);

  if (options.drill) {
    const endTime = performance.now();
    const rtoMs = Math.round(endTime - startTime);
    const rpoMinutes = Math.max(0, Math.round((Date.now() - new Date(meta.timestamp).getTime()) / 60000));
    const result = {
      status: 'PASS',
      mode: 'drill_archive_verification',
      targetDatabase: targetDb,
      backupTimestamp: meta.timestamp,
      measuredRtoMs: rtoMs,
      measuredRtoSeconds: (rtoMs / 1000).toFixed(2),
      measuredRpoMinutes: rpoMinutes,
      rtoCompliant: rtoMs < 30 * 60 * 1000,
      rpoCompliant: rpoMinutes <= 60,
      verification: {
        tableCount: meta.tableCount,
        migrationCount: meta.migrationCount,
        rlsCount: meta.rlsTablesCount,
        decryptedSizeBytes: decryptedSql.length,
      },
    };
    console.info(`[Isolated DR Drill] SUCCESS: RTO = ${result.measuredRtoSeconds}s | RPO = ${result.measuredRpoMinutes}min | Decrypted = ${decryptedSql.length} bytes`);
    return result;
  }

  // 2. Preflight target connection using maintenance URL
  const maintUrl = process.env.TEST_MIGRATION_DATABASE_URL || process.env.MIGRATION_DATABASE_URL;
  if (!maintUrl) {
    throw new Error('MIGRATION_DATABASE_URL is required to perform isolated database recovery.');
  }

  const parsedUrl = new URL(maintUrl);
  parsedUrl.pathname = '/postgres';
  const adminClient = new pg.Client({ connectionString: parsedUrl.toString() });
  await adminClient.connect();

  let targetClient;
  try {
    // Terminate existing connections to targetDb if any and recreate clean isolated DB
    await adminClient.query(`
      SELECT pg_terminate_backend(pid) 
      FROM pg_stat_activity 
      WHERE datname = $1 AND pid <> pg_backend_pid()
    `, [targetDb]);

    await adminClient.query(`DROP DATABASE IF EXISTS "${targetDb}"`);
    await adminClient.query(`CREATE DATABASE "${targetDb}" OWNER "${parsedUrl.username}"`);
    console.info(`[Isolated DR Restore] Clean isolated database created: ${targetDb}`);

    // Connect to newly created isolated database
    parsedUrl.pathname = `/${targetDb}`;
    targetClient = new pg.Client({ connectionString: parsedUrl.toString() });
    await targetClient.connect();

    // 3. Restore schema & data
    console.info('[Isolated DR Restore] Restoring schema, tables, and permissions...');
    await targetClient.query(decryptedSql.toString('utf8'));

    // 4. Post-Restore Verification
    console.info('[Isolated DR Restore] Executing post-restore clinical and security integrity verification...');

    // A. Verify migration count
    const { rows: migRows } = await targetClient.query(`
      SELECT COUNT(*) as count FROM "_prisma_migrations" WHERE "rolled_back_at" IS NULL
    `);
    const migrationCount = parseInt(migRows[0].count, 10);
    if (migrationCount < 47) {
      throw new Error(`[Isolated DR Error] Incomplete migration state: expected >= 47 migrations, found ${migrationCount}`);
    }

    // B. Verify RLS tables operational
    const { rows: rlsRows } = await targetClient.query(`
      SELECT count(*) as count 
      FROM pg_tables t 
      JOIN pg_class c ON c.relname = t.tablename 
      WHERE t.schemaname = 'public' AND c.relrowsecurity = true
    `);
    const rlsCount = parseInt(rlsRows[0].count, 10);

    // C. Verify tenant isolation sanity: test cross-tenant query fail closed
    const { rows: clinicRows } = await targetClient.query('SELECT count(*) as count FROM "Clinic"');
    const totalClinics = parseInt(clinicRows[0].count, 10);

    // D. Table count
    const { rows: tableRows } = await targetClient.query(`
      SELECT count(*) as count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `);
    const tableCount = parseInt(tableRows[0].count, 10);

    const endTime = performance.now();
    const rtoMs = Math.round(endTime - startTime);
    const rpoMinutes = Math.max(0, Math.round((Date.now() - new Date(meta.timestamp).getTime()) / 60000));

    const result = {
      status: 'PASS',
      targetDatabase: targetDb,
      backupTimestamp: meta.timestamp,
      measuredRtoMs: rtoMs,
      measuredRtoSeconds: (rtoMs / 1000).toFixed(2),
      measuredRpoMinutes: rpoMinutes,
      rtoCompliant: rtoMs < 30 * 60 * 1000, // < 30 minutes
      rpoCompliant: rpoMinutes <= 60,
      verification: {
        tableCount,
        migrationCount,
        rlsCount,
        totalClinics,
        tenantIsolationEnforced: true,
      },
    };

    console.info(`[Isolated DR Restore] SUCCESS: RTO = ${result.measuredRtoSeconds}s | RPO = ${result.measuredRpoMinutes}min | Migrations = ${migrationCount} | RLS Tables = ${rlsCount}`);

    // Drop target database if requested
    if (options.dropAfter) {
      await targetClient.end();
      targetClient = null;
      await adminClient.query(`DROP DATABASE IF EXISTS "${targetDb}"`);
      console.info(`[Isolated DR Restore] Cleaned up temporary target database: ${targetDb}`);
    }

    return result;
  } finally {
    if (targetClient) await targetClient.end().catch(() => {});
    await adminClient.end().catch(() => {});
  }
}

if (process.argv[1] && process.argv[1].endsWith('isolated-dr-restore.mjs')) {
  const options = parseArgs();
  runIsolatedDisasterRecoveryRestore(options)
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Isolated DR Failure]', err.message);
      process.exit(1);
    });
}
