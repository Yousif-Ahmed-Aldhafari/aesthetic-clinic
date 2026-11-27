# Lamssa Phase 10: Healthcare Interoperability & Integration Obligations

**Document Version:** 1.0.0  
**Phase:** Phase 10 — Regulatory Applicability, Quality Systems & Production Clinical Launch Readiness  
**Step:** 10.1 — Regulatory & Quality System Assessment  
**Author:** Principal Healthcare Interoperability Architect & Integration Engineer  
**Interoperability Standards:** HL7 FHIR R4, Nphies v2.2.0, Wasfaty e-Prescribing, ZATCA Phase 2, W3C Distributed Tracing  

---

## 1. Executive Summary & Integration Architecture

Modern healthcare regulations in Saudi Arabia mandate that private clinics transition from isolated information silos into national interoperability networks.

Lamssa's interoperability architecture decouples internal domain models from external national exchange standards using an **Interoperability Anti-Corruption Layer (ACL)**:
- Internal PostgreSQL domain entities are mapped to **HL7 FHIR Release 4 (R4)** compliant resource structures via `FhirR4Mapper` (`apps/api/src/interoperability/fhir/fhir-r4.mapper.ts`).
- External communication is channeled through isolated, disabled-by-default provider adapters with strict domain allowlists and zero-PII logging.

---

## 2. National Healthcare Integration Matrix (Saudi Arabia)

The following matrix details the applicability, technical status, and launch requirements for all national integrations:

| Integration Platform | Governing Body | Technical Standard | Clinical & Commercial Function | Implemented in Software? | Sandbox Verification Status | Production Credentials Status | Mandatory for All Clinics? |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **NPHIES (National Platform for Health & Insurance Exchange)** | Council of Health Insurance (CHI) | HL7 FHIR R4 over mTLS / OAuth 2.0 | Insurance patient eligibility verification, clinical prior-authorization, and insurance claims exchange | **YES** (`HealthExchangeAdapter`, `fhir-r4.mapper.ts`) | Verified against sandbox mock endpoints | **BLOCKED (`PB-REG-01`)**<br>(Awaiting CHI clinic onboarding & provider ID) | **Conditional** (Mandatory only if clinic accepts private health insurance) |
| **Wasfaty (e-Prescribing)** | NUPCO / Saudi Ministry of Health | REST JSON / HL7 FHIR MedicationRequest | Electronic prescription routing to community pharmacy network; national drug code (SFDA NDC) validation | **YES** (`PharmacyAdapter`, `apps/api/src/interoperability/adapters/pharmacy.adapter.ts`) | Verified against sandbox mock endpoints | **BLOCKED (`PB-REG-01`)**<br>(Awaiting NUPCO clinic API keys) | **Conditional** (Mandatory if clinic participates in Wasfaty dispensing) |
| **Seha Unified Health Record (Sehaty / HIE)** | Ministry of Health (MOH) | HL7 FHIR R4 DocumentReference & Encounter | National electronic health record integration, immunizations, and chronic disease registry | **YES** (`HealthExchangeAdapter` configured for `KSA_SEHA_NPHIES`) | Data model and mapper verified | **PENDING**<br>(Awaiting MOH HIE gateway onboarding) | **Recommended / Phased** (Mandatory under MOH digital health roadmap) |
| **ZATCA Fatoora Phase 2** | Zakat, Tax and Customs Authority | XML UBL 2.1 / JSON Canonicalization | Electronic invoice clearance (B2B) and reporting (B2C), cryptographic signing with CSID | **YES** (`SaZatcaAdapter`, `apps/api/src/integrations/regulatory.adapter.ts`) | Canonical hash verified (`apps/api/test/integrations-policy.test.ts`) | **BLOCKED (`PB-REG-01`)**<br>(Awaiting clinic CSID certificate issuance) | **Mandatory** for all VAT-registered entities entering Wave compliance |
| **External Diagnostic Laboratories** | Partner Labs (e.g. Al Borg, Alfa) | HL7 FHIR ServiceRequest & DiagnosticReport | Electronic lab order placement, sample barcoding, and automated result ingest | **YES** (`LabOrderAdapter`, `apps/api/src/interoperability/adapters/lab-order.adapter.ts`) | Verified against isolated lab mock adapter | **Partner Specific**<br>(Requires bilateral lab API contracts) | **Optional** (Clinics can record lab results manually) |
| **External Radiology & PACS** | Partner Imaging Centers / DICOM | HL7 FHIR ImagingStudy & DICOMweb | Radiology order routing, PACS viewer integration, and diagnostic report retrieval | **YES** (`ImagingAdapter`, `apps/api/src/interoperability/adapters/imaging.adapter.ts`) | Verified against isolated imaging mock adapter | **Partner Specific**<br>(Requires bilateral PACS DICOM web hooks) | **Optional** (Clinics can upload PDF imaging reports) |

