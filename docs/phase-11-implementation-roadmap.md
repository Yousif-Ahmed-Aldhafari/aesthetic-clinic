# Lamssa Phase 11: Production Activation & Launch Readiness Roadmap

**Phase:** Phase 11 — Production Infrastructure Activation, Clinical Governance Sign-Off & Launch Readiness  
**Target Region:** Google Cloud Platform `me-central2` (Dammam, Kingdom of Saudi Arabia)  
**Standard Baseline:** SFDA MDS-G023, MDS-G027, MDS-G008, Saudi PDPL (M/19), ZATCA Phase 2, Nphies FHIR R4, Wasfaty, IEC 62304:2006/AMD1:2015, ISO 14971:2019  
**Initial Baseline:** `3081976c649621dbfc572ed51ba9e96c8aaeeb64` (local `main`)  
**Branch:** `phase/11-production-activation`  

---

## 1. Executive Roadmap Overview

Phase 11 governs the controlled progression from local technical verification to authorized staging provisioning, live cloud qualification, regulatory filing, and clinical cutover.

Phase 11 is decomposed into **7 sequential, auditable milestones (Steps 11.1 through 11.7)**:

```mermaid
flowchart LR
    S1["Step 11.1\nStrategy & Blocker\nPrioritization"] --> S2["Step 11.2\nStaging Procurement\n& Sovereign Cloud"]
    S2 --> S3["Step 11.3\nCloud Security,\nKMS & Vaulting"]
    S3 --> S4["Step 11.4\nStaging DR Drill\n& High Availability"]
    S4 --> S5["Step 11.5\nClinical Governance\n& Board Clearance"]
    S5 --> S6["Step 11.6\nGovernment Gateways\n& Regulatory Filing"]
    S6 --> S7["Step 11.7\nFinal Cutover\n& Clinical Launch"]
```

---

## 2. Detailed Milestone Specifications (Steps 11.1 – 11.7)

### Step 11.1: Production Activation Strategy, Launch Blocker Prioritization & Controlled Staging Architecture
- **Objective:** Establish the comprehensive baseline audit, 14-dimension launch blocker inventory, staging cloud procurement plan, cost/quota models, Clinical Review Board protocol, and go/no-go framework.
- **Deliverables:** `docs/phase-11-step-11-1-acceptance.md`, `phase-11-implementation-roadmap.md`, `phase-11-launch-blocker-prioritization.md`, `phase-11-staging-provisioning-plan.md`, `phase-11-cloud-cost-and-quota-plan.md`, `phase-11-clinical-review-board-plan.md`, `phase-11-regulatory-execution-plan.md`, `phase-11-go-no-go-framework.md`.
- **Status:** **CURRENT STEP (IN PROGRESS)**.

### Step 11.2: Cloud Staging Procurement, Sovereign Regional VPC & Cluster Provisioning
- **Objective:** Following explicit corporate authorization, provision the foundational Google Cloud staging project in `me-central2` using OpenTofu.
- **Key Activities:**
  - Create GCP project `lamssa-staging-me2` bound to approved billing account.
  - Apply OpenTofu modules: `vpc` (private subnets, Cloud NAT, Private Service Connect), `gke` (Autopilot cluster with Datapath V2 and Restricted Pod Security Standards).
  - Verify zero public IP exposure for cluster nodes and database endpoints.
- **Addressed Blockers:** `LB-INF-04` (GKE Autopilot).
- **Prerequisite:** Corporate project & billing authorization; zero live patient data.

### Step 11.3: Cloud Security Hardening, Hardware KMS Custody & Secret Vaulting
- **Objective:** Provision sovereign cryptographic keys, dynamic secret management, and secure container delivery in `me-central2`.
- **Key Activities:**
  - Apply OpenTofu modules: `kms` (Cloud KMS KeyRing and CMEK keys with dual-region / sovereign placement), `secrets` (Google Secret Manager).
  - Provision Google Cloud Storage CMEK bucket for clinical assets (`LB-INF-01`).
  - Configure Cosign image signing pipeline in GitHub Actions using Cloud KMS key (`LB-SEC-03`).
  - Configure Workload Identity Federation between GKE service accounts and GCP IAM roles.
- **Addressed Blockers:** `LB-SEC-01` (Cloud KMS), `LB-SEC-02` (Secret Manager), `LB-SEC-03` (Cosign key), `LB-INF-01` (GCS CMEK).

