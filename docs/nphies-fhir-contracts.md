# Nphies Healthcare Interoperability & FHIR R4 Contracts Specification
**Platform:** National Platform for Health Information Exchange Services (Nphies — Saudi Arabia)  
**Standard:** HL7 FHIR Release 4 (v4.0.1) & Saudi Health Insurance Council (CHI) Profiles  
**Mapper Location:** `apps/api/src/interoperability/fhir/fhir-r4.mapper.ts`  
**Adapter Location:** `apps/api/src/interoperability/adapters/nphies.adapter.ts`  
**Test Suite:** `apps/api/test/phase-10-step-10-6-compliance.test.ts` (Scenarios 13–18)

---

## 1. Architectural Scope & Purpose
The Nphies integration subsystem maps internal Lamssa EHR, specialty clinical, and financial billing domain models into standardized HL7 FHIR R4 resources for interoperable exchange with Saudi health insurers, third-party administrators (TPAs), and the national health information exchange.

---

## 2. Supported FHIR R4 Resource Profiles (17 Types)

| # | FHIR R4 Resource | Lamssa Domain Source | Profile Identifier / Extension | Key Mapped Elements |
| :- | :--- | :--- | :--- | :--- |
| **01** | `Patient` | `Patient` Table | `http://hl7.org/fhir/StructureDefinition/Patient` | National ID / Iqama, Full Name (Arabic/English), Gender, DOB, Phone, Clinic Tag |
| **02** | `Practitioner` | `User` Table | `http://hl7.org/fhir/StructureDefinition/Practitioner` | SCFHS Medical License, Practitioner Name, Qualifications, Contact Point |
| **03** | `Organization` | `Clinic` Table | `http://hl7.org/fhir/StructureDefinition/Organization` | Facility Legal Name, Commercial Registration (CR), 15-digit VAT, Clinic Address |
| **04** | `Location` | `ClinicBranch` Table | `http://hl7.org/fhir/StructureDefinition/Location` | Branch Name, Physical Facility Address, Phone, Managing Organization Reference |
| **05** | `Encounter` | `ClinicalEncounter` | `http://hl7.org/fhir/StructureDefinition/Encounter` | Encounter Class (AMB), Status, Start/End Timestamps, Service Type, Practitioner |
| **06** | `Condition` | `EncounterDiagnosis` | `http://hl7.org/fhir/StructureDefinition/Condition` | Clinical Status (active), Verification Status (confirmed), ICD-10-AM Diagnosis Code |
| **07** | `Observation` | `ClinicalObservation` | `http://hl7.org/fhir/StructureDefinition/Observation` | Vitals (BP, HR, RR, Temp, SpO2, BMI), LOINC Standard Codes, Value Quantities |
| **08** | `MedicationRequest` | `MedicationPrescription` | `http://hl7.org/fhir/StructureDefinition/MedicationRequest` | Saudi Drug Code (SDC), Dosage Instructions, Duration, Quantity, Prescriber |
| **09** | `Medication` | `InventoryProduct` | `http://hl7.org/fhir/StructureDefinition/Medication` | Product Trade Name, Active Ingredients, Dosage Form, SDC Coding System |
| **10** | `Procedure` | `ProcedureExecution` | `http://hl7.org/fhir/StructureDefinition/Procedure` | Aesthetic / Surgical Procedure Code, Performed Timestamp, Performer, Body Site |
| **11** | `ServiceRequest` | `ClinicalOrder` | `http://hl7.org/fhir/StructureDefinition/ServiceRequest` | Lab / Imaging Requisition Code, Intent (order), Priority (routine/urgent), Requester |
| **12** | `DiagnosticReport` | `ClinicalOrderResult` | `http://hl7.org/fhir/StructureDefinition/DiagnosticReport` | Result Status (final), Test Code, Conclusion Summary, Base64 Lab Findings |
| **13** | `Coverage` | Insurance Policy | `http://hl7.org/fhir/StructureDefinition/Coverage` | Policy Number, Member ID, Insurer Payer ID, Benefit Class (Network Class A/B/C) |
| **14** | `Claim` | `Invoice` / Treatment | `http://hl7.org/fhir/StructureDefinition/Claim` | Use (claim/preauth), Insurer Ref, Provider Ref, Billable Items, Net Total (SAR) |
| **15** | `ClaimResponse` | Insurer Adjudication | `http://hl7.org/fhir/StructureDefinition/ClaimResponse` | Outcome (complete/error), PreAuthRef, Approved Line Amounts, Insurer Disposition |
| **16** | `PaymentReconciliation` | `PaymentSettlement` | `http://hl7.org/fhir/StructureDefinition/PaymentReconciliation` | Settlement Reference, Insurer Payer, Payment Date, Total Reconciled Amount (SAR) |
| **17** | `Provenance` & `Bundle` | Audit Stamp / Message | `http://hl7.org/fhir/StructureDefinition/Provenance` | SHA-256 Digest Signature, Timestamp, Responsible Clinician, Message Envelope |

---

## 3. Saudi National Identifier Validation (Luhn-10 Algorithm)
In accordance with Saudi national identity specifications:
- **National ID (Citizens):** Exactly 10 digits, mandatory leading `'1'`.
- **Iqama (Residents):** Exactly 10 digits, mandatory leading `'2'`.
- **Checksum Algorithm:** Verified via `NphiesAdapter.validateSaudiIdentifier()` using the standard Luhn algorithm:
  $$\sum_{i=0}^{9} \text{doubled\_evens}(d_i) \equiv 0 \pmod{10}$$
- **Fail-Closed Policy:** Any identifier failing the prefix or checksum validation is rejected before FHIR claim bundle generation, preventing invalid transmission.

---

## 4. Pre-Authorization & Claims Workflow (Offline Mode)

```mermaid
sequenceDiagram
    participant Clinician as Clinician / Reception
    participant Adapter as NphiesAdapter (Offline)
    participant Mapper as FhirR4Mapper
    participant Store as Local Database

    Clinician->>Adapter: Submit Claim / Pre-Auth (Patient ID, Service, SAR Amount)
    Adapter->>Adapter: Validate National ID / Iqama (Luhn-10)
    Adapter->>Adapter: Validate Payer Code & Member ID
    Adapter->>Adapter: Verify Line-Item Sum == Header Total
    Adapter->>Mapper: toFhirClaim() + toFhirProvenance()
    Mapper-->>Adapter: FHIR Bundle (Message Type)
    Adapter->>Adapter: Adjudicate Offline (Deterministic Mock Engine)
    Adapter-->>Clinician: NphiesAdjudicationOutcome (PREAUTH_APPROVED / ACCEPTED)
    Clinician->>Store: Persist PreAuthRef & Approved Claim State
```

---

## 5. Verification Status
Verified by automated test suite `apps/api/test/phase-10-step-10-6-compliance.test.ts` (Scenarios 13 through 18):
- Saudi National ID and Iqama Luhn-10 verification: **PASS**
- Corrupted checksum detection and rejection: **PASS**
- FHIR R4 Claim and Provenance bundle creation: **PASS**
- Pre-authorization determination workflow: **PASS**
- Total amount line-item discrepancy rejection: **PASS**
- Missing payer code rejection: **PASS**
