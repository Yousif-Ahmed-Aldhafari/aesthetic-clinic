# Medical Order Preflight Validation & Authorization Governance

## 1. Overview
The Medical Order Preflight Validation engine runs synchronously before any prescription, diagnostic test, or procedural order is persisted. It evaluates order inputs against verified clinical rules, active patient allergies, age/weight physiological constraints, and established medical contraindications.

---

## 2. Hard Stops vs. Overridable Warnings

To balance patient safety with clinical autonomy, clinical alerts are divided into two distinct classes:

### 2.1 Non-Overridable Hard Stops (Strict Blockers)
Certain medical safety violations represent critical, immediate threats to life or irreversible toxicity where clinical discretion does not permit administration. In these cases:
- `isHardStop: true`
- The system returns `isSafeToProceed: false`.
- Any attempt to submit an exception override via `submitOrderExceptionOverride` is rejected by the backend with HTTP 403 Forbidden.
- The order **cannot be executed or signed**.

**Example Non-Overridable Hard Stop:**
- **Neonatal Ceftriaxone:** Administration of Ceftriaxone in neonates ($\le 28$ days of age) is contraindicated due to risk of fatal calcium-ceftriaxone precipitates in lungs and kidneys, and displacement of bilirubin from albumin causing kernicterus.

### 2.2 Overridable High-Risk Clinical Warnings
Where clinical guidelines indicate a serious hazard but recognized clinical indications exist under specialized protocols:
- `isHardStop: false`
- The system returns `hasWarnings: true`, but `isSafeToProceed: true` conditionally upon submitting an exception override.
- The clinician must provide an explicit, documented `clinicalJustification`.
- The system generates an immutable cryptographic SHA-256 seal capturing the override evidence.

**Example Overridable Warning:**
- **Pediatric Aspirin:** Aspirin in pediatric patients (<19 years) carries a risk of Reye's syndrome. However, in Kawasaki disease, high-dose aspirin is the standard-of-care protocol. An override is permitted with mandatory justification.

---

## 3. Cryptographic Tamper Seal Architecture
Every recorded clinician exception override creates an immutable record in `ClinicalOrderExceptionOverride` containing:
- Clinic ID & Patient ID
- Clinician Membership ID
- Prescribed drug/procedure
- Severity & Timestamp
- Clinician's entered justification
- SHA-256 hash seal computed as:
  $$\text{SHA-256}(\text{clinicId} \parallel \text{patientId} \parallel \text{membershipId} \parallel \text{drug} \parallel \text{justification} \parallel \text{timestamp})$$

Any modification to historical override records would invalidate the cryptographic hash, ensuring tamper evidence during medical-legal or regulatory audits.