### Step 11.4: Cloud Data Tier Activation, High Availability & Live Staging DR Drill
- **Objective:** Provision Cloud SQL Enterprise Plus, Memorystore Redis, PgBouncer, and execute the live cloud disaster recovery qualification drill.
- **Key Activities:**
  - Apply OpenTofu modules: `postgres` (Cloud SQL PostgreSQL 16 Enterprise Plus multi-zone HA instance with private IP and CMEK storage), `redis` (Memorystore Redis HA).
  - Deploy standalone PgBouncer sidecar for transaction-mode multiplexing (`LB-INF-06`).
  - Configure continuous WAL archiving and automated 7-day binary log retention (`LB-DR-02`).
  - Execute live cloud disaster recovery drill: restore encrypted backup dump, verify 48 migrations, verify 182 FORCED RLS tables, boot GKE application pods, execute authenticated clinician journey, and verify HTTP clinical document retrieval (`LB-DR-01`).
- **Addressed Blockers:** `LB-INF-03` (Cloud SQL HA), `LB-INF-05` (Redis HA), `LB-INF-06` (PgBouncer), `LB-DR-01` (Staging DR Drill), `LB-DR-02` (WAL Archiving).

### Step 11.5: Clinical Review Board Sign-Off, Specialty Peer Reviews & Legal Retention Approval
- **Objective:** Formal clinical and legal governance review and written authorization.
- **Key Activities:**
  - Convene formal Clinical Review Board session with the Medical Director. Review all 8 Clinical Decision Support rules against clinical validation datasets. Execute written Clinical Decision Support Clearance Certificate (`LB-CLN-01`).
  - Obtain written specialty peer review sign-offs from designated department leads (Pediatrics, OB/GYN, Dental, Orthopedics, Ophthalmology, ENT) (`LB-CLN-02`).
  - Obtain formal written legal opinion from Saudi healthcare legal counsel ratifying clinical data retention schedules (10y adult, 28y pediatric, 25y obstetric) under Saudi MoH regulations and PDPL Art. 24 (`LB-REG-02`).
  - Execute commercial licensing agreements for proprietary outcome scales (ODI 2.0 with MAPI Research Trust; QuickDASH with IWH) or confirm permanent administrative deactivation (`LB-LIC-01`).
- **Addressed Blockers:** `LB-CLN-01` (Medical Director CDS), `LB-CLN-02` (Specialty Lead Reviews), `LB-REG-02` (Retention Legal Opinion), `LB-LIC-01` (Outcome Scale Licenses).

### Step 11.6: Government Gateway Onboarding, Regulatory Filing & Customer Facility Verification
- **Objective:** External regulatory submission and pilot clinic onboarding on national portals.
- **Key Activities:**
  - Submit the finalized 23-section SaMD Draft Technical Documentation File and Clinical Traceability Matrix to the SFDA Medical Devices Sector for formal classification determination and MDMA filing (`LB-REG-04`).
  - Onboard pilot clinic Cryptographic Stamp Identifier (CSID) on the ZATCA Fatoora Portal; complete sandbox compliance clearance (`LB-REG-01`).
  - Execute Council of Health Insurance (CHI) Nphies portal onboarding and compliance test bundle certification (`LB-REG-01`).
  - Register with Saudi MoH Wasfaty e-prescribing gateway (`LB-REG-01`).
  - Verify physical pilot healthcare facility active MOH Private Health Institution License (M/40) and execute bilateral Saudi PDPL Data Processing Agreement (DPA) (`LB-REG-03`).
- **Addressed Blockers:** `LB-REG-01` (ZATCA/Nphies/Wasfaty), `LB-REG-03` (Facility MOH License), `LB-REG-04` (SFDA SaMD Submission).

### Step 11.7: Final Cutover Governance, Operational Readiness Verification & Live Clinical Launch
- **Objective:** Final independent audit of all 20 cleared launch blockers and controlled clinical cutover.
- **Key Activities:**
  - Final dual-signoff audit of all 20 closed blockers in `docs/phase-11-launch-readiness-register.md`.
  - Connect live PagerDuty on-call escalation schedules and verify test incident delivery (`LB-OBS-01`).
  - Connect OpenTelemetry collectors to Cloud Logging and Cloud Monitoring sinks (`LB-OBS-02`).
  - Apply GCS Bucket Lock retention policy in COMPLIANCE mode ($\ge 10$ years) (`LB-INF-02`).
  - Final Go/No-Go decision meeting convened with Executive Sponsor, Medical Director, CISO, and Legal Counsel.
  - Controlled production DNS cutover and initial pilot patient registration.
- **Addressed Blockers:** `LB-OBS-01` (PagerDuty), `LB-OBS-02` (Cloud Logging), `LB-INF-02` (GCS Bucket Lock).

---

## 3. Governance Boundaries & Safe Execution Policy
1. No step in Phase 11 may execute until its preceding step has passed its formal acceptance gate and been documented in Git.
2. Step 11.1 authorization does NOT authorize cloud provisioning. Step 11.2 requires separate corporate authorization.
3. Live patient data is strictly prohibited throughout Steps 11.1 to 11.6; only synthetic clinical fixtures may be used in staging environments.
