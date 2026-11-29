# Lamssa Phase 10: Privacy Compliance Matrix & Data Protection Audit (Saudi PDPL)

**Document Version:** 1.0.0  
**Phase:** Phase 10 — Regulatory Applicability, Quality Systems & Production Clinical Launch Readiness  
**Step:** 10.1 — Regulatory & Quality System Assessment  
**Author:** Healthcare Data Protection Architect & Privacy Compliance Auditor  
**Governing Laws:** Saudi Personal Data Protection Law (PDPL - Royal Decree M/19, M/148), Executive Regulations, Regulation on Personal Data Transfer Outside the Kingdom  

---

## 1. Statutory Foundations & Data Classification

Under the Saudi **Personal Data Protection Law (PDPL)**:
1. Patient medical records, diagnoses, clinical photographs, lab test results, prescriptions, and biometric indicators are classified as **Sensitive Personal Data (بيانات ذات طبيعة خاصة / بيانات حساسة)** under Article 1(18) and Article 15.
2. Processing sensitive health data imposes heightened legal responsibilities, mandatory Data Protection Impact Assessments (DPIA), and strict constraints on consent, automated decision-making, and cross-border data movement.

---

## 2. Data Governance Roles & Operational Boundaries

```mermaid
flowchart LR
    Patient["Patient (صاحب البيانات)\nData Subject"] -->|"Clinical Encounter & Consent"| Clinic["Healthcare Facility (المتحكم)\nData Controller"]
    Clinic -->|"Data Processing Agreement (DPA)"| Lamssa["Lamssa Platform (المعالج)\nData Processor"]
    Lamssa -->|"Encrypted In-Country Storage"| Cloud["GCP me-central2 Dammam\nSovereign Cloud Sub-Processor"]
```

### 2.1 Role Definitions:
- **Data Controller (المتحكم - The Healthcare Facility):**
  - Decides to collect patient health data for medical diagnostic and treatment purposes.
  - Retains statutory responsibility for obtaining patient informed consent or establishing the medical necessity exception under Article 6.
  - Determines clinical document retention schedules under Saudi Ministry of Health guidelines.
- **Data Processor (المعالج - Lamssa):**
  - Provides the software application, database, and infrastructure to store, process, and secure the controller's patient records.
  - Processes health data strictly in accordance with the documented instructions of the controller and the binding **Data Processing Agreement (DPA)**.
  - Does NOT monetize, profile, sell, or independently access patient identifiable data.

---

## 3. PDPL Compliance Evaluation Matrix

| PDPL Article / Mandate | Legal Requirement | Technical Implementation in Lamssa | Compliance Verdict | Operational Gaps to Clear |
| :--- | :--- | :--- | :---: | :--- |
| **Art. 5: Lawful Processing** | Processing requires valid legal basis: consent or statutory necessity. | Electronic informed consent engine (`ConsentRecord`, `InformedConsentModule`) with Arabic legal text and electronic signature capture. | **COMPLIANT** | Clinic must enforce consent capture at check-in. |
| **Art. 15: Sensitive Health Data** | Heightened safeguards; processing must not cause psychological or material harm. | Multi-layered encryption: envelope encryption (AES-256-GCM), FIPS 140-3 Cloud KMS custody, PostgreSQL SCRAM-SHA-256, and tenant-scoped AAD binding. | **COMPLIANT** | Production Cloud KMS KeyRing activation pending (`PB-SEC-01`). |
| **Art. 16: Purpose Limitation & Minimization** | Data collection strictly limited to necessary clinical and financial purposes. | Separate schemas for administrative, billing, and clinical encounters; strict role-based privilege engine prevents finance staff from accessing medical notes. | **COMPLIANT** | Standardized clinical form templates enforce minimal required fields. |
| **Art. 4: Right of Access** | Data subject entitled to access and obtain a copy of their personal data. | Secure patient export tool with Step-Up 15-minute MFA verification (`@RequireStepUp(15)`), formula injection protection, and expiring links. | **COMPLIANT** | Patient self-service portal provides authenticated read-only access. |
| **Art. 4: Right to Rectification** | Data subject entitled to correct inaccurate personal data. | Controlled amendment workflow: clinical notes cannot be mutated in place; amendments append a timestamped, signed correction record (`ClinicalNoteAmendment`). | **COMPLIANT** | Clinic must review patient correction requests within statutory timeframe (30 days). |
| **Art. 4 & 24: Right to Erasure & Exceptions** | Right to request destruction, subject to statutory retention exceptions. | Fails closed: Statutory retention policies (Adult 10y, Pediatric 28y, Obstetric 25y) unconditionally override patient erasure requests under PDPL Article 24. Active legal holds (`AuditLegalHold`) block purge. | **COMPLIANT** | Formal legal counsel ratification of jurisdictional retention schedules (`PB-REG-02`). |
| **Art. 29: Cross-Border Data Transfer** | Sensitive data cannot be transferred outside the Kingdom without SDAIA authorization. | Enforced by infrastructure design: OpenTofu IaC restricts all subnets, Cloud SQL, GKE, and storage to Google Cloud **`me-central2` (Dammam, KSA)**. Zero international egress. | **COMPLIANT** | Corporate DPA with Google Cloud must incorporate Standard Contractual Clauses (SCCs). |
| **Art. 24: Breach Notification** | Controller must notify SDAIA within 72 hours of discovering a personal data breach. | Immutable audit logger (`AuditLog`, `AuditArchiveCheckpoint`), security incident telemetry, and automated P1 SRE alert dispatchers. | **COMPLIANT** | Clinic and Vendor must execute Joint Incident Response Playbook (SOP-SEC-04). |
| **Art. 31: Data Protection Officer (DPO)** | Entities processing sensitive health data on a large scale must appoint a DPO. | Architecture accommodates DPO oversight with specialized administrative governance reports and privacy audit dashboards. | **COMPLIANT** | Lamssa operating entity and Clinic customer must formally designate qualified DPOs. |

