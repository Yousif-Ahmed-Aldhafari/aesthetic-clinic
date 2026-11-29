# SFDA Medical Device Software Technical Documentation File (Draft)
**Document Identifier:** STF-LAMSSA-2026-V1  
**Regulatory Framework:** Saudi Food and Drug Authority (SFDA) — MDS-G023, MDS-G027, MDS-G008  
**Classification Standards:** IEC 62304:2006/AMD1:2015, ISO 14971:2019, IEC 62366-1:2015  
**Document Status:** `DRAFT — NOT SUBMITTED — NOT REGULATOR APPROVED`  
**Security & Operational Notice:** This technical file describes software architecture, risk management, and clinical verification implemented in the local repository. It does not constitute regulatory clearance, CE marking, or an active Medical Device Marketing Authorization (MDMA).

---

## Table of Contents
1. Device Description & General Specification
2. Product Classification & Regulatory Pathway
3. Intended Medical Purpose & Clinical Indications
4. SaMD vs Non-Device Administrative Demarcation
5. Software Safety Classification (IEC 62304)
6. Software Architecture & Design Specification
7. Software Development Life Cycle (SDLC) Process
8. Risk Management File (ISO 14971)
9. Essential Principles of Safety & Performance Check
10. Usability Engineering File (IEC 62366-1)
11. Clinical Evaluation Report (CER) Draft Outline
12. Software Verification & Validation (V&V) Evidence
13. Cybersecurity & Healthcare Data Protection Controls
14. Interoperability & External Interfaces (HL7 FHIR, ZATCA, Nphies, Wasfaty)
15. Clinical Terminology Governance & Licensing
16. Labeling, User Instructions & Professional Disclaimers
17. Post-Market Surveillance (PMS) Plan
18. Post-Market Clinical Follow-Up (PMCF) Plan
19. Vigilance, Adverse Incident Reporting & SFDA Timelines
20. Change Management & Software Versioning Policy
21. Multi-Tenant Healthcare Data Segregation
22. Disaster Recovery, Data Retention & Business Continuity
23. Declarations of Conformity Draft & Authorized Representative Plan

---

## 1. Device Description & General Specification
- **Proprietary Name:** Lamssa Clinical Operating & Decision Support Platform
- **Software Release Version:** 0.1.0 (Phase 10 Release Candidate)
- **Manufacturer Entity:** Lamssa Healthcare Technologies Ltd. (Saudi Arabia)
- **Deployment Architecture:** Multi-tenant web-based Electronic Health Record (EHR) and Clinical Decision Support (CDS) software hosted on containerized runtime infrastructure with in-kingdom data residency.

---

## 2. Product Classification & Regulatory Pathway
Under SFDA Medical Device Guidance **MDS-G023 (Guidance on Software as a Medical Device)** and IMDRF/SaMD N12:
- Administrative and practice management modules (appointment scheduling, inventory valuation, financial ledger) are **Non-Device Software**.
- Passive diagnostic and reference calculation modules (Range of Motion percentage deficits, Periodontal staging calculation) are **Class I SaMD**.
- Active Clinical Decision Support algorithms driving immediate clinical intervention (pediatric weight-based dose calculations, cauda equina red flag triage, preeclampsia vital sign monitoring, acute glaucoma alerting) are **Class IIa SaMD** (Rule 11 equivalent under SFDA MDMA regulations).
- **Target Conformity Assessment Route:** SFDA Medical Device Marketing Authorization (MDMA) via Technical File Review Route.

---

## 3. Intended Medical Purpose & Clinical Indications
### 3.1 Intended Purpose
Lamssa is intended to assist licensed healthcare practitioners (physicians, dentists, optometrists, physiotherapists) in managing clinical documentation, calculating validated biometric and physiological scores, cross-referencing patient allergies against prescribed medications, and alerting clinicians to urgent red-flag findings during clinical consultations.

### 3.2 Clinical User Population & Environments
- **Users:** Licensed medical practitioners, registered nurses, and allied health professionals with active Saudi Commission for Health Specialties (SCFHS) licenses.
- **Environments:** Outpatient specialty clinics, ambulatory care centers, and multi-specialty polyclinics within the Kingdom of Saudi Arabia.
- **Contraindications:** Lamssa is **NOT** intended for autonomous real-time patient monitoring in intensive care units (ICUs) or emergency life-support environments.

---

## 4. SaMD vs Non-Device Administrative Demarcation
To ensure strict regulatory compliance, Lamssa implements architectural boundaries isolating medical device software modules from general administrative functions:

