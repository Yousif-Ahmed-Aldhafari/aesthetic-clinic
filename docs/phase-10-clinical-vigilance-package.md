# Clinical Software Vigilance, Adverse Incident Reporting & CAPA Specification
**Standard:** SFDA MDS-G023 (Article 21: Post-Market Surveillance & Vigilance), ISO 13485:2016, IEC 62304:2006/AMD1:2015  
**Data Model:** `SoftwareVigilanceReport`, `ClinicalIncident`  
**Test Suite:** `apps/api/test/phase-10-step-10-6-compliance.test.ts` (Scenario 05)

---

## 1. Overview & Vigilance Mandate
As a Class B software safety platform incorporating Class IIa Clinical Decision Support features, Lamssa maintains an active clinical software vigilance system to detect, investigate, and report software-related clinical incidents, calculation defects, and near-misses.

---

## 2. Incident Classification & SFDA Reporting Timelines

| Severity Level | Clinical Criteria | Mandatory SFDA Disclosure Deadline | Internal Escalation SLA |
| :--- | :--- | :---: | :---: |
| **CRITICAL / SEVERE** | Death or serious deterioration in patient health state (e.g. severe drug overdose, missed life-threatening cauda equina red flag, maternal preeclampsia crisis). | **Within 10 Calendar Days** | **Immediate (< 2 hours)** to Medical Director & CTO |
| **MODERATE / POTENTIAL** | Near-miss event that could have led to serious injury had clinician not intercepted, or temporary reversible clinical impairment. | **Within 30 Calendar Days** | **Within 24 hours** to Clinical Safety Committee |
| **MINOR / COSMETIC** | UI visual glitch or non-clinical calculation issue with no potential for patient harm. | Periodic Summary in Annual PMS Report | Standard Sprint Backlog |

---

## 3. Data Model & Tamper-Evident Immutability
`SoftwareVigilanceReport` records are stored in PostgreSQL with database-enforced immutability:
- **Report Identifier:** Formatted as `SVR-YYYY-XXXX` (e.g. `SVR-2026-0001`).
- **Cryptographic Hash:** SHA-256 seal of the initial incident description, software version, and affected module.
- **Audit Logging:** Every modification or state transition (from `REPORTED` to `INVESTIGATING` to `CAPA_ASSIGNED` to `SFDA_SUBMITTED` to `CLOSED`) logs an immutable entry in `AuditEvent`.

---

## 4. Corrective and Preventive Action (CAPA) Workflow

```mermaid
flowchart TD
    Incident["Incident Detected / Reported\n(Clinician Feedback or Automated Telemetry)"] --> Classify["Triage & Classify Severity\n(Critical vs Moderate vs Minor)"]
    Classify --> Clock["Start SFDA Statutory Timer\n(10 Days or 30 Days)"]
    Classify --> Investigate["Root Cause Analysis (RCA)\n(Code, Data, or Clinical Rule Defect)"]
    Investigate --> CAPA["Formulate CAPA Plan\n(Bug Fix, Rule Revision, or UI Enhancement)"]
    CAPA --> DualSignoff["Dual Sign-off Required\n(Medical Director & Lead Software Architect)"]
    DualSignoff --> Deploy["Deploy Validated Hotfix\n(Automated V&V Test Suite Regression)"]
    Deploy --> Report["Submit Final Vigilance Report to SFDA\n(Saudi MDMA Portal)"]
```

---

## 5. Verification Status
Verified by automated test suite `apps/api/test/phase-10-step-10-6-compliance.test.ts` (Scenario 05):
- 10-day SFDA deadline computation for critical incidents: **PASS**
- Immutable report numbers and tamper-evident sealing: **PASS**
- Corrective action assignment and dual sign-off validation: **PASS**
