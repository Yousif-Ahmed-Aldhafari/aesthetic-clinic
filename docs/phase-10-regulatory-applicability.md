# Lamssa Phase 10: Regulatory Applicability & Legal Framework Analysis

**Document Version:** 1.0.0  
**Phase:** Phase 10 — Regulatory Applicability, Quality Systems & Production Clinical Launch Readiness  
**Step:** 10.1 — Regulatory & Quality System Assessment  
**Status:** Approved Architectural Assessment  
**Author:** Senior Healthcare Regulatory Affairs Specialist & Legal Compliance Auditor  
**Date:** 2026-11-28  

---

## 1. Executive Summary & Jurisdiction Scope

Lamssa is an enterprise clinical management platform, electronic health record (EHR), and specialized clinical informatics system engineered for multi-specialty healthcare facilities operating primarily within the **Kingdom of Saudi Arabia (KSA)**, with planned secondary regional expansion across the **Gulf Cooperation Council (GCC)**.

This document establishes the binding regulatory frameworks, statutory obligations, regulatory authorities, and compliance boundaries governing Lamssa.

> [!IMPORTANT]
> **Regulatory Notice:** Software verification, automated unit tests, and database integrity proofs do **not** constitute regulatory clearance or statutory certification. Commercial clinical deployment requires formal ministerial licensing and regulatory registrations as detailed in this assessment.

---

## 2. Primary Governing Authorities & Statutory Instruments (Saudi Arabia)

| Regulatory Authority | Statutory Instrument | Jurisdiction & Governance Scope | Status in Lamssa |
| :--- | :--- | :--- | :---: |
| **Saudi Food & Drug Authority (SFDA)** | - Medical Devices Law (Royal Decree M/54)<br>- Implementing Regulations (MDS-REQ 1)<br>- Guidance for Software as a Medical Device (MDS-G023 / MDS-G027)<br>- Requirements for Artificial Intelligence & Digital Health | Medical software qualification, SaMD risk classification, technical documentation dossier, and Medical Device Marketing Authorization (MDMA). | **AUDITED**<br>(Provisional SaMD classification established; marketing authorization pending) |
| **Saudi Ministry of Health (MOH)** | - Law of Private Health Institutions (Royal Decree M/40)<br>- Executive Regulations for Private Health Facilities<br>- Telehealth Regulations & Licensing Standards<br>- National Health Data Protection Policy | Healthcare facility licensing, professional credentialing verification, clinical service approvals, and clinical data retention mandates. | **ALIGNED**<br>(Vendor vs operator obligations distinguished; retention policy implemented) |
| **Saudi Commission for Health Specialties (SCFHS)** | - Health Professions Law (Royal Decree M/59)<br>- Mumaris+ Credential Verification Standards | Individual practitioner licensing, clinical privileges, and specialty scopes of practice. | **INTEGRATED IN MODEL**<br>(Practitioner profiles & credential verification engine in Step 8.1) |
| **Saudi Data & AI Authority (SDAIA) / NDMO** | - Personal Data Protection Law (PDPL - Royal Decree M/19, M/148)<br>- Executive Regulations of the PDPL<br>- Regulation on Personal Data Transfer Outside the Kingdom<br>- National Data Governance Interim Regulations | Sensitive health data processing, data sovereignty, patient privacy rights, data processing agreements (DPA), and cross-border transfer bans. | **HARDENED**<br>(Zero cross-border transfer; in-country GCP Dammam residency; PDPL rights panel) |
| **Zakat, Tax & Customs Authority (ZATCA)** | - VAT Law & Implementing Regulations<br>- Electronic Invoicing (Fatoora) Regulations (Phase 1 & Phase 2) | Tax-compliant invoice generation, cryptographic signing (CSID), UUID, tamper-evident hash chaining, and clearance/reporting APIs. | **FOUNDATION COMPLETE**<br>(Phase 1 compliant; Phase 2 canonical payload & mock adapter ready) |
| **Council of Health Insurance (CHI) / NPHIES** | - Cooperative Health Insurance Law<br>- National Platform for Health & Insurance Exchange Services (Nphies) | Insurance pre-authorization, electronic eligibility verification, clinical claims exchange, and HL7 FHIR integration. | **FHIR R4 READY**<br>(FHIR R4 converters implemented; sandbox adapter isolated) |
| **National Unified Procurement Co. (NUPCO) / Wasfaty** | - Unified Electronic Prescribing Standards | Electronic prescription routing, licensed community pharmacy dispensing, and drug formulary validation. | **ADAPTER READY**<br>(Sandbox pharmacy adapter implemented; live credentials pending) |

