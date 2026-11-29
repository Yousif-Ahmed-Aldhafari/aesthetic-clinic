# Lamssa Phase 11: Regulatory Compliance & Government Gateway Execution Plan

**Document Version:** 1.0.0  
**Phase:** Phase 11 — Production Infrastructure Activation, Clinical Governance Sign-Off & Launch Readiness  
**Target Jurisdiction:** Kingdom of Saudi Arabia (KSA)  
**Governing Authorities:** Saudi Food & Drug Authority (SFDA), Zakat, Tax and Customs Authority (ZATCA), Council of Health Insurance (CHI), Ministry of Health (MoH), Saudi Data & AI Authority (SDAIA)  
**Addressed Launch Blockers:** `LB-REG-01`, `LB-REG-02`, `LB-REG-03`, `LB-REG-04`, `LB-LIC-01`  

---

## 1. Executive Summary & Regulatory Roadmap

The transition of the Lamssa platform from a locally verified codebase to an authorized clinical solution in Saudi Arabia requires multi-agency statutory clearance. This document outlines the step-by-step procedures to clear all regulatory launch blockers:

```mermaid
flowchart TD
    subgraph Stream_SFDA ["SFDA SaMD Stream (LB-REG-04)"]
        SFDA_PREP["Technical Documentation\nFile (23 Sections)"] --> SFDA_SUBMIT["GHAD Portal Submission\nClassification Request"]
        SFDA_SUBMIT --> SFDA_AUDIT["SFDA Expert Review\nQ&A Clarifications"]
        SFDA_AUDIT --> SFDA_CERT["Classification Letter /\nMDMA Authorization"]
    end

    subgraph Stream_Finance ["ZATCA Phase 2 E-Invoicing (LB-REG-01)"]
        ZATCA_CSR["Generate CSR\n(ECDSA secp256k1)"] --> ZATCA_CCSID["Fatoora Portal OTP\nCompliance CSID Issued"]
        ZATCA_CCSID --> ZATCA_TEST["Sandbox Compliance Checks\n(Standard & Simplified Invoices)"]
        ZATCA_TEST --> ZATCA_PCSID["Production CSID Issued\nClearance & Reporting Active"]
    end

    subgraph Stream_Health ["CHI Nphies & MoH Wasfaty (LB-REG-01)"]
        NPHIES_ONBOARD["Nphies Portal Registration\nFHIR R4 Conformance Verification"] --> NPHIES_TEST["Sandbox Claim & Eligibility\nBundle Certification"]
        WASFATY_ONBOARD["Wasfaty MoH Gateway Registration\nmTLS Certificate Exchange"] --> WASFATY_TEST["Sandbox E-Prescribing\nDispensing Webhook Loop"]
    end

    subgraph Stream_Legal ["Legal, Facility Licensing & IP (LB-REG-02, 03, LIC-01)"]
        MOH_LIC["MoH Seha Portal Verification\n(Pilot Clinic License M/40)"] --> DPA_EXEC["Execute Bilateral Saudi PDPL\nData Processing Agreement (DPA)"]
        LEGAL_OP["Retain Legal Counsel Opinion\n(10y/28y/25y Retention Schedule)"]
        SCALE_LIC["Procure MAPI / IWH Licenses\n(ODI 2.0 & QuickDASH Scales)"]
    end
```

---

## 2. SFDA Software as a Medical Device (SaMD) Classification & Filing (LB-REG-04)

### 2.1 Scope & Regulatory Basis
Under SFDA Medical Devices Law (Royal Decree M/54) and guidance document **MDS-G023 (Software as a Medical Device Guidance)**, medical software that processes patient data to generate clinical recommendations or automated clinical decision support falls within the statutory scope of medical devices.

### 2.2 Execution Protocol
1. **Dossier Finalization:**
   - Compile the complete 23-section SaMD Technical Documentation File based on `docs/sfda-software-technical-file-draft.md`.
   - Incorporate the Software Safety Classification (Class B under IEC 62304:2006/AMD1:2015), ISO 14971:2019 Risk Management File, Clinical Usability Report (IEC 62366-1), and Clinical Evaluation Report (SFDA MDS-G027).
