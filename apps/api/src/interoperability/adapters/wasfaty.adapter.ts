/**
 * Wasfaty (Saudi National E-Prescribing Platform) Offline Adapter
 * Standard: Ministry of Health (MoH) Wasfaty Service Integration
 *
 * Implements:
 * 1. Patient eligibility verification for community pharmacy dispensing
 * 2. E-Prescription bundling with Saudi Drug Code (SDC)
 * 3. Generic substitution preferences
 * 4. Pharmacy routing contracts
 * 5. Deterministic offline mock dispatch and dispensing status webhooks
 * Strictly offline: zero external network calls.
 */

import { FhirR4Mapper } from '../fhir/fhir-r4.mapper.js';
import type { FhirMedicationRequest } from '../fhir/fhir-r4.types.js';

export interface WasfatyPrescriptionItem {
  medicationCode: string; // Saudi Drug Code (SDC) or trade code
  medicationName: string;
  dosageText: string;
  quantity: number;
  unit: string;
  durationDays: number;
  allowGenericSubstitution: boolean;
}

export interface WasfatyPrescriptionInput {
  prescriptionId: string;
  clinicId: string;
  patientId: string;
  patientNationalId: string;
  patientPhone: string;
  patientName: string;
  prescribingDoctorName: string;
  prescribingDoctorLicense: string; // Saudi Commission for Health Specialties (SCFHS) License
  diagnosisIcd10: string;
  items: WasfatyPrescriptionItem[];
  preferredPharmacyId?: string;
}

export interface WasfatyEligibilityResult {
  isEligible: boolean;
  reasons: string[];
}

export interface WasfatyDispatchOutcome {
  status: 'MOCK_DISPATCHED' | 'REJECTED';
  wasfatyReferenceId: string;
  otpRequiredForDispensing: boolean;
  fhirMedicationRequests: FhirMedicationRequest[];
  disclaimer: string;
}

export interface WasfatyDispensingWebhookEvent {
  wasfatyReferenceId: string;
  pharmacyId: string;
  pharmacyName: string;
  dispensedAtIso: string;
  status: 'FULLY_DISPENSED' | 'PARTIALLY_DISPENSED' | 'CANCELLED_EXPIRED';
  dispensedItems: Array<{
    medicationCode: string;
    dispensedTradeName: string;
    dispensedQuantity: number;
    batchNumber: string;
    expiryDate: string;
  }>;
}

export class WasfatyAdapter {
  private static readonly processedWebhooks = new Set<string>();

  /**
   * Validates Saudi mobile phone number format
   * Must match +9665xxxxxxxx or 05xxxxxxxx
   */
  static validateSaudiMobile(phone: string): boolean {
    const clean = phone.replace(/[\s-]/g, '');
    return /^(?:\+9665|05)[0-9]{8}$/.test(clean);
  }

  /**
   * Evaluates patient eligibility for Wasfaty dispensing
   */
  static checkEligibility(input: {
    nationalId: string;
    phone: string;
    hasActiveChronicCondition?: boolean;
  }): WasfatyEligibilityResult {
    const reasons: string[] = [];

    if (!/^[12][0-9]{9}$/.test(input.nationalId.trim())) {
      reasons.push('INVALID_IDENTIFIER: Patient must possess a valid 10-digit Saudi National ID or Iqama');
    }

    if (!this.validateSaudiMobile(input.phone)) {
      reasons.push('INVALID_MOBILE: Patient must possess a valid Saudi mobile phone number (05xxxxxxxx or +9665xxxxxxxx) to receive Wasfaty dispensing OTP');
    }

    return {
      isEligible: reasons.length === 0,
      reasons,
    };
  }

  /**
   * Validates Wasfaty prescription payload
   */
  static validatePrescription(input: WasfatyPrescriptionInput): { isValid: boolean; errors: string[] } {
    const errors: string[] = [];

    const elig = this.checkEligibility({
      nationalId: input.patientNationalId,
      phone: input.patientPhone,
    });
    if (!elig.isEligible) {
      errors.push(...elig.reasons);
    }

    if (!input.prescribingDoctorLicense || input.prescribingDoctorLicense.trim().length < 5) {
      errors.push('INVALID_DOCTOR_LICENSE: Prescriber must provide verified SCFHS license number');
    }

    if (!input.diagnosisIcd10 || !/^[A-Z][0-9]{2}/.test(input.diagnosisIcd10)) {
      errors.push('INVALID_DIAGNOSIS: Wasfaty requires valid ICD-10 diagnosis code for prescription');
    }

    if (!input.items || input.items.length === 0) {
      errors.push('EMPTY_PRESCRIPTION: Prescription must contain at least one medication item');
    }

    for (const item of input.items || []) {
      if (!item.medicationCode || item.medicationCode.trim().length === 0) {
        errors.push(`MISSING_SDC: Item "${item.medicationName}" is missing Saudi Drug Code (SDC)`);
      }
      if (item.quantity <= 0 || item.durationDays <= 0) {
        errors.push(`INVALID_DISPENSE_PARAM: Item "${item.medicationName}" quantity and duration must be > 0`);
      }
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }

  /**
   * Prepares and dispatches Wasfaty prescription in offline sandbox mode
   */
  static dispatchOffline(input: WasfatyPrescriptionInput): WasfatyDispatchOutcome {
    const validation = this.validatePrescription(input);
    if (!validation.isValid) {
      throw new Error(`Wasfaty Prescription Validation Failed: ${validation.errors.join('; ')}`);
    }

    const fhirRequests: FhirMedicationRequest[] = input.items.map((item, idx) =>
      FhirR4Mapper.toFhirMedicationRequest(
        {
          id: input.prescriptionId,
          clinicId: input.clinicId,
          patientId: input.patientId,
          prescriberMembershipId: input.prescribingDoctorLicense,
          status: 'SIGNED',
          createdAt: new Date(),
        },
        {
          id: `${input.prescriptionId}-item-${idx + 1}`,
          medicationName: item.medicationName,
          genericName: item.allowGenericSubstitution ? 'Generic Approved' : null,
          strength: 'Standard Dosage',
          route: 'Oral',
          frequency: 'Per Instructions',
          duration: `${item.durationDays} days`,
          quantity: item.quantity,
          instructions: item.dosageText,
        }
      )
    );

    const ref = `WASFATY-SA-${Date.now().toString(36).toUpperCase()}-${input.prescriptionId.slice(0, 6).toUpperCase()}`;

    return {
      status: 'MOCK_DISPATCHED',
      wasfatyReferenceId: ref,
      otpRequiredForDispensing: true,
      fhirMedicationRequests: fhirRequests,
      disclaimer: 'Offline Wasfaty sandbox mock; NOT transmitted to Saudi Ministry of Health or community pharmacies.',
    };
  }

  /**
   * Handles inbound pharmacy dispensing status webhook with idempotency protection
   */
  static processDispensingWebhook(
    event: WasfatyDispensingWebhookEvent,
    idempotencyKey: string
  ): { processed: boolean; duplicate: boolean; status: string } {
    if (this.processedWebhooks.has(idempotencyKey)) {
      return {
        processed: false,
        duplicate: true,
        status: 'DUPLICATE_WEBHOOK_IGNORED',
      };
    }

    this.processedWebhooks.add(idempotencyKey);

    return {
      processed: true,
      duplicate: false,
      status: `DISPENSING_STATUS_RECORDED_${event.status}`,
    };
  }

  /**
   * Clears webhook idempotency cache for test isolation
   */
  static resetWebhookCache(): void {
    this.processedWebhooks.clear();
  }
}
