/**
 * Clinical Safety Observability & Telemetry Definitions
 * Phase 10 Step 10.4: Standardized Schemas for Clinical Safety Events & Alerts
 */

export const ClinicalTelemetryEventTypes = [
  'clinical.cds.rule.proposed',
  'clinical.cds.rule.approved',
  'clinical.cds.rule.rejected',
  'clinical.cds.rule.suspended',
  'clinical.cds.rule.reinstated',
  'clinical.cds.rule.unsafe_activation_blocked',
  'clinical.order.medication_hard_stop',
  'clinical.order.high_risk_warning',
  'clinical.order.override_exception',
  'clinical.order.override_denied',
  'clinical.order.signed',
  'clinical.order.amended',
  'clinical.order.canceled',
  'clinical.cds.calculation_unexpected_failure',
  'clinical.vigilance.near_miss_logged',
  'clinical.vigilance.incident_logged',
  'clinical.vigilance.capa_created',
  'clinical.vigilance.capa_closed',
  'clinical.governance.medical_director_changed',
  'clinical.governance.privilege_revoked',
  'clinical.governance.confidential_document_accessed',
  'clinical.governance.break_glass_activated',
  'clinical.audit.integrity_violation_detected',
] as const;

export type ClinicalTelemetryEventType = (typeof ClinicalTelemetryEventTypes)[number];

export interface ClinicalTelemetryPayload {
  schemaVersion: '1.0.0';
  eventType: ClinicalTelemetryEventType;
  clinicId: string;
  branchId?: string | null;
  patientId?: string | null;
  encounterId?: string | null;
  practitionerMembershipId: string;
  timestamp: string; // ISO-8601
  severity: 'INFO' | 'WARNING' | 'CRITICAL' | 'HARD_STOP';
  details: {
    ruleCode?: string;
    ruleVersion?: number;
    drugOrProcedureCode?: string;
    alertCode?: string;
    clinicalJustification?: string;
    hardStopTriggered?: boolean;
    sha256Seal?: string;
    reportNumber?: string;
    reason?: string;
    [key: string]: unknown;
  };
}

export const ClinicalAlertRuleKeys = {
  UNEXPECTED_CALCULATION_FAILURE: 'CLN_ALERT_CALCULATION_FAILURE',
  REPEATED_INVALID_RULE_EXECUTION: 'CLN_ALERT_REPEATED_INVALID_RULE',
  SUSPENDED_RULE_EXECUTION_ATTEMPT: 'CLN_ALERT_SUSPENDED_RULE_ATTEMPT',
  UNAUTHORIZED_CLINICAL_APPROVAL: 'CLN_ALERT_UNAUTHORIZED_APPROVAL',
  UNAUTHORIZED_OVERRIDE_ATTEMPT: 'CLN_ALERT_UNAUTHORIZED_OVERRIDE',
  OVERRIDE_INTEGRITY_MISMATCH: 'CLN_ALERT_OVERRIDE_INTEGRITY_MISMATCH',
  MISSING_SAFETY_AUDIT_EVENT: 'CLN_ALERT_MISSING_SAFETY_AUDIT',
  SOFTWARE_VIGILANCE_BACKLOG: 'CLN_ALERT_VIGILANCE_BACKLOG',
  OVERDUE_CAPA_REVIEW: 'CLN_ALERT_OVERDUE_CAPA',
  UNACKNOWLEDGED_CRITICAL_INCIDENT: 'CLN_ALERT_UNACK_CRITICAL_INCIDENT',
  AUDIT_INTEGRITY_MISMATCH: 'CLN_ALERT_AUDIT_INTEGRITY_MISMATCH',
  LEGAL_HOLD_VIOLATION: 'CLN_ALERT_LEGAL_HOLD_VIOLATION',
} as const;