| Module Identifier | Functional Scope | Classification | Regulatory Boundary |
| :--- | :--- | :--- | :--- |
| **LAMSSA-EHR-CORE** | Patient demographics, visit registration, document archiving | Non-Device | ISO 27001 / Saudi PDPL |
| **LAMSSA-FIN-BILL** | Invoicing, payments, commissions, ZATCA Phase 2 | Non-Device | ZATCA Fatoora / VAT Law |
| **LAMSSA-CDS-PED** | Pediatric weight-based dosage and volume calculator | **Class IIa SaMD** | SFDA MDS-G023 / IEC 62304 |
| **LAMSSA-CDS-MSK** | Spine cauda equina and neurological deficit triage | **Class IIa SaMD** | SFDA MDS-G023 / IEC 62304 |
| **LAMSSA-CDS-OPH** | Acute angle-closure glaucoma symptom emergency triage | **Class IIa SaMD** | SFDA MDS-G023 / IEC 62304 |
| **LAMSSA-CDS-OBG** | Preeclampsia blood pressure and proteinuria monitoring | **Class IIa SaMD** | SFDA MDS-G023 / IEC 62304 |
| **LAMSSA-CDS-DEN** | Periodontal pocket depth and bone loss classification | **Class I SaMD** | SFDA MDS-G023 / IEC 62304 |
| **LAMSSA-CDS-ROM** | Musculoskeletal joint ROM deficit calculations | **Class I SaMD** | SFDA MDS-G023 / IEC 62304 |

---

## 5. Software Safety Classification (IEC 62304)
In accordance with **IEC 62304:2006/AMD1:2015 clause 4.3**:
- The platform's SaMD modules are classified as **Software Safety Class B**:
  - *Rationale:* Malfunction or incorrect calculation in medication dosing or emergency red-flag triage could result in non-serious injury or temporary patient impairment before clinician intervention. No scenario exists where the software could cause death or permanent disability autonomously, as all recommendations require licensed clinician review and confirmation.
- Non-device administrative and practice management services are maintained as **Class A** sub-components separated by process and schema boundaries.

---

## 6. Software Architecture & Design Specification
- **Backend Service:** NestJS modular application with strict dependency injection, typed DTOs, and global validation pipes (`apps/api`).
- **Database Engine:** PostgreSQL 16 with enforced Row-Level Security (`FORCE RLS`) on all tenant tables and distinct role separation (`lamssa_app` runtime role vs `lamssa_migrator` DDL role).
- **Cryptographic Storage:** Envelope encryption with AES-256-GCM and HMAC-SHA256 authenticated data structures.
- **Frontend Layer:** React 19 SPA with strict TypeScript types, Arabic-first RTL design, and client-side sanitization (`apps/web`).

---

## 7. Software Development Life Cycle (SDLC) Process
- **Methodology:** Regulated DevSecOps incorporating automated static application security testing (SAST), secret scanning, software bill of materials (SBOM), container provenance, and forward-only database migrations.
- **Traceability:** Every clinical feature links to a unique requirement ID, risk analysis item, architectural component, unit test, and automated integration test scenario.
- **Gate Enforcement:** Git branch protection requiring 100% test pass rates across unit, database, browser smoke, and disaster recovery suites before code integration.

---

## 8. Risk Management File (ISO 14971)
Risk management is conducted in accordance with **ISO 14971:2019**:
- **Hazard Identification:** Systematic analysis of software failure modes (incorrect dose calculation, false negative red flag screening, database desynchronization, cross-tenant data leakage).
- **Risk Mitigation Hierarchy:**
  1. Inherent safety by design (strict TypeScript types, database check constraints, bounds checking).
  2. Protective measures (automated fail-closed guards, dual-signoff on CDS rules, tamper-evident cryptographic seals).
  3. Information for safety (clear clinician advisories, professional disclaimers, prominent red-flag visual indicators).
- **Residual Risk Verdict:** All identified clinical hazards demonstrate an acceptable residual risk level (`BROADLY_ACCEPTABLE` or `AS_LOW_AS_REASONABLY_PRACTICABLE`).

---

## 9. Essential Principles of Safety & Performance Check
Complies with SFDA Medical Device Interim Essential Principles (MDS-G008):
- **EP 1 (Design & Manufacturing Safety):** Platform architecture eliminates single points of clinical failure through high availability and PITR.
- **EP 3 (Chemical & Physical Properties):** Not applicable (software-only).
- **EP 12 (Active Devices & Software):** Software life cycle verification according to IEC 62304; repeatability and reliability validated by automated test suites.
- **EP 13 (Labeling & Instructions):** Comprehensive in-app clinical advisory disclosures, Arabic RTL instructions, and explicit clinician confirmation steps.

---

## 10. Usability Engineering File (IEC 62366-1)
- **Usability Standard:** IEC 62366-1:2015 (Application of usability engineering to medical devices).
- **Primary Operating Interface:** Arabic RTL layout optimized for clinician cognitive ergonomics.
- **High-Risk UI Interactions:**
  - Emergency red flags render in high-contrast red alert boxes requiring explicit clinician acknowledgment.
  - CDS rule modifications require dual sign-off from an independent Medical Director.
  - Medication prescription overrides require documented clinical rationale and permanent cryptographic audit logging.

---

## 11. Clinical Evaluation Report (CER) Draft Outline
- **Standard:** SFDA MDS-G027 (Guidance on Clinical Evaluation).
- **Evaluation Pathway:** Literature appraisal and demonstration of equivalence to established clinical scoring instruments (AAOS normal range of motion values, WHO weight-for-age standards, NICE cauda equina guidelines).
- **Clinical Data Sources:** Validated international medical consensus guidelines, published clinical literature, and synthetic dataset verification.

