# Clinical Software Vigilance, Adverse Incident Reporting & CAPA Specification
**Standard:** SFDA MDS-G023 (Article 21: Post-Market Surveillance & Vigilance), SFDA MDS-G008 (Adverse Event & Recall Reporting), ISO 13485:2016, IEC 62304:2006/AMD1:2015
**Data Model:** `SoftwareVigilanceReport`, `ClinicalIncident`  
**Test Suite:** `apps/api/test/phase-10-step-10-6-compliance.test.ts` (Scenario 05)

---

## 1. Overview & Vigilance Mandate
As a Class B software safety platform incorporating Class IIa Clinical Decision Support features, Lamssa maintains an active clinical software vigilance system to detect, investigate, and report software-related clinical incidents, calculation defects, and near-misses.

---

## 2. Incident Classification & SFDA Reporting Timelines

In accordance with official SFDA guidance **MDS-G008 (Requirements for Adverse Events and Recalls Reporting for Medical Devices, Version 2.0, published April 2021)**, incident disclosure deadlines are calculated strictly from the **Awareness Date** (the date on which any employee, clinical staff, or technical representative first learns of the adverse event or safety hazard):

| Severity Level | Clinical Criteria | Mandatory SFDA Disclosure Deadline | Working-Day vs Calendar-Day Rule | Internal Escalation SLA |
| :--- | :--- | :---: | :---: | :---: |
| **SERIOUS PUBLIC HEALTH THREAT** | Incident representing an imminent hazard of significant public health impact, epidemic risk, or widespread multi-facility patient injury. | **Within 2 Working Days** | SFDA MDS-G008 Art. 11 specifies 2 working days (emergency calendar fallback = 2 calendar days). | **Immediate (< 1 hour)** to Medical Director, CISO & Legal |
| **UNANTICIPATED DEATH OR SERIOUS INJURY** | Incident directly or indirectly causing death, life-threatening condition, permanent impairment of body function, or hospitalization (e.g. fatal drug interaction, missed cauda equina red flag, untreated preeclampsia). | **Within 10 Working Days** | Authoritative SFDA MDS-G008 timeline is 10 working days (historically referenced as 10 calendar days in earlier international drafts). | **Immediate (< 2 hours)** to Medical Director & CTO |
| **OTHER REPORTABLE INCIDENT / NEAR MISS** | Incident that could have led to death or serious injury if recurring or had the clinician not intervened, or temporary reversible clinical impairment. | **Within 30 Working Days** | 30 working days for supplemental investigation; initial notice within 30 days. | **Within 24 hours** to Clinical Safety Committee |
| **NON-REPORTABLE DEFECT / COMPLAINT** | Cosmetic UI defect, administrative calculation glitch, or software defect with zero potential for clinical harm. | Periodic Summary in Annual PMS Report (Non-reportable individually) | Handled via internal QMS / CAPA and ISO 14971 risk management file. | Standard Sprint Backlog & QMS Review |

### 2.1 Awareness Date & Calendar Day Rules
- **Awareness Date (Day 0):** The day when Lamssa staff, clinic practitioners, or automated telemetry registers the incident.
- **Saudi Working Day Definition:** Official working days in the Kingdom of Saudi Arabia are Sunday through Thursday. Friday and Saturday are statutory weekend rest days. Official national holidays (Saudi National Day, Founding Day, Eid Al-Fitr, Eid Al-Adha) are excluded from the working-day count.
- **Clock Stoppage:** The statutory disclosure timer cannot be paused for ongoing internal root-cause investigations; preliminary notification must be submitted within the statutory window, followed by supplemental investigation updates.

---

## 3. Human Approval & Regulatory Boundary Controls
- **Mandatory Human Approval:** Under no circumstances will automated systems dispatch incident reports to the SFDA Medical Device National Registry (MDNR) or National Center for Medical Device Reporting (NCMDR). Every disclosure requires dual human authorization:
  1. **Medical Director** (clinical impact and risk assessment sign-off).
  2. **Designated Regulatory Affairs Lead / QPMDV** (regulatory classification and submission sign-off).
- **Internal vs External Identifier Separation:**
  - Internal reports use the prefix: `LAM-SVR-YYYY-XXXX` (e.g., `LAM-SVR-2026-0001`).
  - Internal identifiers must NEVER be represented to clients, auditors, or authorities as official SFDA acknowledgment numbers.
  - Official SFDA tracking numbers (e.g., `NCMDR-XXXXXXXX`) are recorded in an immutable `externalRegistryRef` audit field only upon genuine regulatory filing receipt.

---

## 4. Data Model & Tamper-Evident Immutability
`SoftwareVigilanceReport` records are stored in PostgreSQL with database-enforced immutability:
- **Report Identifier:** Formatted as `LAM-SVR-YYYY-XXXX`.
- **Cryptographic Hash:** SHA-256 seal of the initial incident description, software version, affected module, and discovery timestamp.
- **Audit Logging:** Every modification or state transition (from `REPORTED` to `TRIAGED` to `INVESTIGATING` to `CAPA_ASSIGNED` to `REGULATORY_REVIEW` to `SFDA_SUBMITTED` to `CLOSED`) logs an immutable entry in `AuditEvent`.

---

## 5. Corrective and Preventive Action (CAPA) Workflow

```mermaid
flowchart TD
    Incident["Incident Detected / Reported\n(Clinician Feedback or Automated Telemetry)"] --> Classify["Triage & Classify Severity\n(Threat vs Death/Injury vs Near-Miss vs Complaint)"]
    Classify --> Clock["Start SFDA Statutory Timer\n(2 Days, 10 Days, or 30 Days from Awareness Date)"]
    Classify --> Investigate["Root Cause Analysis (RCA)\n(Code, Data, or Clinical Rule Defect)"]
    Investigate --> CAPA["Formulate CAPA Plan\n(Bug Fix, Rule Revision, or UI Enhancement)"]
    CAPA --> DualSignoff["Dual Human Approval Mandate\n(Medical Director & Regulatory Affairs Lead)"]
    DualSignoff --> Deploy["Deploy Validated Hotfix\n(Automated V&V Test Suite Regression)"]
    Deploy --> Report["Authorized Human Regulatory Submission\n(SFDA NCMDR / MDMA Portal)"]
```

---

## 6. Verification Status
Verified by automated test suite `apps/api/test/phase-10-step-10-6-compliance.test.ts` (Scenario 05):
- Multi-tier SFDA deadline computation (2-day, 10-day, 30-day, and annual PMS): **PASS**
- Immutable report numbers (`LAM-SVR-YYYY-XXXX`) and tamper-evident sealing: **PASS**
- Mandatory human authorization check preventing automated external dispatch: **PASS**
- Corrective action assignment and dual sign-off validation: **PASS**