2. **GHAD Portal Submission:**
   - Access the SFDA Unified Electronic Medical Device System (GHAD).
   - Submit formal application for **Medical Device Classification Determination** (MDMA Classification Request).
   - Upload technical documentation, architecture specifications, risk management files, and clinical evaluation data.
3. **Regulatory Interaction & Audit Defense:**
   - Monitor GHAD portal for SFDA assessor inquiries.
   - Designated Regulatory Affairs Lead coordinates with Lead Architect and Medical Director to respond to technical questions within the statutory 30-day response window.
4. **Clearance Artifact:**
   - Formal SFDA Classification Confirmation Letter determining product classification (Class I, Class IIa, or SaMD exempt), or official Medical Device Marketing Authorization (MDMA).

---

## 3. ZATCA Phase 2 E-Invoicing Integration Protocol (LB-REG-01)

### 3.1 Statutory Basis
Zakat, Tax and Customs Authority (ZATCA) E-Invoicing Regulations require all Saudi VAT-registered healthcare providers to integrate with the ZATCA Fatoora Portal for real-time invoice clearance (Standard Tax Invoices / B2B) and cryptographic reporting (Simplified Tax Invoices / B2C).

### 3.2 Step-by-Step Onboarding Runbook
1. **Generate Cryptographic Key Pair & CSR:**
   - Generate ECDSA key pair using curve `secp256k1`.
   - Generate Certificate Signing Request (CSR) embedding the pilot clinic’s Tax Identification Number (VAT), Organization Identifier, and Solution Name.
   - Command:
     ```bash
     npm run zatca:generate-csr -- --vat=300000000000003 --org="Lamssa Clinic Pilot"
     ```
2. **Obtain One-Time Password (OTP) & Compliance CSID:**
   - Clinic administrator logs into the ZATCA Fatoora Portal and generates a 6-digit OTP.
   - Submit the CSR and OTP to the ZATCA Compliance API endpoint (`/compliance`).
   - Receive the Compliance Cryptographic Stamp Identifier (Compliance CSID) and binary security token.
3. **Execute Sandbox Compliance Invoicing Checks:**
   - Execute the 6 mandatory compliance checks via `ZatcaComplianceAdapter`:
     - Standard Tax Invoice clearance check.
     - Standard Credit Note clearance check.
     - Standard Debit Note clearance check.
     - Simplified Tax Invoice reporting check.
     - Simplified Credit Note reporting check.
     - Simplified Debit Note reporting check.
   - Verify 9-tag TLV QR code generation, SHA-256 Previous Invoice Hash (PIH) chaining, and XML digital signature verification.
4. **Issuance of Production CSID:**
   - Submit compliance clearance certificate to ZATCA Production CSID endpoint (`/production/csids`).
   - Store the production private key and certificate in Google Secret Manager (`lamssa-zatca-csid-secret`).

---

## 4. CHI Nphies Healthcare Interoperability Onboarding (LB-REG-01)

### 4.1 Statutory Basis
The Council of Health Insurance (CHI) mandates the National Platform for Health and Insurance Information Services (Nphies) for all insurance eligibility checks, pre-authorizations, and claims submission.

### 4.2 Execution Protocol
1. **Nphies Portal Account Activation:**
   - Register the pilot clinic under the CHI Nphies Health Provider Directory.
   - Exchange TLS client certificates for mutual authentication (mTLS).
2. **FHIR R4 Conformance Verification:**
   - Verify all 17 FHIR R4 resource mappers against Nphies Implementation Guides:
     - `Patient`, `Coverage`, `Claim`, `ClaimResponse`, `EligibilityRequest`, `EligibilityResponse`, `CommunicationRequest`.
   - Validate Luhn-10 checksum validation for Saudi National IDs (`1xxxxxxxx`) and Iqamas (`2xxxxxxxx`).
3. **Sandbox Bundle Testing:**
   - Submit synthetic test bundles through the Nphies sandbox gateway:
     - Real-time outpatient eligibility verification (`CoverageEligibilityRequest`).
     - Pre-authorization request for specialized dental/orthopedic procedures (`Claim` with use `preauthorization`).
     - Final claim submission and reconciliation (`Claim` with use `claim`).
4. **Production Certification:**
   - Obtain formal Nphies Provider Integration Certification and production gateway endpoints.

---

## 5. MoH Wasfaty E-Prescribing Onboarding (LB-REG-01)

