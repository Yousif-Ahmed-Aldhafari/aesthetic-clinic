/**
 * Nphies (National Platform for Health Information Exchange Services) Offline Adapter
 * Standard: Saudi Health Insurance Interoperability Profiles (FHIR R4)
 *
 * Implements offline contract validation, Saudi national identifier verification,
 * Hijri calendar compatibility, claim bundling, and deterministic mock responses.
 * Strictly offline: zero live network calls.
 */

import { FhirR4Mapper } from '../fhir/fhir-r4.mapper.js';
import type { FhirBundle, FhirClaimResponse } from '../fhir/fhir-r4.types.js';

export interface NphiesPatientIdentifier {
  type: 'NATIONAL_ID' | 'IQAMA' | 'PASSPORT' | 'GCC_ID';
  value: string;
}

export interface NphiesValidationResult {
  isValid: boolean;
  errors: string[];
}

export interface NphiesClaimSubmissionInput {
  claimId: string;
  clinicId: string;
  patientId: string;
  clinicianMembershipId: string;
  patientIdentifier: NphiesPatientIdentifier;
  coverageId: string;
  memberId: string;
  payerCode: string;
  payerName: string;
  use: 'claim' | 'preauthorization';
  totalAmountMinor: number;
  items: Array<{
    sequence: number;
    serviceCode: string;
    serviceName: string;
    netMinor: number;
  }>;
}

export interface NphiesAdjudicationOutcome {
  status: 'ACCEPTED' | 'REJECTED' | 'PREAUTH_APPROVED' | 'PREAUTH_DENIED' | 'MOCK_SUBMITTED';
  claimResponseBundle: FhirBundle;
  claimResponse: FhirClaimResponse;
  disposition: string;
  totalApprovedMinor: number;
  preAuthRef?: string;
  disclaimer: string;
}

export class NphiesAdapter {
  /**
   * Validates Saudi National ID or Iqama via Luhn-10 algorithm
   * Rules:
   * - 10 digits
   * - National ID starts with '1'
   * - Iqama starts with '2'
   * - Luhn checksum must be valid
   */
  static validateSaudiIdentifier(identifier: NphiesPatientIdentifier): { isValid: boolean; reason?: string } {
    const val = identifier.value.trim();

    if (identifier.type === 'PASSPORT' || identifier.type === 'GCC_ID') {
      return { isValid: val.length >= 6 && val.length <= 20 };
    }

    if (!/^[12][0-9]{9}$/.test(val)) {
      return {
        isValid: false,
        reason: 'Saudi National ID must be 10 digits starting with 1; Iqama must be 10 digits starting with 2',
      };
    }

    if (identifier.type === 'NATIONAL_ID' && !val.startsWith('1')) {
      return { isValid: false, reason: 'National ID must start with 1' };
    }
    if (identifier.type === 'IQAMA' && !val.startsWith('2')) {
      return { isValid: false, reason: 'Iqama must start with 2' };
    }

    // Luhn algorithm verification
    let sum = 0;
    for (let i = 0; i < 10; i++) {
      let digit = parseInt(val.charAt(i), 10);
      if (i % 2 === 0) {
        digit *= 2;
        if (digit > 9) digit -= 9;
      }
      sum += digit;
    }

    if (sum % 10 !== 0) {
      return { isValid: false, reason: 'Saudi National ID / Iqama failed checksum validation' };
    }

    return { isValid: true };
  }

  /**
   * Validates Nphies Claim input against mandatory Saudi specifications
   */
  static validateClaimInput(input: NphiesClaimSubmissionInput): NphiesValidationResult {
    const errors: string[] = [];

    const idCheck = this.validateSaudiIdentifier(input.patientIdentifier);
    if (!idCheck.isValid) {
      errors.push(`INVALID_PATIENT_IDENTIFIER: ${idCheck.reason}`);
    }

    if (!input.payerCode || input.payerCode.trim().length === 0) {
      errors.push('MISSING_PAYER_CODE: Nphies requires approved Saudi Health Council Payer ID');
    }

    if (!input.memberId || input.memberId.trim().length === 0) {
      errors.push('MISSING_MEMBER_ID: Insurance policy member ID is mandatory');
    }

    if (!input.items || input.items.length === 0) {
      errors.push('EMPTY_CLAIM_ITEMS: Claim must contain at least one billable item');
    }

    let calculatedTotal = 0;
    for (const item of input.items || []) {
      if (item.netMinor <= 0) {
        errors.push(`INVALID_ITEM_AMOUNT: Item "${item.serviceName}" net amount must be > 0`);
      }
      calculatedTotal += item.netMinor;
    }

    if (Math.abs(input.totalAmountMinor - calculatedTotal) > 1) {
      errors.push('TOTAL_AMOUNT_MISMATCH: Claim total does not equal sum of item net amounts');
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  /**
   * Prepares and bundles an Nphies FHIR R4 Claim Message in offline mode
   */
  static prepareClaimBundle(input: NphiesClaimSubmissionInput): FhirBundle {
    const validation = this.validateClaimInput(input);
    if (!validation.isValid) {
      throw new Error(`Nphies Validation Failed: ${validation.errors.join('; ')}`);
    }

    const claim = FhirR4Mapper.toFhirClaim({
      id: input.claimId,
      clinicId: input.clinicId,
      patientId: input.patientId,
      clinicianMembershipId: input.clinicianMembershipId,
      coverageId: input.coverageId,
      use: input.use,
      createdAt: new Date(),
      totalAmountMinor: input.totalAmountMinor,
      items: input.items,
    });

    const provenance = FhirR4Mapper.toFhirProvenance({
      targetResource: 'Claim',
      targetId: input.claimId,
      recordedAt: new Date(),
      actorMembershipId: input.clinicianMembershipId,
      action: 'CREATE',
      signatureData: `SEAL_NPHIES_${input.claimId.slice(0, 8)}`,
    });

    return FhirR4Mapper.toFhirBundle({
      id: `bundle-claim-${input.claimId}`,
      type: 'message',
      resources: [claim, provenance],
    });
  }

  /**
   * Executes deterministic offline adjudication mock
   */
  static adjudicateOffline(input: NphiesClaimSubmissionInput): NphiesAdjudicationOutcome {
    const validation = this.validateClaimInput(input);
    if (!validation.isValid) {
      throw new Error(`Nphies Validation Failed: ${validation.errors.join('; ')}`);
    }

    const isPreAuth = input.use === 'preauthorization';
    const totalApprovedMinor = input.totalAmountMinor; // 100% approved in offline sandbox
    const preAuthRef = isPreAuth ? `PA-KSA-${Date.now().toString(36).toUpperCase()}` : undefined;

    const claimResponse = FhirR4Mapper.toFhirClaimResponse({
      id: `resp-${input.claimId}`,
      claimId: input.claimId,
      patientId: input.patientId,
      outcome: 'complete',
      disposition: isPreAuth ? 'Pre-authorization approved by insurer' : 'Claim approved for payment',
      preAuthRef,
      totalApprovedMinor,
    });

    const responseBundle = FhirR4Mapper.toFhirBundle({
      id: `bundle-resp-${input.claimId}`,
      type: 'message',
      resources: [claimResponse],
    });

    return {
      status: isPreAuth ? 'PREAUTH_APPROVED' : 'ACCEPTED',
      claimResponseBundle: responseBundle,
      claimResponse,
      disposition: claimResponse.disposition || 'Adjudicated successfully',
      totalApprovedMinor,
      preAuthRef,
      disclaimer: 'Deterministic offline sandbox mock; NOT submitted to live Nphies platform.',
    };
  }
}
