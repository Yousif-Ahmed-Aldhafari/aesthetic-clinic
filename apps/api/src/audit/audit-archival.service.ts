import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import type { VerifiedPrincipal } from '../prisma/verified-sessions.js';
import { AuditRetentionRepository } from '../prisma/audit-retention.repository.js';
import type { AuditRetentionCategory } from '../observability/observability.types.js';
import { AuditRetentionService } from './audit-retention.service.js';

export interface CheckpointManifest {
  checkpointId: string;
  clinicId: string | null;
  category: AuditRetentionCategory;
  periodStart: string;
  periodEnd: string;
  recordCount: number;
  rootHash: string;
  previousCheckpointHash: string | null;
  manifestSignature: string;
  storageLocation: string;
  retentionUntil: string;
  isLegalHold: boolean;
  sealedAt: string;
}

export interface SealedArchiveRecord {
  checkpoint: CheckpointManifest;
  events: Array<{
    id: string;
    sequence: number;
    action: string;
    previousHash: string;
    eventHash: string;
    createdAt: string;
    payload: unknown;
  }>;
}

@Injectable()
export class AuditArchivalService {
  private readonly logger = new Logger(AuditArchivalService.name);
  private readonly signingSecret = process.env.AUDIT_SIGNING_SECRET || 'audit-archive-manifest-signing-secret';

  constructor(
    private readonly repo: AuditRetentionRepository,
    private readonly retentionService: AuditRetentionService,
  ) {}

  async sealCheckpoint(
    category: AuditRetentionCategory,
    periodStart: Date,
    periodEnd: Date,
    clinicId?: string | null,
  ): Promise<CheckpointManifest> {
    const previous = await this.repo.findPreviousCheckpoint(category, clinicId);
    const previousCheckpointHash = previous ? previous.rootHash : '0'.repeat(64);

    const events = await this.repo.findEventsInPeriod(periodStart, periodEnd, clinicId);

    let runningHash = previousCheckpointHash;
    const chainedEvents: Array<{
      id: string;
      sequence: number;
      action: string;
      previousHash: string;
      eventHash: string;
      createdAt: string;
      payload: unknown;
    }> = [];

    for (let i = 0; i < events.length; i++) {
      const e = events[i];
      const prev = runningHash;
      const payloadStr = JSON.stringify({
        id: e.id,
        clinicId: e.clinicId,
        action: e.action,
        category: e.category,
        outcome: e.outcome,
        actorId: e.actorId,
        createdAt: e.createdAt.toISOString(),
        metadata: e.metadata,
      });

      runningHash = createHash('sha256')
        .update(prev)
        .update(payloadStr)
        .digest('hex');

      chainedEvents.push({
        id: e.id,
        sequence: i + 1,
        action: e.action,
        previousHash: prev,
        eventHash: runningHash,
        createdAt: e.createdAt.toISOString(),
        payload: e.metadata,
      });
    }

    const rootHash = runningHash;
    const retentionUntil = this.retentionService.calculateRetentionExpiry(category, periodEnd);
    const isLegalHold = await this.retentionService.isLegalHoldActive(clinicId, category);

    const manifestBody = `${clinicId ?? 'platform'}:${category}:${periodStart.toISOString()}:${periodEnd.toISOString()}:${events.length}:${rootHash}:${previousCheckpointHash}`;
    const manifestSignature = createHmac('sha256', this.signingSecret).update(manifestBody).digest('hex');

    const storageLocation = `var/audit-worm/${clinicId ?? 'platform'}/${category}/${periodStart.getTime()}-${periodEnd.getTime()}.json`;
    const fullPath = resolve(process.cwd(), storageLocation);

    const checkpointId = randomUUID();
    const manifest: CheckpointManifest = {
      checkpointId,
      clinicId: clinicId ?? null,
      category,
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
      recordCount: events.length,
      rootHash,
      previousCheckpointHash,
      manifestSignature,
      storageLocation,
      retentionUntil: retentionUntil.toISOString(),
      isLegalHold,
      sealedAt: new Date().toISOString(),
    };

    const archiveData: SealedArchiveRecord = {
      checkpoint: manifest,
      events: chainedEvents,
    };

    mkdirSync(dirname(fullPath), { recursive: true });
    writeFileSync(fullPath, JSON.stringify(archiveData, null, 2), 'utf8');

    await this.repo.saveCheckpoint({
      id: checkpointId,
      clinicId: clinicId ?? null,
      periodStart,
      periodEnd,
      recordCount: events.length,
      category,
      rootHash,
      previousCheckpointHash,
      manifestSignature,
      storageLocation,
      status: 'SEALED',
      retentionUntil,
      isLegalHold,
    });

    this.logger.log(`Sealed audit archive checkpoint ${checkpointId} (${events.length} records, root ${rootHash.slice(0, 16)}...)`);
    return manifest;
  }

  async exportCheckpoint(checkpointId: string, _proof: VerifiedPrincipal): Promise<SealedArchiveRecord> {
    const checkpoint = await this.repo.findCheckpoint(checkpointId);
    if (!checkpoint) throw new NotFoundException('Audit archive checkpoint not found');

    const fullPath = resolve(process.cwd(), checkpoint.storageLocation);
    if (!existsSync(fullPath)) {
      throw new NotFoundException('Archive physical file not found on WORM storage');
    }

    const raw = readFileSync(fullPath, 'utf8');
    const data = JSON.parse(raw) as SealedArchiveRecord;

    this.logger.log(`Audit checkpoint ${checkpointId} exported`);
    return data;
  }
}
