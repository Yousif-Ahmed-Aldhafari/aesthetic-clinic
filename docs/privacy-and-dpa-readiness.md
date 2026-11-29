# Saudi PDPL Privacy & Data Protection Agreement (DPA) Readiness Guide
**Applicable Law:** Saudi Personal Data Protection Law (Royal Decree No. M/19, amended by Royal Decree No. M/148) & Executive Regulations  
**Supervisory Authority:** Saudi Data & Artificial Intelligence Authority (SDAIA)  
**Document Status:** Complete Readiness Model & Operational Checklist

---

## 1. Regulatory Roles: Controller vs. Processor Split
Under the Saudi Personal Data Protection Law (PDPL):

| Stakeholder | Legal Designation | Operational Responsibilities |
| :--- | :--- | :--- |
| **Subscriber Clinic (Healthcare Provider)** | **Data Controller (المتحكم بالبيانات)** | Determines the legal basis for processing patient health data (consent, direct medical care). Manages patient communication, handles DSAR (Data Subject Access Requests), and signs off on data retention periods. |
| **Lamssa Healthcare Technologies (SaaS Platform)** | **Data Processor (المعالج للبيانات)** | Processes health and financial data strictly pursuant to the Controller's documented instructions. Provides technical and organizational security measures (encryption, tenant isolation, immutable audit trails, DR). Does not own or commercialize patient records. |

---

## 2. In-Kingdom Data Sovereignty & Residency
In accordance with Article 29 of the PDPL Executive Regulations regarding cross-border data transfers of sensitive health data:
- **Zero Cross-Border Transfers:** All primary databases, backup archives, WAL streams, clinical images, and audit logs are hosted strictly within the geographical boundaries of the Kingdom of Saudi Arabia.
- **Third-Party Telemetry Isolation:** No patient identifiable health information (PHI) is transmitted to external analytics, monitoring, or error-tracking services outside the Kingdom.

---

## 3. Data Protection Agreement (DPA) Checklist

| # | Contractual Requirement (PDPL / SDAIA) | Lamssa Platform Technical & Legal Enforcement | Status |
| :- | :--- | :--- | :--- |
| **01** | **Documented Processing Scope** | Platform processes PHI exclusively to provide EHR, scheduling, billing, and clinical decision support services. | **COMPLIANT** |
| **02** | **Confidentiality Commitment** | All operating personnel, engineers, and support contractors are bound by strict confidentiality and non-disclosure obligations. | **COMPLIANT** |
| **03** | **Technical & Organizational Measures** | AES-256-GCM envelope encryption at rest, TLS 1.3 in transit, PostgreSQL Row-Level Security (`FORCE RLS`) on 182 tables. | **COMPLIANT** |
| **04** | **Sub-Processor Governance** | No third-party cloud hosting or service provider is engaged without prior written notice to the Controller. All sub-processors must maintain local Saudi data residency. | **COMPLIANT** |
| **05** | **Data Subject Rights Assistance** | Dedicated privacy module (`apps/api/src/privacy/`) providing automated patient export, correction, and consent withdrawal workflows. | **COMPLIANT** |
| **06** | **Security Breach Notification** | Contractual commitment to notify the Controller within **72 hours** of becoming aware of any confirmed personal data breach affecting patient records. | **COMPLIANT** |
| **07** | **Data Deletion vs. Legal Holds** | Data deletion upon contract termination, with automatic fail-closed override preserving records subject to mandatory statutory medical retention (MOH 10-year rule) or active legal holds (`AuditLegalHold`). | **COMPLIANT** |
| **08** | **Audit Rights & Compliance Verification** | Platform provides cryptographic audit logs (`FinancialAuditEvent`, `AuditEvent`) with tamper-evident HMAC-SHA256 seals for Controller independent verification. | **COMPLIANT** |

---

## 4. Legal Hold & Retention Hierarchy
Under Saudi healthcare regulations (Ministry of Health clinical records retention requirements) and PDPL:
1. When a patient requests erasure under PDPL, the platform checks whether the medical history is subject to the mandatory statutory clinical retention policy (minimum 10 years from the last consultation).
2. If an active `AuditLegalHold` exists for litigation or regulatory investigation, erasure is strictly prevented at the database trigger level (`immutable_legal_hold`).
3. Unprivileged runtime roles (`lamssa_app`, `lamssa_test_app`) possess zero `DELETE` or `TRUNCATE` authority on retention policies or legal hold tables.
