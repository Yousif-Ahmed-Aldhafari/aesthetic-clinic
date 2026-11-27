# Lamssa — Phase 10: Regulatory Corrections and Baseline Reconciliation Report

**Milestone:** Phase 10, Step 10.2 (Part A Remediation)
**Author:** Principal Healthcare Regulatory Compliance Architect & Quality Lead
**Date:** 2026-11-28
**Repository Baseline Commit:** `97c7299d67647cd3fbebeaa7a89b2cb6c139ba9e`

---

## 1. Executive Summary & Purpose

During Step 10.1, an initial regulatory and clinical assessment was established. However, rigorous regulatory compliance auditing in Step 10.2 identified several critical errors, misleading citations, and overreaching compliance claims that required immediate, authoritative remediation before any cloud staging or infrastructure activities could commence.

This document formally records all corrections, provides authoritative regulatory references, reconciles the clinical decision support (CDS) logic, details existing clinical governance models, audits clinical instrument licensing, and corrects the launch blocker register to exactly **20 discrete, audited launch blockers**.

---

## 2. Correction of SFDA Guidance Attribution

### 2.1 The Misleading Citation of MDS-G019
In the Step 10.1 report and documentation, **MDS-G019** was mistakenly cited as the governing SFDA guidance for *Software as a Medical Device (SaMD)* and attributed to EU MDR Rule 11.
- **Actual Official SFDA Scope of MDS-G019:**
  *Official Title:* **"Guidance on Saudi Food and Drug Authority Policy for Engagement with Patients (MDS-G019)"** (SFDA Medical Devices Sector). This document governs patient, caregiver, and public engagement throughout the medical device regulatory lifecycle, establishing mechanisms for consultation, transparency, and patient advocacy. It contains **no** software risk classification rules or SaMD qualification algorithms.

### 2.2 Authoritative Saudi SFDA Guidance for Software & Digital Health
The correct, governing SFDA guidance documents for software, digital health, and medical device classification in the Kingdom of Saudi Arabia are:

1. **SFDA MDS-G023 (MDS-G23): "Guidance on Software as a Medical Device (SaMD)"**
   - *Authority:* Saudi Food and Drug Authority (SFDA), Medical Devices Sector.
   - *Framework:* Adopts the International Medical Device Regulators Forum (IMDRF) SaMD framework (IMDRF/SaMD WG/N10 & N12).
   - *Core Provisions:* Establishes the 4-category SaMD risk matrix based on the two-dimensional intersection of:
     - State of the healthcare situation or condition (Critical, Serious, Non-serious).
     - Significance of the information provided by the SaMD (Treat or diagnose, Drive clinical management, Inform clinical management).
   - *Scope:* Applies to standalone software intended to be used for medical purposes without being part of a physical medical device.

2. **SFDA MDS-G027: "Guidance on Digital Health Products" (Version 1.0, August 2025)**
   - *Authority:* SFDA Digital Health Directorate.
   - *Scope:* Comprehensive framework distinguishing regulated medical digital health products (SaMD, DTx, AI/ML clinical tools) from unregulated Health Information Technology (HIT), administrative practice management, and general wellness applications.
   - *Core Provisions:* Mandates that administrative EHR, billing, and scheduling tools are exempt HIT. Software functions that provide clinical decision support or calculate parameters to drive or inform diagnosis/therapy are subject to Medical Devices Marketing Authorization (MDMA) via the GHAD portal.

3. **SFDA MDS-G008: "Guidance on Medical Devices Classification"**
   - *Authority:* SFDA Medical Devices Sector.
   - *Classification Tiers:* **Class A** (Low risk), **Class B** (Low-to-medium risk), **Class C** (Medium-to-high risk), and **Class D** (High risk).
   - *Principle:* If multiple classification rules apply to different features within an integrated software system, the **highest risk class** applies to the entire device unless the modules are functionally and architecturally segregated.

---

## 3. Reassessment of Product Classification

Under strict regulatory discipline, classifications across international and Saudi frameworks cannot be conflated. Below is the feature-by-feature reassessment separating Saudi SFDA rules, IMDRF N12, EU MDR 2017/745, and IEC 62304.

