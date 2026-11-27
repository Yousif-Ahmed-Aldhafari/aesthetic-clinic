import { Injectable, Logger } from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AuditRetentionRepository } from '../prisma/audit-retention.repository.js';
import { OperationalAlertService } from '../observability/operational-alert.service.js';
import { canonicalJson, type SealedArchiveRecord } from './audit-archival.service.js';

export interface IntegrityVerificationResult {
  isValid: boolean;
  checkpointId?: string;
  checkedCount: number;
  issues: string[];
  verifiedAt: string;
}

@Injectable()
export class AuditIntegrityVerifier {
  private readonly logger = new Logger(AuditIntegrityVerifier.name);
  private readonly custodySecret =
    process.env.AUDIT_INDEPENDENT_CUSTODY_SECRET ||
    process.env.AUDIT_SIGNING_SECRET ||
    'audit-archive-manifest-signing-secret';

  constructor(
    private readonly repo: AuditRetentionRepository,
    private readonly alertService: OperationalAlertService,
  ) {}

  async verifyArchiveFile(storageLocation: string): Promise<IntegrityVerificationResult> {
    const issues: string[] = [];
    const fullPath = resolve(process.cwd(), storageLocation);

    if (!existsSync(fullPath)) {
      issues.push(`Archive file missing at path: ${storageLocation}`);
      await this.reportIntegrityFailure(null, issues);
      return {
        isValid: false,
        checkedCount: 0,
        issues,
        verifiedAt: new Date().toISOString(),
      };
    }

    let archive: SealedArchiveRecord;
    try {
      const raw = readFileSync(fullPath, 'utf8');
      archive = JSON.parse(raw);
    } catch (err: unknown) {
      issues.push(`Corrupt JSON archive file: ${err instanceof Error ? err.message : String(err)}`);
      await this.reportIntegrityFailure(null, issues);
      return {
        isValid: false,
        checkedCount: 0,
        issues,
        verifiedAt: new Date().toISOString(),
      };
    }

    const { checkpoint, events } = archive;

    // Verify independent custody manifest signature
    let manifestBody: string;
    if (checkpoint.checkpointVersion === 2) {
      manifestBody = `v2:${checkpoint.checkpointId}:${checkpoint.clinicId ?? 'platform'}:${checkpoint.category}:${checkpoint.periodStart}:${checkpoint.periodEnd}:${checkpoint.recordCount}:${checkpoint.rootHash}:${checkpoint.previousCheckpointHash}`;
    } else {
      manifestBody = `${checkpoint.clinicId ?? 'platform'}:${checkpoint.category}:${checkpoint.periodStart}:${checkpoint.periodEnd}:${checkpoint.recordCount}:${checkpoint.rootHash}:${checkpoint.previousCheckpointHash}`;
    }

    const expectedSignature = createHmac('sha256', this.custodySecret).update(manifestBody).digest('hex');

    if (expectedSignature !== checkpoint.manifestSignature) {
      issues.push(`Manifest signature mismatch: expected ${expectedSignature}, found ${checkpoint.manifestSignature}`);
    }

    if (events.length !== checkpoint.recordCount) {
      issues.push(`Record count mismatch: manifest states ${checkpoint.recordCount}, archive contains ${events.length}`);
    }

    let prevHash = checkpoint.previousCheckpointHash ?? '0'.repeat(64);
    const seenEventIds = new Set<string>();

    for (let i = 0; i < events.length; i++) {
      const e = events[i];

      if (seenEventIds.has(e.id)) {
        issues.push(`Duplicate event identifier detected: ${e.id}`);
      }
      seenEventIds.add(e.id);

      if (e.sequence !== i + 1) {
        issues.push(`Non-monotonic sequence gap at index ${i}: expected ${i + 1}, found ${e.sequence}`);
      }

      if (e.previousHash !== prevHash) {
        issues.push(`Broken hash chain at sequence ${e.sequence}: previousHash ${e.previousHash} does not match expected ${prevHash}`);
      }

      // Recompute event hash with tenant binding and canonical representation
      if (checkpoint.checkpointVersion === 2) {
        const canonicalPayload = canonicalJson(e.payload);
        const recomputedHash = createHash('sha256')
          .update(prevHash)
          .update(checkpoint.clinicId ?? 'platform')
          .update(String(e.sequence))
          .update(canonicalPayload)
          .digest('hex');

        if (recomputedHash !== e.eventHash) {
          issues.push(
            `Event payload tampering detected at sequence ${e.sequence}: expected hash ${recomputedHash}, recorded ${e.eventHash}`,
          );
        }
      }

      prevHash = e.eventHash;
    }

    if (events.length > 0 && prevHash !== checkpoint.rootHash) {
      issues.push(`Root hash mismatch: chain ended at ${prevHash}, manifest expected ${checkpoint.rootHash}`);
    }

    const isValid = issues.length === 0;

    if (!isValid) {
      await this.reportIntegrityFailure(checkpoint.checkpointId, issues, checkpoint.clinicId);
    } else {
      await this.repo.markCheckpointVerified(checkpoint.checkpointId, events.length);
    }

    return {
      isValid,
      checkpointId: checkpoint.checkpointId,
      checkedCount: events.length,
      issues,
      verifiedAt: new Date().toISOString(),
    };
  }

  async verifyFinancialAuditChain(clinicId: string): Promise<IntegrityVerificationResult> {
    const issues: string[] = [];
    const events = await this.repo.findFinancialAuditEvents(clinicId);

    let prevHash = '0'.repeat(64);

    for (let i = 0; i < events.length; i++) {
      const e = events[i];

      if (e.sequence !== i + 1) {
        issues.push(`Financial audit sequence gap: expected ${i + 1}, found ${e.sequence}`);
      }

      if (e.previousHash !== prevHash) {
        issues.push(`Financial audit broken chain at sequence ${e.sequence}: expected ${prevHash}, found ${e.previousHash}`);
      }

      const expectedHash = createHash('sha256')
        .update(e.previousHash)
        .update(e.clinicId)
        .update(String(e.sequence))
        .update(e.action)
        .update(e.payload)
        .digest('hex');

      if (expectedHash !== e.eventHash) {
        issues.push(`Financial audit payload tampering detected at sequence ${e.sequence}: expected hash ${expectedHash}, found ${e.eventHash}`);
      }

      prevHash = e.eventHash;
    }

    const isValid = issues.length === 0;
    if (!isValid) {
      await this.reportIntegrityFailure(null, issues, clinicId);
    }

    return {
      isValid,
      checkedCount: events.length,
      issues,
      verifiedAt: new Date().toISOString(),
    };
  }

  private async reportIntegrityFailure(
    checkpointId: string | null,
    issues: string[],
    clinicId?: string | null,
  ): Promise<void> {
    this.logger.error(`CRITICAL: Audit integrity violation detected: ${issues.join('; ')}`);
    try {
      await this.alertService.createOrUpdateAlert({
        clinicId: clinicId ?? null,
        subsystem: 'AUDIT_INTEGRITY',
        severity: 'P1_CRITICAL',
        ruleKey: 'AUDIT_INTEGRITY_VIOLATION',
        title: 'انتهاك سلامة سجلات التدقيق المشفرة',
        description: `تم رصد خلل في تسلسل أو توقيع سجلات التدقيق المشفرة: ${issues.slice(0, 3).join('; ')}`,
        deduplicationKey: `audit-integrity:${checkpointId ?? 'chain'}:${issues[0]?.slice(0, 32)}`,
        evidence: { issues, checkpointId },
      });
    } catch (err: unknown) {
      this.logger.error(`Failed to record integrity alert: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
