# Clinical Safety Observability & Telemetry Architecture

## 1. Executive Summary & Design Scope
Lamssa Phase 10 Step 10.4 establishes a unified, privacy-safe, low-cardinality clinical observability pipeline designed to detect software-induced clinical risks, algorithm calculation failures, and unauthorized clinical actions in real time.

This architecture builds directly upon Phase 9 durable alerting (`OperationalAlert`, `AlertOutboxMessage`) and OpenTelemetry infrastructure rather than introducing redundant parallel subsystems.

---

## 2. Standardized Clinical Telemetry Schema

Every clinical safety event conforms to the `ClinicalTelemetryPayload` contract (`v1.0.0`):

```json
{
  "schemaVersion": "1.0.0",
  "eventType": "clinical.order.medication_hard_stop",
  "clinicId": "00000000-0000-0000-0000-000000000000",
  "practitionerMembershipId": "00000000-0000-0000-0000-000000000000",
  "patientId": "00000000-0000-0000-0000-000000000000",
  "encounterId": null,
  "timestamp": "2026-11-29T00:00:00.000Z",
  "severity": "HARD_STOP",
  "details": {
    "ruleCode": "PEDIATRIC_DOSING_SAFETY",
    "drugOrProcedureCode": "CEF-1000",
    "alertCode": "NEONATAL_CEFTRIAXONE_HARD_STOP",
    "hardStopTriggered": true
  }
}
```

### Supported Event Types:
- `clinical.cds.rule.proposed`
- `clinical.cds.rule.approved`
- `clinical.cds.rule.rejected`
- `clinical.cds.rule.suspended`
- `clinical.cds.rule.reinstated`
- `clinical.cds.rule.unsafe_activation_blocked`
- `clinical.order.medication_hard_stop`
- `clinical.order.high_risk_warning`
- `clinical.order.override_exception`
- `clinical.order.override_denied`
- `clinical.order.signed`
- `clinical.order.amended`
- `clinical.order.canceled`
- `clinical.cds.calculation_unexpected_failure`
- `clinical.vigilance.near_miss_logged`
- `clinical.vigilance.incident_logged`
- `clinical.vigilance.capa_created`
- `clinical.vigilance.capa_closed`
- `clinical.governance.medical_director_changed`
- `clinical.governance.privilege_revoked`
- `clinical.governance.confidential_document_accessed`
- `clinical.governance.break_glass_activated`
- `clinical.audit.integrity_violation_detected`

---

## 3. Durable Alert Routing & Escalation

Clinical safety incidents are automatically triaged by `ClinicalSafetyTelemetryService` and mapped to durable operational alerts:
- **P1_CRITICAL (Hard Stops & Tampering):** Emits alert on non-overridable hard stops and cryptographic audit mismatch.
- **P2_MAJOR (Rule Suspension & Overrides):** Emits alert on Medical Director emergency suspensions and unexpected calculation failures.
- **Transactional Outbox (`AlertOutboxDispatcher`):** Reuses the Phase 9 worker pool with `SKIP LOCKED` batch leasing, exponential backoff, and mock external notification adapters (PagerDuty, OpsGenie, Webhook).