---

## 3. HL7 FHIR R4 Resource Mapping Implementation

Lamssa provides comprehensive bidirectional mapping from internal Prisma entities to HL7 FHIR R4 resources:

```mermaid
flowchart LR
    subgraph Lamssa Domain ["Lamssa Internal Models"]
        P["Patient"]
        PR["PractitionerProfile"]
        E["ClinicalEncounter"]
        N["ClinicalNote"]
        O["ClinicalOrder"]
        R["ClinicalOrderResult"]
        I["Invoice"]
    end

    subgraph Mapper ["FhirR4Mapper (fhir-r4.mapper.ts)"]
        M["Deterministic Transformation &\nValidation Engine"]
    end

    subgraph FHIR ["HL7 FHIR R4 Bundle"]
        F1["FHIR Patient"]
        F2["FHIR Practitioner"]
        F3["FHIR Encounter"]
        F4["FHIR Condition"]
        F5["FHIR Observation"]
        F6["FHIR DiagnosticReport"]
        F7["FHIR Invoice / Claim"]
    end

    P --> M --> F1
    PR --> M --> F2
    E --> M --> F3
    N --> M --> F4
    O --> M --> F5
    R --> M --> F6
    I --> M --> F7
```

### 3.1 Mapping Invariants Enforced:
1. **National Identifier Representation:** Saudi National ID and Iqama are mapped to `identifier.system = 'urn:oid:2.16.682.1.101.5.1'` (Saudi National Health Information Center OID).
2. **Medical Terminology Binding:**
   - Diagnoses mapped to **ICD-10-AM** and **SNOMED CT**.
   - Dental procedures mapped to **FDI ISO 3950** and **CDT**.
   - Medications mapped to **SFDA Registered Drug Code (NDC)**.
   - Laboratory tests mapped to **LOINC**.
3. **Privacy Sanitization:** FHIR bundles exclude internal tenant IDs and internal database primary keys before external transmission.

---

## 4. Integration Safety & Security Invariants

All interoperability adapters in `apps/api/src/interoperability/adapters/` inherit from `BaseProviderAdapter` (`base.adapter.ts`), which enforces four non-negotiable security invariants:

1. **Disabled-By-Default:**
   ```typescript
   // base.adapter.ts
   this.config = {
     enabled: config?.enabled ?? false, // Must be explicitly enabled per clinic
     environment: config?.environment ?? 'sandbox',
     ...
   };
   ```
2. **Strict Domain Allowlists:** Adapters refuse transmission to any URL not matching the approved domain allowlist (e.g. `sandbox.nphies.sa`, `sandbox.api.healthcare-integration.local`).
3. **Payload Sanitization & Zero-PII Logging:** Request and response logs redact all patient names, national IDs, and telephone numbers before writing to centralized log streams (`telemetry.service.ts`).
4. **Fail-Closed on Unconfigured Live Gateways:** If a clinic activates `LIVE` mode without verified production certificates, the adapter immediately halts transmission with `ZATCA_LIVE_CLEARANCE_NOT_CONFIGURED` or `ADAPTER_UNAUTHORIZED`.

---

## 5. Production Cutover Readiness

- **Software Implementation:** **COMPLETE (100%)**. FHIR mappers, canonical payload generators, cryptographic hashing, and sandbox adapters are fully implemented and passing automated tests.
- **Production Infrastructure:** **BLOCKED (`PB-REG-01`)**. Production mTLS certificates, client secret keys, and government portal registrations cannot be executed locally and require active commercial healthcare facility credentials.
