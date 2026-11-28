# Clinical Software Risk Management & Hazard Analysis

## 1. Overview and Standards Alignment
Lamssa's clinical software safety and risk management system is structured in strict alignment with:
- **ISO 14971:2019** (Medical devices — Application of risk management to medical devices).
- **IEC 62304:2006/AMD 1:2015** (Medical device software — Software life cycle processes).
- **SFDA MDS-G023** (Guidance on Medical Devices Software - Cybersecurity and Safety).
- **SFDA MDS-G027** (Post-Market Surveillance and Medical Device Vigilance System).

This document serves as the formal Hazard Analysis and Software Risk Management File for Lamssa Phase 10.

---

## 2. Risk Management Process
The clinical risk management lifecycle follows a closed-loop framework:
1. **Hazard Identification:** Systematic analysis of software interfaces, decision support algorithms, and data flows.
2. **Risk Estimation:** Assessment of probability of occurrence ($P$) and severity of harm ($S$) prior to mitigation.
3. **Risk Control Measures (Inherent Safety & Architectural Safeguards):** Implementation of deterministic validation, non-overridable hard stops, two-person clinical authorization, cryptographic tamper seals, and tenant isolation.
4. **Residual Risk Evaluation:** Re-evaluation to verify residual risk is within acceptable boundaries (As Low As Reasonably Practicable - ALARP).
5. **Post-Market Surveillance & Vigilance:** Continuous feedback loop via the `SoftwareVigilanceReport` system and SFDA-aligned incident triage.

---

## 3. Clinical Software Hazard Register

| Hazard ID | Hazard Description | Hazardous Situation | Harm & Severity | Initial Risk | Implemented Control Measure | Verification Evidence | Residual Risk |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **HAZ-CDS-DOSING-01** | Algorithmic dosing failure / Unit mismatch | Pediatric prescription computed without recency check or weight unit normalization | Toxic overdose or subtherapeutic dosing; Severe/Critical ($S=4, P=3$) | **High** | 1. Weight recency validation (≤30 days).<br>2. Non-SI unit normalization to kilograms.<br>3. Strict upper limit ceiling checks. | `CdsGovernanceService.preflightOrder` & `phase-10-step-10-3-clinical-safety-adversarial.test.ts` (Test 5) | **Negligible** |
| **HAZ-CDS-CONTRA-02** | Contraindicated pediatric medication administration | Prescribing aspirin/salicylates in pediatric viral infection context | Reye's syndrome (hepatic failure, encephalopathy); Catastrophic ($S=5, P=2$) | **High** | 1. Automatic preflight contraindication detection.<br>2. High-risk alert flagged with required clinical justification.<br>3. Immutable SHA-256 sealed exception record. | `CdsGovernanceService.preflightOrder` (Code `PEDIATRIC_ASPIRIN_REYES_RISK`) (Test 5, 8) | **Acceptable (ALARP)** |
| **HAZ-CDS-NEONATAL-03** | Fatal drug incompatibility / hyperbilirubinemia | Prescribing ceftriaxone in neonates ($\le 28$ days) | Bilirubin encephalopathy (kernicterus) / fatal calcium-ceftriaxone precipitates; Fatal ($S=5, P=2$) | **Critical** | 1. **Non-overridable hard stop**.<br>2. System blocks exception override with 403 Forbidden.<br>3. Order execution cannot proceed. | `CdsGovernanceService.preflightOrder` & `submitOrderExceptionOverride` (Test 6, 7) | **Negligible** |
| **HAZ-GOV-UNAUTH-04** | Unauthorized or corrupted CDS rule activation | Administrative staff or non-clinician activating an unverified clinical decision rule | Clinicians provided with unvalidated guidance leading to systemic misdiagnosis; Critical ($S=4, P=3$) | **High** | 1. Two-person rule governance.<br>2. Anti-self-approval enforcement.<br>3. Role verification requiring verified Medical Director status. | `CdsGovernanceService.approveRule` (Test 2, 3) | **Negligible** |
| **HAZ-GOV-RECALL-05** | Delayed deactivation of unsafe or recalled algorithm | A rule identified as erroneous remains active during clinical operation | Continued generation of hazardous medical recommendations; Severe ($S=4, P=3$) | **High** | 1. Single-action Emergency Rule Suspension (`SUSPENDED`).<br>2. Instant cache invalidation.<br>3. Automatic fail-closed behavior blocking all overrides under suspended rules. | `CdsGovernanceService.emergencySuspendRule` (Test 9, 10) | **Negligible** |
| **HAZ-VIG-MISSED-06** | Software malfunction near-miss unreported to regulator | Adverse event or near miss suppressed or improperly categorized | Regulatory non-compliance, recurrence of systemic defect across clinics; Moderate ($S=3, P=3$) | **Moderate** | 1. Direct clinician vigilance logging.<br>2. Automatic `VIG-SFDA-*` sequential tracking.<br>3. Medical Director mandatory CAPA RCA triage. | `CdsGovernanceService.reportSoftwareVigilance` & `reviewSoftwareVigilance` (Test 11, 12) | **Negligible** |

---

## 4. Benefit-Risk Conclusion
All identified clinical software hazards have verified architectural mitigations. No residual risk falls in the unacceptable region. Residual risks have been reduced to acceptable levels as low as reasonably practicable (ALARP).
