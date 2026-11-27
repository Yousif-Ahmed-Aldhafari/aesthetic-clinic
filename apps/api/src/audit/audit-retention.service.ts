import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import type { VerifiedPrincipal } from '../prisma/verified-sessions.js';
import {
  AuditRetentionRepository,
  type CreateLegalHoldInput,
  type LegalHoldRecord,
  type RetentionPolicyRecord,
  type CreateRetentionPolicyInput,
} from '../prisma/audit-retention.repository.js';
import type { AuditRetentionCategory } from '../observability/observability.types.js';

export type { CreateLegalHoldInput, LegalHoldRecord, RetentionPolicyRecord, CreateRetentionPolicyInput };

export interface PurgeEvaluationResult {
  canPurge: boolean;
  reason: 'LEGAL_HOLD_ACTIVE' | 'RETENTION_PERIOD_ACTIVE' | 'NO_APPROVED_RETENTION_POLICY' | 'DESTRUCTION_APPROVAL_REQUIRED' | 'RETENTION_EXPIRED_AND_NO_HOLD';
  policyId?: string;
  policyVersion?: number;
  approvedMinimumYears?: number;
  expiryDate?: string;
  approvingAuthority?: string;
  legalBasis?: string;
}

@Injectable()
export class AuditRetentionService {
  private readonly logger = new Logger(AuditRetentionService.name);

  // Baseline reference fallbacks (used strictly for default estimation when approved policy is unavailable)
  private readonly fallbackPeriodsMs: Record<AuditRetentionCategory, number> = {
    ADULT: 10 * 365.25 * 24 * 60 * 60 * 1000,
    PEDIATRIC: 28 * 365.25 * 24 * 60 * 60 * 1000,
    OBSTETRIC: 25 * 365.25 * 24 * 60 * 60 * 1000,
    FINANCIAL: 10 * 365.25 * 24 * 60 * 60 * 1000,
    SECURITY: 3 * 365.25 * 24 * 60 * 60 * 1000,
  };

  constructor(private readonly repo: AuditRetentionRepository) {}

  /**
   * Calculates retention expiration based on category, event date, and patient age.
   * If an approved policy is available, calculates according to the policy's triggerType and minimum years.
   */
  calculateRetentionExpiry(
    category: AuditRetentionCategory,
    eventDate: Date,
    patientBirthDate?: Date,
    policy?: RetentionPolicyRecord | null,
  ): Date {
    if (policy && policy.status === 'APPROVED') {
      const yearsMs = policy.approvedMinimumYears * 365.25 * 24 * 60 * 60 * 1000;
      if (policy.triggerType === 'AGE_OF_MAJORITY' && patientBirthDate) {
        const expiryFromBirth = new Date(patientBirthDate.getTime() + yearsMs);
        const expiryFromEvent = new Date(eventDate.getTime() + 10 * 365.25 * 24 * 60 * 60 * 1000);
        return expiryFromBirth.getTime() > expiryFromEvent.getTime() ? expiryFromBirth : expiryFromEvent;
      }
      return new Date(eventDate.getTime() + yearsMs);
    }

    // Default statutory fallback
    if (category === 'PEDIATRIC' && patientBirthDate) {
      const expiryFromBirth = new Date(patientBirthDate.getTime() + this.fallbackPeriodsMs.PEDIATRIC);
      const expiryFromEvent = new Date(eventDate.getTime() + this.fallbackPeriodsMs.ADULT);
      return expiryFromBirth.getTime() > expiryFromEvent.getTime() ? expiryFromBirth : expiryFromEvent;
    }

    const duration = this.fallbackPeriodsMs[category] ?? this.fallbackPeriodsMs.ADULT;
    return new Date(eventDate.getTime() + duration);
  }

  async isLegalHoldActive(
    clinicId?: string | null,
    category?: AuditRetentionCategory,
    patientId?: string,
  ): Promise<boolean> {
    return this.repo.isLegalHoldActive(clinicId, category, patientId);
  }

  /**
   * Evaluates whether a record can be purged.
   * FAILS CLOSED: If no approved, jurisdiction-specific retention policy exists,
   * irreversible deletion is strictly prohibited (reason: 'NO_APPROVED_RETENTION_POLICY').
   */
  async canPurgeRecord(
    category: AuditRetentionCategory,
    eventDate: Date,
    clinicId?: string | null,
    patientId?: string,
    jurisdiction = 'SA',
    patientBirthDate?: Date,
  ): Promise<PurgeEvaluationResult> {
    // 1. Unconditional Legal Hold Check
    const holdActive = await this.isLegalHoldActive(clinicId, category, patientId);
    if (holdActive) {
      return { canPurge: false, reason: 'LEGAL_HOLD_ACTIVE' };
    }

    // 2. Fetch Configurable, Versioned Retention Policy
    const policy = await this.repo.findApprovedPolicy(category, jurisdiction, clinicId);
    if (!policy || policy.status !== 'APPROVED') {
      this.logger.warn(
        `Purge denied for category ${category} in jurisdiction ${jurisdiction}: No approved retention policy found. Failing closed.`,
      );
      return {
        canPurge: false,
        reason: 'NO_APPROVED_RETENTION_POLICY',
      };
    }

    // 3. Calculate Retention Expiry based on approved policy
    const expiry = this.calculateRetentionExpiry(category, eventDate, patientBirthDate, policy);
    if (Date.now() < expiry.getTime()) {
      return {
        canPurge: false,
        reason: 'RETENTION_PERIOD_ACTIVE',
        policyId: policy.id,
        policyVersion: policy.version,
        approvedMinimumYears: policy.approvedMinimumYears,
        expiryDate: expiry.toISOString(),
        approvingAuthority: policy.approvingAuthority,
        legalBasis: policy.legalBasis,
      };
    }

    // 4. Enforce Destruction Approval Gate if mandated by policy
    if (policy.destructionApprovalRequired) {
      return {
        canPurge: false,
        reason: 'DESTRUCTION_APPROVAL_REQUIRED',
        policyId: policy.id,
        policyVersion: policy.version,
        approvedMinimumYears: policy.approvedMinimumYears,
        expiryDate: expiry.toISOString(),
        approvingAuthority: policy.approvingAuthority,
        legalBasis: policy.legalBasis,
      };
    }

    return {
      canPurge: true,
      reason: 'RETENTION_EXPIRED_AND_NO_HOLD',
      policyId: policy.id,
      policyVersion: policy.version,
      approvedMinimumYears: policy.approvedMinimumYears,
      expiryDate: expiry.toISOString(),
      approvingAuthority: policy.approvingAuthority,
      legalBasis: policy.legalBasis,
    };
  }

  async createRetentionPolicy(input: CreateRetentionPolicyInput, proof: VerifiedPrincipal): Promise<RetentionPolicyRecord> {
    const policy = await this.repo.createRetentionPolicy(input, proof);
    this.logger.log(
      `Configured retention policy v${policy.version} for ${policy.recordCategory} in ${policy.jurisdiction} (${policy.approvedMinimumYears}y, authority: ${policy.approvingAuthority})`,
    );
    return policy;
  }

  async listRetentionPolicies(
    proof: VerifiedPrincipal,
    filters?: { jurisdiction?: string; category?: AuditRetentionCategory; clinicId?: string },
  ): Promise<RetentionPolicyRecord[]> {
    return this.repo.listRetentionPolicies(proof, filters);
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