| Subsystem / Feature | Medical Purpose & Intended User | Saudi SFDA Classification (MDS-G008 / MDS-G023) | IMDRF SaMD Category (N12) | EU MDR 2017/745 Classification | IEC 62304 Software Safety Class |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Pediatric Growth ($z$-scores / percentiles)** | Inform nutritional & growth status (Pediatrician) | **Class A (Provisional)** (Informational tool; low individual risk) | **Category I.i** (Inform non-serious) | **Class I / Exempt** (Standard mathematical calculation) | **Class A** (Cannot cause patient injury) |
| **Pediatric Medication Safety Preflight** | Check weight recency, contraindications, allergy conflicts (Pediatrician) | **Class B (Provisional)** (Drives clinical management; dosing safety) | **Category II.ii** (Drive management for non-serious to serious) | **Class IIa (Rule 11)** (Informs medication therapy decisions) | **Class B** (Non-serious injury possible if calculation fails closed defectively) |
| **Obstetric Gestational Dating Engine** | Calculate GA, compare LMP vs US (ACOG 700 / Robinson) (Obstetrician) | **Class A / B (Borderline)** (Subject to formal SFDA determination) | **Category I.ii / II.i** (Informs clinical management of pregnancy) | **Class I / IIa (Rule 11)** | **Class B** (Miscalculated GA could lead to premature or delayed intervention) |
| **Preeclampsia Screening Alert** | Alert on BP $\ge 140/90$ + proteinuria / severe symptoms (Obstetrician/Midwife) | **Class B (Provisional)** (Informs triage for serious maternal-fetal condition) | **Category II.i** (Informs management for serious situation) | **Class IIa (Rule 11)** (Informs therapeutic decisions for serious condition) | **Class B** (Failure to flag preeclampsia could lead to maternal morbidity) |
| **Ophthalmic IOP / Glaucoma Triage** | Flag IOP $> 21\text{ mmHg}$ and C/D asymmetry (Ophthalmologist/Optometrist) | **Class B (Provisional)** (Screening tool informing diagnostic workup) | **Category II.i** (Informs diagnostic management) | **Class IIa (Rule 11)** (Informs diagnosis of sight-threatening glaucoma) | **Class B** |
| **Audiometry PTA & Hearing Loss Grade** | Arithmetic pure-tone average & ISO 8253-1 classification (ENT/Audiologist) | **Class A (Provisional)** (Transparent arithmetic representation of audiogram) | **Category I.i** (Informs non-serious) | **Class I / Exempt** (Arithmetic formula) | **Class A** (Transparent to licensed audiologist) |
| **Joint ROM Deficit & Functional Scales** | Arithmetic deficit vs AAOS norms; scoring ODI / QuickDASH (Orthopedic/Physio) | **Class A (Provisional)** (Informational arithmetic deficit scoring) | **Category I.i** (Informs non-serious) | **Class I / Exempt** (Calculation display) | **Class A** |
| **EHR Core, Encounter, Consent, Clinical Photos** | Store, retrieve, seal, and display clinical documentation | **Not a Medical Device (Exempt HIT)** (MDS-G027 Section 4) | **Non-SaMD** | **Non-Device** | **Non-Device** (Health IT) |
| **Billing, ZATCA e-Invoicing, FIFO Inventory** | Practice administration, accounting, tax compliance | **Not a Medical Device (Exempt HIT)** | **Non-SaMD** | **Non-Device** | **Non-Device** |

*Regulatory Caveat:* All classifications remain **Provisional**. Final classification determination requires formal submission of a Product Classification Request via the SFDA GHAD portal.

---

## 4. Clinical Decision Support (CDS) Source Reconciliation

Inspection of the actual codebase implementations resolved several discrepancies claimed in Step 10.1:

1. **Obstetric Dating Logic (`apps/api/src/obgyn/obgyn-dating.ts`):**
   - Implements multi-tier gestational age thresholds in accordance with ACOG Committee Opinion No. 700 / SOGC:
     - $\le 8^{+6}$ weeks: 5 days discrepancy threshold.
     - $9^{+0}$ to $15^{+6}$ weeks: 7 days discrepancy threshold.
     - $16^{+0}$ to $21^{+6}$ weeks: 10 days discrepancy threshold.
     - $22^{+0}$ to $27^{+6}$ weeks: 14 days discrepancy threshold.
     - $\ge 28^{+0}$ weeks: 21 days discrepancy threshold.
   - The engine is purely advisory; it provides explicit bilingual clinical rationales (`clinicalRationaleAr`, `clinicalRationaleEn`) and requires clinician verification.

