# Lamssa Phase 10: Regulatory Applicability, Quality Systems & Production Clinical Launch Implementation Roadmap

**Document Version:** 1.0.0  
**Status:** Official Phase 10 Roadmap (Steps 10.1 – 10.7)  
**Target Branch:** `phase/10-regulatory-clinical-readiness`  
**Prerequisites:** Phase 9 Enterprise Infrastructure Merged into Local `main` (`d5ef98d`)  
**Date:** 2026-11-28  

---

## 1. Roadmap Overview & Milestones

Phase 10 governs the transition of Lamssa from an integrated software codebase into a **licensed, certified, and operationally validated digital healthcare platform** ready for clinical pilot deployment in the Kingdom of Saudi Arabia.

```mermaid
flowchart LR
    Step101["Step 10.1\nRegulatory Applicability &\nProduct Classification\n(CURRENT)"] --> Step102["Step 10.2\nQuality Management (QMS)\n& IEC 62304 Lifecycle\n(PENDING)"]
    Step102 --> Step103["Step 10.3\nClinical Governance &\nMedical Director Clearance\n(PENDING)"]
    Step103 --> Step104["Step 10.4\nStaging Cloud IaC &\nSecurity Validation\n(PENDING)"]
    Step104 --> Step105["Step 10.5\nRegulatory Gateways\nZATCA / Wasfaty / Nphies\n(PENDING)"]
    Step105 --> Step106["Step 10.6\nFull Staging DR &\nResilience Verification\n(PENDING)"]
    Step106 --> Step107["Step 10.7\nFinal Production Launch\n& Triple Verdicts\n(PENDING)"]
```

---

## 2. Detailed Work Packages (Steps 10.2 – 10.7)

### Step 10.2: Medical Device Software Quality Management (IEC 62304 / ISO 14971 / ISO 13485)
- **Scope:** Formalize the Software Development Lifecycle (SDLC) processes, Software Safety Classification (Class A vs Class B), and Risk Management File (RMF). Establish bi-directional traceability connecting user needs, software safety requirements, hazard controls, automated test suites, and clinical validation.
- **Dependencies:** Step 10.1 SaMD Classification Matrix.
- **Deliverables:**
  - `docs/qms/iec-62304-software-development-plan.md`
  - `docs/qms/iso-14971-hazard-analysis-and-risk-file.md`
  - `docs/qms/traceability-matrix.md` (Mapping requirements to unit tests and verification items)
  - `docs/qms/software-maintenance-and-problem-resolution.md`
- **Security & Quality Controls:** Automated CI/CD gates blocking code with failing hazard tests; code review checklists enforcing IEC 62304 safety rules.
- **Acceptance Criteria:** 100% requirements-to-test traceability for all Class IIa SaMD CDS features; zero unmitigated unacceptable risks in ISO 14971 matrix.
- **Git Commit Policy:** `docs(qms): establish IEC 62304 and ISO 14971 software quality lifecycle framework`.

---

### Step 10.3: Clinical Governance Formalization, CDS Verification & Medical Director Sign-Off
- **Scope:** Convene Clinical Governance Review Panel. Review and ratify all 8 clinical calculation and decision-support engines (Obstetric Dating, Preeclampsia Risk, WHO Child Growth, Pediatric Dosing, Refraction, Glaucoma IOP, Audiometry PTA, Joint ROM Deficits). Procure outcome instrument commercial licenses (ODI 2.0, QuickDASH).
- **Dependencies:** Step 10.2 Traceability Matrix.
- **Deliverables:**
  - `docs/clinical/medical-director-clearance-certificate.md` (Signed by Medical Director)
  - `docs/clinical/specialty-lead-verification-dossiers.md` (Peer reviews for all 6 medical specialties)
  - Commercial license certificates for ODI 2.0 (Mapi Research Trust) and QuickDASH (IWH) archived in `docs/clearance/`
  - SOP for Clinical Incident Reporting and SFDA Medical Device Vigilance notification
- **Acceptance Criteria:** Clearance of blockers `LB-CLN-01`, `LB-CLN-02`, and `LB-LIC-01`.
- **Git Commit Policy:** `feat(clinical): ratify clinical governance protocols and outcome scale licensing`.

---