---

## 3. Demarcation of Operator vs. Vendor Legal Obligations

A critical regulatory failure mode in digital health is conflating the statutory obligations of a **Healthcare Facility Operator** with those of a **Software Technology Vendor**.

```mermaid
flowchart TD
    subgraph Healthcare Facility Operator ["Healthcare Facility Operator (The Clinic / Customer)"]
        H1["MOH Facility License\n(Private Health Institutions Law)"]
        H2["SCFHS Staff Licensing\n(Mumaris+ Validated Clinicians)"]
        H3["Direct Patient Care Delivery\n& Medical Malpractice Liability"]
        H4["Data Controller under PDPL\n(Determines clinical purpose)"]
        H5["ZATCA Taxpayer Identity\n(Holds VAT Registration)"]
    end

    subgraph Software Vendor ["Software Technology Vendor (Lamssa)"]
        V1["SFDA SaMD Compliance\n(Technical Dossier & MDMA)"]
        V2["Data Processor under PDPL\n(Executes instructions via DPA)"]
        V3["Sovereign Cloud Hosting\n(me-central2 In-Country Residency)"]
        V4["Software Security & Cryptography\n(FIPS 140-3 KMS, SCRAM, RLS)"]
        V5["E-Invoicing Technical Capability\n(Tamper-evident invoice engine)"]
    end

    H4 -. "Data Processing Agreement (DPA)" .-> V2
    H3 -. "Clinical Decision Ownership" .-> V1
```

### 3.1 Facility & Professional Licensing Demarcation:
- **Lamssa as a Vendor:** Does NOT deliver medical care, does NOT employ treating clinicians, and does NOT operate a medical practice. Lamssa does NOT require a private healthcare facility license under Royal Decree M/40.
- **The Clinic as an Operator:** Must hold an active MOH Healthcare Facility License, must employ SCFHS-licensed clinicians, and retains sole, non-delegable clinical and legal liability for all diagnostic and therapeutic decisions.
- **Staff Privileging:** While Lamssa provides a structured credentialing and clinical privilege engine (`PractitionerProfile`, `ClinicalPrivilege` with `CHIEF_MEDICAL_OFFICER` approval workflows), this software mechanism enforces administrative authorization boundaries within the software; it does not replace statutory credential verification by the Saudi Commission for Health Specialties (SCFHS).

### 3.2 Telehealth Regulatory Status:
- Under Saudi MOH Telehealth Regulations, platforms delivering remote consultations must obtain a Telehealth Platform Registration and ensure participating clinics hold Telehealth Facility Licensing.
- **Actual Codebase Status:** Telehealth (remote video calling, synchronous tele-consultation, remote diagnostic audio) is **NOT IMPLEMENTED in software**. Lamssa operates strictly as an on-premise / cloud Electronic Health Record and practice management system for physical encounters. Therefore, MOH Telehealth Platform Certification is **NOT APPLICABLE** to the current product scope.

---

## 4. Personal Data Protection Law (PDPL) & Health Sovereignty

Under the Saudi Personal Data Protection Law (PDPL, Royal Decree M/19, amended by Royal Decree M/148) and the Executive Regulations, health data is explicitly classified as **Sensitive Personal Data**.

### 4.1 Data Governance Roles:
- **Clinic / Healthcare Provider = Data Controller (المتحكم):** Determines the purpose, legal basis, and clinical necessity of collecting patient personal and health data.
- **Lamssa = Data Processor (المعالج):** Hosts and processes health data solely on behalf of, and in accordance with the documented instructions of, the Data Controller under a binding Data Processing Agreement (DPA).