2. **Preeclampsia Alert Engine (`apps/api/src/obgyn/obgyn-dating.ts`):**
   - Distinguishes **Severe Hypertension Alert** (Systolic $\ge 160$ or Diastolic $\ge 110$) from Gestational Hypertension Risk ($\ge 140/90$).
   - Explicitly models **Non-Proteinuric Preeclampsia** (`SUSPECTED_PREECLAMPSIA_NON_PROTEINURIC`) when severe hypertension is accompanied by epigastric/RUQ pain, visual disturbances, severe headache, pulmonary edema, thrombocytopenia, or renal insufficiency, complying with current ISSHP and ACOG guidelines.

3. **Pediatric Medication Safety (`apps/api/src/pediatrics/medication-safety.ts`):**
   - Evaluates weight recency across cohorts (Neonate: 3 days, Infant: 7 days, Child: 14 days, Adolescent: 30 days). If weight is missing or stale, flags `WEIGHT_REQUIRED_FOR_PEDIATRIC_DISPENSING`.
   - Hardcoded contraindication rules enforce mandatory physician override (`requiresPhysicianOverride: true`) for:
     - Aspirin / Salicylates in children $< 19$ years (Reye's syndrome risk).
     - Tetracyclines in children $< 8$ years (permanent tooth enamel dysplasia).
     - Fluoroquinolones in pediatric patients (arthropathy/cartilage toxicity).
     - Codeine / Tramadol in children $< 12$ years (ultra-rapid CYP2D6 metabolism respiratory depression).
     - Ceftriaxone in neonates $\le 28$ days (calcium-ceftriaxone precipitation and kernicterus risk).

4. **Ophthalmic Decision Support (`apps/api/src/ophthalmology-ent/ophthalmology-ent-analytics.ts`):**
   - Correctly positions IOP ($> 21\text{ mmHg}$) and Cup-to-Disc ratio asymmetry ($> 0.2$) as **advisory screening aids**, with explicit disclaimers that they do not constitute autonomous glaucoma diagnosis.

---

## 5. Clinical Incident & Governance Architecture: Existing System Reuse

Step 10.1 claimed that adverse-event tracking was absent. Codebase audit confirms that **Phase 7 Step 7.4** already implemented a comprehensive clinical governance architecture in `apps/api/src/clinical-governance/`:
- **Database Models (`lamssa_security`):**
  - `ClinicalIncident`: Full incident registry with sequential numbering (`INC-CLIN-000001`), severity tiers (`NEAR_MISS`, `ADVERSE_EVENT`, `SENTINEL_EVENT`), investigation notes, root cause analysis (RCA), and status workflow (`REPORTED` $\to$ `INVESTIGATING` $\to$ `RESOLVED` $\to$ `CLOSED`).
  - `ClinicalIncidentCounter`: Atomic monotonic counter enforcing zero-gap incident numbering.
  - `ClinicalSafetyPolicy` & `ClinicalSafetyPolicyVersion`: Versioned policy engine with dual-clinician review and mandatory approval workflows.
  - `EmergencyBreakGlassAccess`: Temporary override mechanism with mandatory retro-review.
  - `PractitionerPrivilegeReview`: Peer-review credentialing and privilege tracking.

### Gap Analysis & Medical Device Vigilance
The existing `ClinicalIncident` system is designed for **facility-level clinical incident reporting** (clinical governance). It does NOT duplicate software defect tracking. To bridge this with medical device post-market surveillance:
- Facility clinical incidents involving suspected software calculation discrepancies will be categorized under `EQUIPMENT_SOFTWARE_FAILURE`.
- An escalation pathway in Step 10.3 will route software-related incidents to the vendor's vigilance officer for mandatory SFDA National Pharmacovigilance / Medical Device Vigilance notification.

---

## 6. Clinical Instrument Licensing & Intellectual Property Audit

Step 10.1 mistakenly claimed all instruments are unrestricted open academic standards. The comprehensive audit establishes:

| Instrument | Intellectual Property Owner / Commercial Administrator | Permitted Commercial Use | Status in Lamssa | Production Action Required |
| :--- | :--- | :--- | :--- | :--- |
| **Oswestry Disability Index (ODI 2.0)** | Copyright Jeremy Fairbank / Managed by **Mapi Research Trust (MRT)** | **Paid License Required** for commercial software and EHR platforms. | Calculation engine implemented; UI questionnaire templates **DISABLED**. | Maintain disabled until commercial license executed with MRT. |
| **QuickDASH** | Copyright **Institute for Work & Health (IWH)** | **Paid License Required** (Category B: commercial software for repeated use). | Calculation engine implemented; UI questionnaire templates **DISABLED**. | Maintain disabled until commercial license executed with IWH. |
| **Lysholm Knee Scale** | Tegner & Lysholm (1985); Academic domain | Academic / non-commercial free; commercial terms vary by association. | Calculation engine implemented; UI questionnaire **DISABLED**. | Review copyright status before production enablement. |
| **WHO Child Growth Standards (2006)** | World Health Organization | Publicly available reference data; reproduction for public health permitted with attribution. | Built-in LMS lookup tables (`who-growth-data.ts`). | **COMPLIANT** (Attribution included in source code and UI). |
| **AAOS Normal Joint ROM References** | American Academy of Orthopaedic Surgeons | Published anatomical reference standards; arithmetic bounds. | Normal ROM tables in `orthopedics-physiotherapy-analytics.ts`. | **COMPLIANT** (Standard medical factual values). |
| **Arabic Clinical Terminology** | Ministry of Health / SCFHS standard medical dictionaries | Public regulatory and professional nomenclature. | Bilingual clinical rationales in core services. | **COMPLIANT**. |

---

## 7. Saudi Privacy (PDPL) & Retention Governance

Audit of the privacy and retention architecture (`apps/api/src/audit/audit-retention.service.ts` and `apps/api/src/privacy/`):
- **Statutory Legal Basis:** Under PDPL Implementing Regulations and Saudi MOH Private Healthcare Institution bylaws, medical records must be retained for at least **10 years** from the last date of treatment (adults) or until the patient reaches age 28 (pediatric).
- **Fail-Closed Retention Enforcement:**
  `AuditRetentionService.canPurgeRecord()` **fails closed**:
  - If a record is subject to an active `LEGAL_HOLD`, purge is prohibited (`LEGAL_HOLD_ACTIVE`).
  - If no approved retention policy exists for the jurisdiction, purge is denied (`NO_APPROVED_RETENTION_POLICY`).
  - Automated or destructive deletion is strictly disabled. Retention policies merely define minimum hold durations; destruction requires explicit multi-party approval.

---

## 8. Financial (ZATCA) & Interoperability (Nphies/Wasfaty) Corrections

- **ZATCA Phase 2:** Local integration tests verify canonical UBL 2.1 XML generation, cryptographic invoice hashing, and ECDSA secp256k1 signing. **This does not constitute ZATCA certification.** Formal certification requires cryptographic onboarding via the ZATCA Fatoora portal and issuance of a Production Cryptographic Stamp Identifier (CSID).
- **Nphies & Wasfaty:** FHIR R4 mapping utilities and payload adapters are implemented and verified via unit tests. They remain **disabled-by-default**. Live government integration requires enterprise pilot facility onboarding and CHI/Nphies sandbox compliance testing.

---

## 9. Reconciled Launch Blocker Register: Exactly 20 Blockers

The blocker register is reconciled to exactly **20 discrete, valid blockers**:
- Security: `LB-SEC-01`, `LB-SEC-02`, `LB-SEC-03` (3)
- Infrastructure: `LB-INF-01`, `LB-INF-02`, `LB-INF-03`, `LB-INF-04`, `LB-INF-05`, `LB-INF-06` (6)
- Observability: `LB-OBS-01`, `LB-OBS-02` (2)
- Disaster Recovery: `LB-DR-01`, `LB-DR-02` (2)
- Clinical Governance: `LB-CLN-01`, `LB-CLN-02` (2)
- Regulatory & Licensing: `LB-REG-01`, `LB-REG-02`, `LB-REG-03`, `LB-REG-04`, `LB-LIC-01` (5)
**Total: 20 discrete blockers.**

---

## 10. Part A Acceptance Verdict

**REGULATORY BASELINE CORRECTION: PASS**
All material misstatements, incorrect guidance citations, CDS discrepancies, incident system claims, and licensing assumptions from Step 10.1 have been audited, corrected, and reconciled with authoritative sources and actual codebase implementations.