### Step 10.4: Staging Cloud Infrastructure Provisioning & Environment Validation
- **Scope:** Transition from local emulators to live Google Cloud Platform staging environment in sovereign region `me-central2` (Dammam). Execute OpenTofu modules for VPC, Cloud SQL Enterprise Plus, GKE Autopilot, Cloud KMS KeyRing, Cloud Storage, and Secret Manager.
- **Dependencies:** GCP Staging Project, Service Accounts, and IAM Role Grants.
- **Deliverables:**
  - Live staging environment deployed in `me-central2` with zero public database exposure.
  - Cloud KMS Cloud HSM KeyRing (FIPS 140-3 Level 3) active; zero local fallback verified.
  - CMEK-encrypted GCS bucket with uniform access and Bucket Lock operational.
  - Automated release deployment via GitHub Actions OIDC.
- **Acceptance Criteria:** Clearance of blockers `LB-SEC-01`, `LB-SEC-02`, `LB-INF-01`, `LB-INF-03`, `LB-INF-04`, `LB-INF-05`.
- **Git Commit Policy:** `infra(staging): provision sovereign cloud infrastructure in me-central2`.

---

### Step 10.5: Regulatory Gateway Onboarding (ZATCA Phase 2, Wasfaty, Nphies)
- **Scope:** Onboard staging/sandbox and pilot clinic credentials for national healthcare and financial integration gateways. Verify cryptographic CSID signing for ZATCA e-invoicing, FHIR R4 prior-authorizations for Nphies, and e-prescribing for Wasfaty.
- **Dependencies:** Pilot Clinic VAT Registration, Nphies Facility ID, Wasfaty Provider Keys.
- **Deliverables:**
  - `apps/api/src/integrations/zatca-live.adapter.ts` (Phase 2 clearance integration)
  - Active mTLS connectivity test logs with Nphies and Wasfaty sandbox/pilot gateways
  - Regulatory onboarding clearance certificates archived in `docs/clearance/`
- **Acceptance Criteria:** Clearance of blockers `LB-REG-01` and `LB-REG-02`.
- **Git Commit Policy:** `feat(integrations): onboard authenticated national healthcare and tax gateways`.

---

### Step 10.6: Full-Scale Staging Disaster Recovery & Resilience Operational Drill
- **Scope:** Conduct a comprehensive, end-to-end disaster recovery drill on the live staging cloud environment. Exercise complete encrypted database restoration, clinical asset bucket restore, continuous WAL transaction replay (PITR), and application container bootstrapping under simulated catastrophic failure.
- **Dependencies:** Step 10.4 Staging Infrastructure.
- **Deliverables:**
  - `docs/dr/staging-disaster-recovery-drill-report.md`
  - Empirically verified Staging RTO ($< 15$ minutes) and RPO ($< 5$ seconds).
  - Cloud SQL continuous WAL archiving verified with point-in-time recovery test.
  - Post-restore multi-tenant RLS catalog audit confirming zero permission leakage.
- **Acceptance Criteria:** Clearance of blockers `LB-DR-01`, `LB-DR-02`, and `LB-OBS-01`.
- **Git Commit Policy:** `test(dr): execute full-scale staging cloud disaster recovery and failover drill`.

---

### Step 10.7: Final Multi-Disciplinary Regulatory, Clinical & Production Launch Acceptance
- **Scope:** Final independent release audit across Platform Security, Cloud Architecture, Clinical Governance, SRE, and Regulatory Affairs. Adjudicate all 20 launch blockers in the register. Issue binding triple verdicts.
- **Dependencies:** Steps 10.1 through 10.6 complete.
- **Deliverables:**
  - `docs/phase-10-final-acceptance.md`
  - Signed Clinical Pilot Clearance Certificate.
  - Final local code merge of `phase/10-regulatory-clinical-readiness` into `main`.
- **Acceptance Criteria:** Triple verdicts:
  1. Local Code Integration: **READY**
  2. Production Cloud Infrastructure: **READY** (Conditional on Step 10.4/10.6 staging verification)
  3. Live Clinical Operations: **READY** (Conditional on pilot clinic facility license and Medical Director sign-off)
- **Git Commit Policy:** `chore(release): finalize Phase 10 regulatory and clinical launch acceptance`.