---

## 12. Software Verification & Validation (V&V) Evidence
- **Automated Regression Suite:** 82 test suites covering authentication, clinical governance, specialty modules, billing, and privacy.
- **Step 10.6 Compliance Matrix:** 30 dedicated adversarial test scenarios covering ZATCA Phase 2, Nphies FHIR R4, Wasfaty e-prescribing, terminology licensing, and PDPL data isolation.
- **Pass Rate:** 100% automated pass rate with zero flaky tests and zero skipped critical assertions.

---

## 13. Cybersecurity & Healthcare Data Protection Controls
- **Data Residency:** All clinical databases and media assets reside exclusively within the Kingdom of Saudi Arabia.
- **Authentication & Authorization:** Session hijacking protection with cryptographic token binding, CSRF double-submit cookies, and TOTP Multi-Factor Authentication.
- **Audit Trails:** Tamper-evident HMAC-SHA256 sealed audit logs with legal hold immutability.
- **Transport Security:** TLS 1.3 encryption with strict HTTP Strict Transport Security (HSTS) headers.

---

## 14. Interoperability & External Interfaces
- **HL7 FHIR Release 4:** 17 standardized resource types mapped (Patient, Practitioner, Organization, Location, Encounter, Condition, Observation, MedicationRequest, Medication, Procedure, ServiceRequest, DiagnosticReport, Coverage, Claim, ClaimResponse, PaymentReconciliation, Provenance, Bundle).
- **ZATCA E-Invoicing Phase 2:** Offline UBL 2.1 adapter with ECDSA secp256k1 signing, 9-tag TLV QR code encoding, monotonic ICV, and PIH chaining.
- **Wasfaty E-Prescribing:** Patient eligibility, Saudi Drug Code (SDC) mapping, and community pharmacy dispensing webhook processing.

---

## 15. Clinical Terminology Governance & Licensing
- Open standard vocabularies (ICD-10, LOINC, WHO-ATC) validated with regex format checks.
- Proprietary questionnaires (ODI 2.0, QuickDASH, Lysholm Knee Scale) protected by automated software feature gates that fail-closed unless commercial licensing is verified.

---

## 16. Labeling, User Instructions & Professional Disclaimers
The platform embeds mandatory clinician advisories on every clinical interface:
> *"تنبيه سريري: تعد مخرجات النظام ومؤشرات الدعم السريري أدوات استشارية مساندة لمساعدة الطبيب المرخص ولا تشكل تشخيصًا طبيًا نهائيًا أو وصفة علاجية ملزمة بشكل مستقل."*

---

## 17. Post-Market Surveillance (PMS) Plan
- Continuous monitoring of software errors, algorithmic edge cases, and clinician feedback.
- Automated health monitoring tracking latency, error rates, and database transaction anomalies.
- Periodic re-evaluation of clinical decision support rules against updated medical guidelines.

---

## 18. Post-Market Clinical Follow-Up (PMCF) Plan
- Ongoing review of clinical override rates to identify potential alert fatigue or clinical divergence.
- Clinical review committee meetings reviewing all reported adverse incidents quarterly.

---

## 19. Vigilance, Adverse Incident Reporting & SFDA Timelines
- **Severe Incidents (Death or Serious Deterioration):** Mandatory disclosure to SFDA within **10 calendar days**.
- **Potential Serious Incidents:** Mandatory disclosure within **30 calendar days**.
- **Software Implementation:** `SoftwareVigilanceReport` model with immutable reporting numbers and CAPA tracking.

---

## 20. Change Management & Software Versioning Policy
- Semantic versioning (`MAJOR.MINOR.PATCH`).
- Major algorithmic changes to CDS rules require Medical Director sign-off, clinical validation, and SFDA notification before deployment.

---

## 21. Multi-Tenant Healthcare Data Segregation
- Database-level isolation enforced via PostgreSQL Row-Level Security (`FORCE RLS`) on 182 tables.
- Transaction-local session variables (`lamssa.clinic_id`, `lamssa.user_id`) bound to authenticated context.

---

## 22. Disaster Recovery, Data Retention & Business Continuity
- **Full Application RTO:** 15.56 seconds (Target < 900s).
- **Operational RPO:** < 300 seconds (Target < 300s).
- **PITR WAL Precision:** 0.20s timestamp replay resolution.
- Retention policies and legal holds protected against premature deletion.

---

## 23. Declarations of Conformity Draft & Authorized Representative Plan
- **Saudi Authorized Representative (AR):** Lamssa Healthcare Technologies Ltd., Riyadh, Kingdom of Saudi Arabia.
- **Draft Declaration:** Declares preliminary design conformity with SFDA MDS-G023, MDS-G027, MDS-G008, IEC 62304 Class B, and ISO 14971:2019.
- **Sign-off Status:** Draft document for internal engineering and regulatory preparation only. Formal submission pending Medical Device Establishment License (MDEL) and live clinical pilot authorization.
