# Clinical Audit Evidence Integrity & Legal Hold Architecture

## 1. Overview
Under SFDA MDS-G023/MDS-G027 and ISO 14971, clinical software systems must maintain immutable, tamper-evident audit evidence for all safety-critical events, including medication warnings, clinician overrides, and algorithmic updates.

---

## 2. Canonical Overrides & Cryptographic Tamper Evidence
In Step 10.4, `ClinicalOrderExceptionOverride` records are secured using a canonical HMAC-SHA256 digest:

$$\text{Seal} = \text{HMAC-SHA256}(K_{\text{audit}}, \text{canonicalJson}(P))$$

Where $P$ contains:
- `v: 2` (Schema version)
- `clinicId`
- `ruleGovernanceId`, `ruleCode`, `ruleVersion`
- `patientId`, `encounterId`
- `membershipId` (Overriding clinician)
- `prescribedDrugOrItem`
- `alertSeverity`
- `clinicalJustification`

Any tampering with justification text, patient ID, clinician membership, or referenced rule version will cause cryptographic seal verification to fail immediately.

---

## 3. Statutory Retention & Legal Hold Precedence
- **Adult Medical Records:** 10 years minimum retention.
- **Pediatric Records:** 28 years (or until age of majority + 10 years).
- **Obstetric Records:** 25 years.
- **Financial Audit Events:** 10 years.
- **Security & Access Events:** 3 years.
- **Legal Hold Override:** If an `AuditLegalHold` record is `ACTIVE`, the archival and retention purging engine strictly blocks deletion of associated records, regardless of standard retention expiration.
