import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import type { VerifiedPrincipal } from '../prisma/verified-sessions.js';
import { AuditRetentionRepository, type CreateLegalHoldInput, type LegalHoldRecord } from '../prisma/audit-retention.repository.js';
import type { AuditRetentionCategory } from '../observability/observability.types.js';

export type { CreateLegalHoldInput, LegalHoldRecord };

@Injectable()
export class AuditRetentionService {
  private readonly logger = new Logger(AuditRetentionService.name);

  private readonly retentionPeriodsMs: Record<AuditRetentionCategory, number> = {
    ADULT: 10 * 365.25 * 24 * 60 * 60 * 1000,
    PEDIATRIC: 28 * 365.25 * 24 * 60 * 60 * 1000,
    OBSTETRIC: 25 * 365.25 * 24 * 60 * 60 * 1000,
    FINANCIAL: 10 * 365.25 * 24 * 60 * 60 * 1000,
    SECURITY: 3 * 365.25 * 24 * 60 * 60 * 1000,
  };

  constructor(private readonly repo: AuditRetentionRepository) {}

  calculateRetentionExpiry(category: AuditRetentionCategory, eventDate: Date, patientBirthDate?: Date): Date {
    if (category === 'PEDIATRIC' && patientBirthDate) {
      const expiryFromBirth = new Date(patientBirthDate.getTime() + this.retentionPeriodsMs.PEDIATRIC);
      const expiryFromEvent = new Date(eventDate.getTime() + this.retentionPeriodsMs.ADULT);
      return expiryFromBirth.getTime() > expiryFromEvent.getTime() ? expiryFromBirth : expiryFromEvent;
    }

    const duration = this.retentionPeriodsMs[category] ?? this.retentionPeriodsMs.ADULT;
    return new Date(eventDate.getTime() + duration);
  }

  async isLegalHoldActive(
    clinicId?: string | null,
    category?: AuditRetentionCategory,
    patientId?: string,
  ): Promise<boolean> {
    return this.repo.isLegalHoldActive(clinicId, category, patientId);
  }

  async canPurgeRecord(
    category: AuditRetentionCategory,
    eventDate: Date,
    clinicId?: string | null,
    patientId?: string,
  ): Promise<{ canPurge: boolean; reason: string }> {
    const holdActive = await this.isLegalHoldActive(clinicId, category, patientId);
    if (holdActive) {
      return { canPurge: false, reason: 'LEGAL_HOLD_ACTIVE' };
    }

    const expiry = this.calculateRetentionExpiry(category, eventDate);
    if (Date.now() < expiry.getTime()) {
      return { canPurge: false, reason: 'RETENTION_PERIOD_ACTIVE' };
    }

    return { canPurge: true, reason: 'RETENTION_EXPIRED_AND_NO_HOLD' };
  }

  async createLegalHold(input: CreateLegalHoldInput, proof: VerifiedPrincipal): Promise<LegalHoldRecord> {
    const hold = await this.repo.createLegalHold(input, proof);
    this.logger.warn(`Legal hold ${hold.referenceNumber} placed: ${input.reason}`);
    return hold;
  }

  async releaseLegalHold(
    holdId: string,
    releaseJustification: string,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<LegalHoldRecord> {
    if (!releaseJustification || releaseJustification.trim().length < 10) {
      throw new ForbiddenException('Legal hold release requires a detailed legal justification (min 10 chars)');
    }

    const updated = await this.repo.releaseLegalHold(holdId, releaseJustification, proof, targetClinicId);
    this.logger.warn(`Legal hold ${updated.referenceNumber} released: ${releaseJustification}`);
    return updated;
  }

  async listLegalHolds(proof: VerifiedPrincipal, targetClinicId?: string): Promise<LegalHoldRecord[]> {
    return this.repo.listLegalHolds(proof, targetClinicId);
  }
}
