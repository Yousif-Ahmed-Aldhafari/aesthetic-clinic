# Wasfaty (Saudi National E-Prescribing) Integration Readiness Specification
**Platform:** Ministry of Health (MoH) Wasfaty Service Integration — Kingdom of Saudi Arabia  
**Adapter Location:** `apps/api/src/interoperability/adapters/wasfaty.adapter.ts`  
**Test Suite:** `apps/api/test/phase-10-step-10-6-compliance.test.ts` (Scenarios 19–23)  
**Operating Mode:** Deterministic Offline Sandbox & Contract Readiness (Zero External Network Calls)

---

## 1. Overview & Operational Model
Wasfaty connects public and private ambulatory healthcare facilities with accredited community pharmacies throughout the Kingdom of Saudi Arabia. In the Wasfaty model:
1. Licensed clinicians generate electronic prescriptions within the Lamssa EHR.
2. The prescription is transmitted to the Wasfaty gateway.
3. Patients receive an SMS with a dispensing reference number and One-Time Password (OTP).
4. Any accredited community pharmacy dispenses the prescribed medications upon OTP verification.
5. Inbound webhooks update the Lamssa clinical record with dispensing details (trade name, batch number, expiry date, dispensing timestamp).

---

## 2. Patient Eligibility Requirements
Before generating a Wasfaty prescription, `WasfatyAdapter.checkEligibility()` validates:
- **National Identity:** Patient must possess an active 10-digit Saudi National ID (starting with 1) or Iqama (starting with 2).
- **Saudi Mobile Phone Format:** Must match Saudi mobile phone numbering plans:
  - International format: `+9665xxxxxxxx` (13 characters)
  - Domestic format: `05xxxxxxxx` (10 characters)
  - Landlines (`011...`), international numbers, or missing phones fail closed.

---

## 3. Prescription Data Model & Saudi Drug Code (SDC)
Each prescription item is mapped to standardized Ministry of Health and SFDA vocabularies:
- **Medication Code:** Saudi Drug Code (`SDC-xxxxxxx`) registered with the SFDA National Drug Database.
- **Generic Substitution Policy:** `allowGenericSubstitution: boolean` allows the community pharmacist to substitute bioequivalent generic alternatives if the brand-name trade medication is unavailable.
- **Prescriber Credentials:** Prescribing physician's verified Saudi Commission for Health Specialties (SCFHS) license number.
- **Clinical Indication:** Mandatory ICD-10 diagnosis code justifying medication choice.

---

## 4. Inbound Pharmacy Dispensing Webhook & Idempotency
Community pharmacies post dispensing outcomes back to Lamssa via the Wasfaty dispensing callback endpoint:

```mermaid
sequenceDiagram
    participant Pharmacy as Community Pharmacy
    participant Gateway as Wasfaty Gateway
    participant Adapter as WasfatyAdapter (Inbound Webhook)
    participant EHR as Lamssa EHR Database

    Pharmacy->>Gateway: Dispense Medications (Patient OTP Verified)
    Gateway->>Adapter: POST /api/v1/integrations/wasfaty/webhook (Payload + Idempotency-Key)
    alt Idempotency-Key Already Processed
        Adapter-->>Gateway: 200 OK (DUPLICATE_WEBHOOK_IGNORED)
    else First Delivery
        Adapter->>EHR: Update MedicationRecord (Status = DISPENSED, Batch, Expiry)
        Adapter-->>Gateway: 200 OK (DISPENSING_STATUS_RECORDED)
    end
```

---

## 5. Verification Status
Verified by automated test suite `apps/api/test/phase-10-step-10-6-compliance.test.ts` (Scenarios 19 through 23):
- Patient eligibility with valid Saudi mobile and national ID: **PASS**
- Rejection of invalid mobile format: **PASS**
- E-Prescription bundling with SDC codes and OTP requirement: **PASS**
- Rejection of missing SCFHS prescriber license or diagnosis: **PASS**
- Inbound dispensing webhook handling and duplicate rejection: **PASS**