---

## 4. Statutory Health Retention vs. Patient Erasure Reconciliation

A critical compliance tension exists between the **Right to Erasure (Article 4 PDPL)** and **Statutory Healthcare Record Retention (Saudi MOH Regulations)**:

```mermaid
flowchart TD
    Req["Patient Submits Erasure Request\n(طلب إتلاف / مسح البيانات)"] --> Gate1{"Is Patient Record Under\nActive Legal Hold?"}
    Gate1 -->|Yes| DenyHold["Deny Request Immediately\n(Statutory Exception: Legal Hold Active)"]
    Gate1 -->|No| Gate2{"Has Statutory Retention\nPeriod Expired?\n(Adult: 10y, Peds: 28y, Obgyn: 25y)"}
    Gate2 -->|No| DenyRet["Deny Erasure Request\n(PDPL Art. 24 Exception: Statutory Medical Record Mandate)"]
    Gate2 -->|Yes| Gate3{"Has Medical Director &\nCompliance Signed Off?"}
    Gate3 -->|No| DenyAppr["Deny Purge\n(Fails Closed without Authorized Approval)"]
    Gate3 -->|Yes| SecurePurge["Execute Cryptographic Purge\n(Permanent Erasure & Audit Event Logged)"]
```

### Architectural Enforcement:
1. When a patient privacy request is marked `STATUS = APPROVED` in `PrivacyRequest`, the system does NOT automatically purge clinical records.
2. The purge engine (`AuditRetentionService.purgeExpiredRecords`) checks `AuditRetentionPolicy` and `AuditLegalHold`.
3. If an approved statutory retention policy exists, or if a legal hold is active, the system raises `RetentionPolicyException` and fails closed:
   ```typescript
   // audit-retention.service.ts
   if (legalHoldActive) {
     throw new ForbiddenException('Record cannot be purged: Active Legal Hold in effect.');
   }
   ```

---

## 5. Vendor Data Processing Agreement (DPA) Requirements

Prior to onboarding any commercial healthcare clinic, Lamssa and the clinic must execute the standardized **Saudi Healthcare Data Processing Agreement (DPA)** covering:
- **Processor Obligations:** Process data solely on documented instructions; implement technical and organizational security measures (TOMs); assist with data subject requests; notify of breaches within 24 hours (enabling the controller to meet the 72-hour SDAIA deadline).
- **Sub-Processor Disclosures:** Explicit disclosure of sovereign infrastructure providers (Google Cloud Saudi Arabia, Dammam region `me-central2`).
- **Data Return & Deletion:** Upon contract termination, export all clinic data in standard FHIR / SQL formats and cryptographically shred host ciphertext.