### 5.1 Statutory Basis
Ministry of Health (MoH) digital healthcare initiative requiring private clinics to transmit outpatient prescriptions directly to Wasfaty for automated dispensing at accredited community pharmacies.

### 5.2 Execution Protocol
1. **MoH Healthcare Provider Registration:**
   - Onboard pilot clinic and licensed physicians on the Wasfaty portal.
   - Receive OAuth 2.0 Client Credentials and register public mTLS certificates.
2. **Database Idempotency Table Deployment:**
   - Prior to live gateway activation, deploy the persistent transactional `IntegrationWebhookLog` table to replace the in-memory deduplication cache:
     ```sql
     CREATE TABLE lamssa_security.integration_webhook_log (
         id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
         gateway VARCHAR(32) NOT NULL,
         idempotency_key VARCHAR(255) NOT NULL UNIQUE,
         payload_sha256 CHAR(64) NOT NULL,
         status VARCHAR(32) NOT NULL,
         processed_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
     );
     ```
3. **Dispensing Webhook Loop Verification:**
   - Transmit synthetic electronic prescriptions containing approved SFDA drug codes.
   - Receive and verify incoming Wasfaty dispensing status webhooks (`DISPENSED`, `PARTIALLY_DISPENSED`, `CANCELLED`) with HMAC signature validation.

---

## 6. Saudi PDPL Data Processing Agreement & MoH Facility License (LB-REG-03)

### 6.1 Pilot Facility Licensing Verification
1. Access the Saudi Ministry of Health **Seha Licensing Portal** (`seha.sa`).
2. Verify that the pilot clinic holds an active, unexpired **Private Health Institution License** issued under Royal Decree M/40.
3. Confirm that all operating clinical specialties (Pediatrics, Dental, Ortho, etc.) are formally endorsed on the facility license.
4. Archive verified license copy in `docs/compliance/pilot-facility-moh-license.pdf`.

### 6.2 Bilateral Saudi PDPL Data Processing Agreement (DPA)
1. Draft and execute a comprehensive **Data Processing Agreement (DPA)** between the Clinic (Data Controller) and Lamssa (Data Processor) under Saudi PDPL Art. 7.
2. Mandatory contractual clauses:
   - **Data Localization:** All personal health data strictly resides in Google Cloud `me-central2` (Dammam, KSA); cross-border data transfers prohibited without prior SDAIA approval.
   - **Breach Notification:** Mandatory notification of any personal data breach to the Data Controller within **72 hours** of awareness.
   - **Sub-processor Transparency:** Full disclosure of third-party cloud infrastructure providers (Google Cloud KSA).
   - **Audit Rights:** Controller reserves the right to conduct annual technical security audits.

---

## 7. Healthcare Record Retention Schedule Legal Ratification (LB-REG-02)

1. Retain independent Saudi healthcare legal counsel to issue a formal written legal opinion.
2. Confirm the statutory alignment of Lamssa’s automated retention rules (Migration 047):
   - **Adult Clinical Records:** 10 years from the date of the last clinical encounter.
   - **Pediatric Clinical Records:** 28 years from birth (7 years following attainment of age 21 under Saudi majority law).
   - **Obstetric Records:** 25 years following delivery.
   - **Legal Hold / Medical Malpractice Records:** Indefinite preservation until formal legal release.
3. Commit executed legal opinion to `docs/compliance/legal-opinion-retention-schedules.pdf`.

---

## 8. Proprietary Clinical Outcome Measures Licensing (LB-LIC-01)

1. **Oswestry Disability Index (ODI 2.0):**
   - Contact MAPI Research Trust (Lyon, France) / Clinical Outcomes Assessment (COA).
   - Procure commercial clinical software license for Lamssa platform.
2. **QuickDASH (Disabilities of the Arm, Shoulder and Hand):**
   - Contact Institute for Work & Health (Toronto, Canada).
   - Complete commercial royalty licensing agreement.
3. **Alternative Administrative Deactivation:**
   - If licensing negotiations are extended, activate administrative suppression keys in `terminology.service.ts`:
     ```typescript
     // Disables ODI and QuickDASH questionnaires at runtime, returning HTTP 403
     FEATURE_FLAG_PROPRIETARY_SCALES_ENABLED = false;
     ```
   - This satisfies `LB-LIC-01` without legal infringement risk.