### 4.2 In-Country Data Sovereignty Mandate:
- In accordance with Cabinet Decision No. 433, Saudi Health Council mandates, and the SDAIA Regulation on Personal Data Transfer Outside the Kingdom:
  - All electronic health records, diagnostic photos, audit logs, and patient identification numbers must reside permanently within the Kingdom of Saudi Arabia.
  - Lamssa enforces this statutory mandate via OpenTofu IaC: cloud resources are strictly pinned to Google Cloud region **`me-central2` (Dammam, KSA)**. Zero application traffic or database replicas egress national borders.

### 4.3 Patient Data Subject Rights Implementation:
Lamssa provides automated controller tooling in the Clinic Management console:
1. **Right of Access & Portability (Article 4):** Secure patient data export requiring 15-minute re-authentication (`@RequireStepUp(15)`), formula-injection sanitization, and time-bounded download links.
2. **Right to Correction / Rectification (Article 4):** Controlled amendment workflows preserving unamended historical snapshots (`ClinicalNoteAmendment`).
3. **Right to Destruction / Erasure (Article 4):** Fails closed. Under PDPL Article 24 and Saudi MOH clinical retention guidelines, statutory retention obligations (e.g. 10 years for adult records, 28 years for pediatric records) **unconditionally override** patient erasure requests. Active legal holds (`AuditLegalHold`) block purge attempts.

---

## 5. ZATCA Electronic Invoicing (Fatoora) Compliance Framework

Under the Zakat, Tax and Customs Authority (ZATCA) regulations:
1. **Phase 1 (Generation):** Fully operational in Lamssa:
   - Structured XML/JSON invoice records with sequential numbering.
   - Prevention of invoice deletion or unlogged modification (`InvoiceStatus = ISSUED` enforces database-level immutability).
   - Dynamic tax rate configuration (supporting standard 15% VAT, zero-rated medical supplies, and tax-exempt services per clinic).
   - Encoded cryptographic QR codes on printed and PDF invoices.
2. **Phase 2 (Integration):**
   - Implemented at the code level via `SaZatcaAdapter` (`apps/api/src/integrations/regulatory.adapter.ts`).
   - Implements canonical JSON SHA-256 payload generation and UBL 2.1 mapping contracts.
   - **Operational Status:** Live clearance mode (`mode === 'LIVE'`) is **intentionally blocked** in software (`ZATCA_LIVE_CLEARANCE_NOT_CONFIGURED`) pending clinic-specific Cryptographic Stamp Identifier (CSID) onboarding and ZATCA compliance portal validation.

---

## 6. Official Regulatory Source Registers

| Regulatory Framework | Official Document / Identifier | Authority | Version / Effective Date | Source URL |
| :--- | :--- | :--- | :---: | :--- |
| **SFDA SaMD Guidance** | MDS-G023 / MDS-G027: Guidance on Software as a Medical Device | Saudi Food & Drug Authority | Rev 3 (2023) | https://www.sfda.gov.sa/en/medical-devices-regulations |
| **SFDA AI/Digital Health** | MDS-REQ 6: Requirements for Digital Health & AI | Saudi Food & Drug Authority | Rev 1 (2022) | https://www.sfda.gov.sa/en/regulations |
| **Saudi PDPL** | Royal Decree M/19 & M/148; Executive Regulations | SDAIA / NDMO | Sept 2024 (Enforced) | https://sdaia.gov.sa/en/SDAIA/about/Pages/PDPL.aspx |
| **MOH Health Facilities** | Law of Private Health Institutions (M/40) | Saudi Ministry of Health | Current Edition | https://www.moh.gov.sa |
| **MOH Health Data Retention** | Statutory Medical Records Retention Standards | Saudi Ministry of Health | MOH Circular 1442/H | https://www.moh.gov.sa |
| **ZATCA Fatoora** | Electronic Invoicing Resolution & Data Dictionaries | ZATCA | Phase 2 (Wave 1–10) | https://zatca.gov.sa/en/E-Invoicing |
| **Nphies Health Exchange** | Nphies FHIR Implementation Guide & Business Rules | CHI / Seha Virtual Hospital | Version 2.2.0 | https://nphies.sa |
