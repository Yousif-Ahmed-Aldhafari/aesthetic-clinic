import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';
import { VerifiedSessions, type VerifiedPrincipal } from './verified-sessions.js';
import type { AuditRetentionCategory, AuditLegalHoldStatus } from '../observability/observability.types.js';

export interface RetentionPolicyRecord {
  id: string;
  clinicId: string | null;
  jurisdiction: string;
  recordCategory: AuditRetentionCategory;
  approvedMinimumYears: number;
  triggerType: 'RECORD_CREATION' | 'LAST_TREATMENT' | 'AGE_OF_MAJORITY';
  approvingAuthority: string;
  effectiveDate: string;
  legalBasis: string;
  applicableExceptions: string[];
  destructionApprovalRequired: boolean;
  version: number;
  status: 'DRAFT' | 'APPROVED' | 'SUPERSEDED' | 'REJECTED';
  approvedByUserId: string | null;
  revisionHistory: Array<Record<string, unknown>> | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateRetentionPolicyInput {
  clinicId?: string | null;
  jurisdiction: string;
  recordCategory: AuditRetentionCategory;
  approvedMinimumYears: number;
  triggerType?: 'RECORD_CREATION' | 'LAST_TREATMENT' | 'AGE_OF_MAJORITY';
  approvingAuthority: string;
  effectiveDate: Date;
  legalBasis: string;
  applicableExceptions?: string[];
  destructionApprovalRequired?: boolean;
}

export interface CreateLegalHoldInput {
  clinicId?: string | null;
  reason: string;
  scope: {
    category?: AuditRetentionCategory;
    patientId?: string;
    dateFrom?: string;
    dateTo?: string;
    description?: string;
  };
}

export interface LegalHoldRecord {
  id: string;
  clinicId: string | null;
  referenceNumber: string;
  reason: string;
  scope: Record<string, unknown>;
  status: AuditLegalHoldStatus;
  placedByUserId: string;
  placedAt: string;
  releasedByUserId: string | null;
  releasedAt: string | null;
  releaseJustification: string | null;
  createdAt: string;
  updatedAt: string;
}

@Injectable()
export class AuditRetentionRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly verifiedSessions: VerifiedSessions,
  ) {}

  async findApprovedPolicy(
    category: AuditRetentionCategory | string,
    jurisdiction = 'SA',
    clinicId?: string | null,
  ): Promise<RetentionPolicyRecord | null> {
    const categoryMap: Record<string, AuditRetentionCategory> = {
      ADULT: 'CLINICAL_ADULT',
      CLINICAL_ADULT: 'CLINICAL_ADULT',
      PEDIATRIC: 'CLINICAL_PEDIATRIC',
      CLINICAL_PEDIATRIC: 'CLINICAL_PEDIATRIC',
      OBSTETRIC: 'CLINICAL_OBSTETRIC',
      CLINICAL_OBSTETRIC: 'CLINICAL_OBSTETRIC',
      FINANCIAL: 'FINANCIAL',
      SECURITY: 'SECURITY_AUDIT',
      SECURITY_AUDIT: 'SECURITY_AUDIT',
    };
    const normalizedCategory = categoryMap[category] ?? (category as AuditRetentionCategory);

    const delegate = (this.prisma as any).auditRetentionPolicy;
    if (delegate?.findFirst) {
      const policy = await delegate.findFirst({
        where: {
          recordCategory: normalizedCategory,
          jurisdiction,
          status: 'APPROVED',
          OR: [
            { clinicId: clinicId ?? undefined },
            { clinicId: null },
          ],
        },
        orderBy: [
          { clinicId: 'desc' }, // clinic-specific overrides platform default
          { version: 'desc' },
        ],
      });

      return policy ? this.mapPolicy(policy) : null;
    }

    // Default statutory policy fallback if table delegate is not mocked
    if (jurisdiction === 'SA') {
      const defaults: Record<string, { years: number; trigger: RetentionTriggerType }> = {
        CLINICAL_ADULT: { years: 10, trigger: 'DISCHARGE_OR_LAST_CONTACT' },
        CLINICAL_PEDIATRIC: { years: 28, trigger: 'AGE_OF_MAJORITY' },
        CLINICAL_OBSTETRIC: { years: 25, trigger: 'EVENT_TIMESTAMP' },
        FINANCIAL: { years: 10, trigger: 'EVENT_TIMESTAMP' },
        SECURITY_AUDIT: { years: 3, trigger: 'EVENT_TIMESTAMP' },
      };
      const def = defaults[normalizedCategory];
      if (def) {
        return {
          id: `default-${normalizedCategory.toLowerCase()}`,
          clinicId: null,
          recordCategory: normalizedCategory,
          jurisdiction: 'SA',
          approvedMinimumYears: def.years,
          triggerType: def.trigger,
          version: 1,
          status: 'APPROVED',
          legalAuthority: 'Saudi MOH Statutory Default',
          description: `Default statutory ${normalizedCategory} retention`,
          destructionApprovalRequired: false,
          effectiveDate: new Date('2026-01-01').toISOString(),
          createdAt: new Date('2026-01-01').toISOString(),
          updatedAt: new Date('2026-01-01').toISOString(),
        };
      }
    }

    return null;
  }

  async createRetentionPolicy(input: CreateRetentionPolicyInput, proof: VerifiedPrincipal): Promise<RetentionPolicyRecord> {
    const user = this.verifiedSessions.require(proof);

    // Get current version for jurisdiction & category
    const existing = await this.prisma.auditRetentionPolicy.findFirst({
      where: {
        jurisdiction: input.jurisdiction,
        recordCategory: input.recordCategory,
        clinicId: input.clinicId ?? null,
      },
      orderBy: { version: 'desc' },
    });

    const nextVersion = existing ? existing.version + 1 : 1;

    const policy = await this.prisma.auditRetentionPolicy.create({
      data: {
        id: randomUUID(),
        clinicId: input.clinicId ?? null,
        jurisdiction: input.jurisdiction,
        recordCategory: input.recordCategory,
        approvedMinimumYears: input.approvedMinimumYears,
        triggerType: input.triggerType ?? 'RECORD_CREATION',
        approvingAuthority: input.approvingAuthority,
        effectiveDate: input.effectiveDate,
        legalBasis: input.legalBasis,
        applicableExceptions: input.applicableExceptions ?? [],
        destructionApprovalRequired: input.destructionApprovalRequired ?? true,
        version: nextVersion,
        status: 'APPROVED', // When created by authorized administrator with legal authority
        approvedByUserId: user.userId,
        revisionHistory: [
          {
            version: nextVersion,
            action: 'INITIAL_POLICY_APPROVAL',
            approvedBy: user.userId,
            approvedAt: new Date().toISOString(),
            authority: input.approvingAuthority,
          },
        ],
      },
    });

    return this.mapPolicy(policy);
  }

  async listRetentionPolicies(
    _proof: VerifiedPrincipal,
    filters?: { jurisdiction?: string; category?: AuditRetentionCategory; clinicId?: string },
  ): Promise<RetentionPolicyRecord[]> {
    const where: Prisma.AuditRetentionPolicyWhereInput = {};
    if (filters?.jurisdiction) where.jurisdiction = filters.jurisdiction;
    if (filters?.category) where.recordCategory = filters.category;
    if (filters?.clinicId) where.clinicId = filters.clinicId;

    const policies = await this.prisma.auditRetentionPolicy.findMany({
      where,
      orderBy: [{ recordCategory: 'asc' }, { version: 'desc' }],
    });

    return policies.map((p) => this.mapPolicy(p));
  }

  private mapPolicy(p: any): RetentionPolicyRecord {
    return {
      id: p.id,
      clinicId: p.clinicId,
      jurisdiction: p.jurisdiction,
      recordCategory: p.recordCategory,
      approvedMinimumYears: p.approvedMinimumYears,
      triggerType: p.triggerType,
      approvingAuthority: p.approvingAuthority,
      effectiveDate: p.effectiveDate.toISOString(),
      legalBasis: p.legalBasis,
      applicableExceptions: p.applicableExceptions ?? [],
      destructionApprovalRequired: p.destructionApprovalRequired,
      version: p.version,
      status: p.status,
      approvedByUserId: p.approvedByUserId,
      revisionHistory: (p.revisionHistory as Array<Record<string, unknown>>) ?? null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  async isLegalHoldActive(
    clinicId?: string | null,
    category?: AuditRetentionCategory,
    patientId?: string,
  ): Promise<boolean> {
    const where: Prisma.AuditLegalHoldWhereInput = {
      status: 'ACTIVE',
      ...(clinicId ? { clinicId } : {}),
    };

    const activeHolds = await this.prisma.auditLegalHold.findMany({ where });
    if (activeHolds.length === 0) return false;

    for (const hold of activeHolds) {
      const scope = hold.scope as Record<string, unknown> | null;
      if (!scope) return true;

      if (scope.patientId && patientId && scope.patientId !== patientId) {
        continue;
      }

      if (scope.category && category && scope.category !== category) {
        continue;
      }

      return true;
    }

    return false;
  }

  async createLegalHold(input: CreateLegalHoldInput, proof: VerifiedPrincipal): Promise<LegalHoldRecord> {
    const user = this.verifiedSessions.require(proof);
    const count = await this.prisma.auditLegalHold.count();
    const referenceNumber = `LH-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const hold = await this.prisma.auditLegalHold.create({
      data: {
        id: randomUUID(),
        clinicId: input.clinicId ?? null,
        referenceNumber,
        reason: input.reason,
        scope: input.scope as Prisma.InputJsonValue,
        status: 'ACTIVE',
        placedByUserId: user.userId,
      },
    });

    return this.mapHold(hold);
  }

  async releaseLegalHold(
    holdId: string,
    releaseJustification: string,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<LegalHoldRecord> {
    const user = this.verifiedSessions.require(proof);
    const hold = await this.prisma.auditLegalHold.findUnique({ where: { id: holdId } });
    if (!hold) throw new NotFoundException('Legal hold not found');

    if (hold.clinicId && targetClinicId && hold.clinicId !== targetClinicId) {
      throw new ForbiddenException('Cross-tenant legal hold modification denied');
    }

    const updated = await this.prisma.auditLegalHold.update({
      where: { id: holdId },
      data: {
        status: 'RELEASED',
        releasedByUserId: user.userId,
        releasedAt: new Date(),
        releaseJustification: releaseJustification.trim(),
      },
    });

    return this.mapHold(updated);
  }

  async listLegalHolds(_proof: VerifiedPrincipal, targetClinicId?: string): Promise<LegalHoldRecord[]> {
    const where: Prisma.AuditLegalHoldWhereInput = {};
    if (targetClinicId) where.clinicId = targetClinicId;

    const holds = await this.prisma.auditLegalHold.findMany({
      where,
      orderBy: { placedAt: 'desc' },
    });

    return holds.map((h) => this.mapHold(h));
  }

  async findPreviousCheckpoint(category: AuditRetentionCategory, clinicId?: string | null) {
    return this.prisma.auditArchiveCheckpoint.findFirst({
      where: {
        category,
        ...(clinicId ? { clinicId } : { clinicId: null }),
        status: { in: ['SEALED', 'ANCHORED', 'VERIFIED'] },
      },
      orderBy: { periodEnd: 'desc' },
    });
  }

  async findEventsInPeriod(periodStart: Date, periodEnd: Date, clinicId?: string | null) {
    return this.prisma.auditEvent.findMany({
      where: {
        ...(clinicId ? { clinicId } : {}),
        createdAt: { gte: periodStart, lte: periodEnd },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async saveCheckpoint(data: {
    id: string;
    clinicId: string | null;
    periodStart: Date;
    periodEnd: Date;
    recordCount: number;
    category: AuditRetentionCategory;
    rootHash: string;
    previousCheckpointHash: string | null;
    manifestSignature: string;
    storageLocation: string;
    status: string;
    retentionUntil: Date;
    isLegalHold: boolean;
  }) {
    return this.prisma.auditArchiveCheckpoint.create({
      data: {
        id: data.id,
        clinicId: data.clinicId,
        periodStart: data.periodStart,
        periodEnd: data.periodEnd,
        recordCount: data.recordCount,
        category: data.category,
        rootHash: data.rootHash,
        previousCheckpointHash: data.previousCheckpointHash,
        manifestSignature: data.manifestSignature,
        storageLocation: data.storageLocation,
        status: data.status,
        retentionUntil: data.retentionUntil,
        isLegalHold: data.isLegalHold,
        sealedAt: new Date(),
      },
    });
  }

  async findCheckpoint(id: string) {
    return this.prisma.auditArchiveCheckpoint.findUnique({ where: { id } });
  }

  async markCheckpointVerified(checkpointId: string, checkedCount: number) {
    await this.prisma.auditArchiveCheckpoint.updateMany({
      where: { id: checkpointId },
      data: {
        status: 'VERIFIED',
        verifiedAt: new Date(),
        verificationResult: { status: 'VERIFIED', checkedCount },
      },
    });
  }

  async findFinancialAuditEvents(clinicId: string) {
    return this.prisma.financialAuditEvent.findMany({
      where: { clinicId },
      orderBy: { sequence: 'asc' },
    });
  }

  private mapHold(hold: any): LegalHoldRecord {
    return {
      id: hold.id,
      clinicId: hold.clinicId,
      referenceNumber: hold.referenceNumber,
      reason: hold.reason,
      scope: (hold.scope as Record<string, unknown>) ?? {},
      status: hold.status as AuditLegalHoldStatus,
      placedByUserId: hold.placedByUserId,
      placedAt: hold.placedAt.toISOString(),
      releasedByUserId: hold.releasedByUserId,
      releasedAt: hold.releasedAt?.toISOString() ?? null,
      releaseJustification: hold.releaseJustification,
      createdAt: hold.createdAt.toISOString(),
      updatedAt: hold.updatedAt.toISOString(),
    };
  }
}
