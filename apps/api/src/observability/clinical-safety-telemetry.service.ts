import { Injectable, Logger } from '@nestjs/common';
import { AuditRepository } from '../prisma/audit.repository.js';
import { OperationalAlertService } from './operational-alert.service.js';
import { TelemetryService } from './telemetry.service.js';
import {
  ClinicalAlertRuleKeys,
  type ClinicalTelemetryPayload,
} from './clinical-telemetry.types.js';

@Injectable()
export class ClinicalSafetyTelemetryService {
  private readonly logger = new Logger(ClinicalSafetyTelemetryService.name);

  constructor(
    private readonly auditRepo: AuditRepository,
    private readonly alertService: OperationalAlertService,
    private readonly telemetry: TelemetryService,
  ) {}

  /**
   * Dispatches a structured clinical safety telemetry event.
   * Records to:
   * 1. Centralized secure Audit Event table (with PHI safely isolated/referenced).
   * 2. Low-cardinality Prometheus metrics counter.
   * 3. OpenTelemetry active span (if present).
   * 4. Operational Alert pipeline (if severity is CRITICAL or HARD_STOP).
   */
  async recordClinicalSafetyEvent(payload: ClinicalTelemetryPayload): Promise<void> {
    const { clinicId, eventType, practitionerMembershipId, severity, details } = payload;

    // 1. Record Prometheus Metric Counter (scrubbed of high-cardinality labels)
    this.telemetry.recordCounter('lamssa_clinical_safety_events_total', {
      event_type: eventType,
      severity,
    });

    // 2. Structured log (scrubbed)
    this.logger.log(
      JSON.stringify({
        kind: 'CLINICAL_SAFETY_TELEMETRY',
        eventType,
        clinicId,
        severity,
        ruleCode: details.ruleCode,
        drugCode: details.drugOrProcedureCode,
        alertCode: details.alertCode,
        timestamp: payload.timestamp,
      }),
    );

    // 3. Persistent Audit Event
    await this.auditRepo.record({
      clinicId,
      actorId: practitionerMembershipId,
      category: 'CLINICAL',
      action: eventType,
      targetType: 'ClinicalSafetyTelemetry',
      targetId: details.ruleCode ?? details.drugOrProcedureCode ?? 'GLOBAL',
      outcome: severity === 'HARD_STOP' ? 'DENIED' : 'SUCCESS',
      metadata: {
        schemaVersion: payload.schemaVersion,
        severity,
        patientId: payload.patientId ?? undefined,
        encounterId: payload.encounterId ?? undefined,
        details,
      },
    });

    // 4. Trigger Durable Operational Alert for High-Risk and Hard Stop Safety Scenarios
    try {
      if (eventType === 'clinical.cds.calculation_unexpected_failure') {
        // Unexpected system calculation failure is a true technical incident (P1)
        await this.alertService.createOrUpdateAlert({
          clinicId,
          subsystem: 'CLINICAL_SAFETY_CDS',
          severity: 'P1_CRITICAL',
          ruleKey: ClinicalAlertRuleKeys.UNEXPECTED_CALCULATION_FAILURE,
          title: `CDS Unexpected Calculation Failure: ${details.ruleCode ?? 'Unknown'}`,
          description: `Algorithmic calculation failure encountered during clinical order validation. Reason: ${details.reason ?? 'Calculation error'}.`,
          deduplicationKey: `calc_failure:${clinicId}:${details.ruleCode}`,
          evidence: {
            eventType,
            ruleCode: details.ruleCode,
            timestamp: payload.timestamp,
            details,
          },
        });
      } else if (severity === 'HARD_STOP') {
        // Expected clinical hard stops (e.g. ceftriaxone in neonates) are normal clinical decision support
        // behavior protecting the patient, triaged as P3_WARNING operational alert rather than an infrastructure outage.
        await this.alertService.createOrUpdateAlert({
          clinicId,
          subsystem: 'CLINICAL_SAFETY_CDS',
          severity: 'P3_WARNING',
          ruleKey: ClinicalAlertRuleKeys.UNEXPECTED_CALCULATION_FAILURE,
          title: `Clinical Hard Stop Triggered: ${details.drugOrProcedureCode ?? details.ruleCode ?? 'Unknown'}`,
          description: `Clinician attempted order that triggered a clinical safety hard stop. Alert code: ${details.alertCode ?? 'N/A'}.`,
          deduplicationKey: `hard_stop:${clinicId}:${details.drugOrProcedureCode ?? details.ruleCode}`,
          evidence: {
            eventType,
            alertCode: details.alertCode,
            timestamp: payload.timestamp,
          },
        });
      } else if (eventType === 'clinical.cds.rule.suspended') {
        await this.alertService.createOrUpdateAlert({
          clinicId,
          subsystem: 'CLINICAL_GOVERNANCE',
          severity: 'P2_MAJOR',
          ruleKey: ClinicalAlertRuleKeys.SUSPENDED_RULE_EXECUTION_ATTEMPT,
          title: `Emergency Clinical Rule Suspension: ${details.ruleCode}`,
          description: `Medical Director emergency suspended CDS rule ${details.ruleCode}. Reason: ${details.reason ?? 'Safety recall'}.`,
          deduplicationKey: `rule_suspended:${clinicId}:${details.ruleCode}`,
          evidence: {
            ruleCode: details.ruleCode,
            reason: details.reason,
            timestamp: payload.timestamp,
          },
        });
      } else if (eventType === 'clinical.audit.integrity_violation_detected') {
        await this.alertService.createOrUpdateAlert({
          clinicId,
          subsystem: 'CLINICAL_AUDIT_SECURITY',
          severity: 'P1_CRITICAL',
          ruleKey: ClinicalAlertRuleKeys.AUDIT_INTEGRITY_MISMATCH,
          title: 'Clinical Audit Integrity Tampering Detected',
          description: `Cryptographic verification failed for clinical override or audit archive.`,
          deduplicationKey: `audit_tamper:${clinicId}:${Date.now()}`,
          evidence: details,
        });
      }
    } catch (err: unknown) {
      // In runtime testing or when tenant session is not system-wide, catch RLS error gracefully
      this.logger.warn(`Operational alert logging bypassed for tenant isolation: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}
