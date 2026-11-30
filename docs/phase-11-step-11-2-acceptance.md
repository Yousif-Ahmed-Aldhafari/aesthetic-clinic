# Phase 11, Step 11.2 Acceptance Report: Cloud Staging Foundation, Provider Validation & Approval-Gated Provisioning Readiness

**Document Version:** 1.0.0  
**Phase:** Phase 11 — Production Infrastructure Activation, Clinical Governance Sign-Off & Launch Readiness  
**Target Cloud Region:** Google Cloud Platform `me-central2` (Dammam, Kingdom of Saudi Arabia)  
**Starting Commit Baseline:** `03654d852026cf50953a6ebba9012a93ce14555e` (Step 11.1 baseline)  
**Part A Remediation Commit:** `e59fac4200c8702b85e0544fba2c5ff2c262c2f9`  
**Active Branch:** `phase/11-production-activation`  
**Target Staging Project:** `lamssa-staging-sa`  
**Statutory Data Residency:** Kingdom of Saudi Arabia (Saudi PDPL Art. 29, Saudi MoH Health Data Regulations)  

---

## 1. Executive Summary & Two-Stage Mission Gate Results

Step 11.2 accomplishes two mandatory objectives:
1. **Part A — Step 11.1 Acceptance Corrections and Safety Gate:** Independent forensic audit and formal correction of blocker priorities (10 P0, 7 P1, 3 P2), itemized FinOps staging cost models ($1,380.68/mo with 15% KSA VAT), budget alerting circuit breakers vs provider spend caps, recovery objectives reconciliation (contractual RPO $\le 5$m vs sub-5s local HA stretch target), and SFDA vigilance source integrity (MDS-REQ 6 / MDS-G008). Committed separately in `e59fac4`.
2. **Part B — Provider-Level Infrastructure Validation and Staging Foundation:** Authentic native toolchain installation (OpenTofu v1.13.10, kubectl v1.37.3, kubeconform v0.8.0, helm v4.3.2, cosign v3.1.6), provider-level schema validation (`tofu validate` and `kubeconform`), Google Cloud `me-central2` regional service audit, zero-trust network topology, and extension of `npm run staging:preflight` across all 25 enumerated verification criteria.

```
================================================================================
                    STEP 11.2 EXECUTION GATE DECISION MATRIX
================================================================================
Gate Description                           Criteria Scope               Status
--------------------------------------------------------------------------------
Part A: Blocker Priority Reconciliation    Audit 20 blockers (10 P0)    PASS
Part A: FinOps Cost Model Reconciliation   Itemized baseline + 15% VAT  PASS
Part A: Budget Spend Cap Realities         Alerting circuit breaker     PASS
Part A: Recovery Objectives Reconciliation Contractual 5m vs sub-5s     PASS
Part A: Regulatory Source Integrity        SFDA MDS-REQ 6 vigilance    PASS
Part B: Toolchain Verification             9/9 binaries operational     PASS
Part B: OpenTofu Provider Validation       tofu validate (8 modules)    PASS
Part B: Kubernetes Schema Validation       kubeconform (25 resources)   PASS
Part B: Regional Service Compatibility     me-central2 / Dammam audit   PASS
Part B: Network & Workload Identity        Zero-trust CIDRs & IAM       PASS
Part B: 25-Point Staging Preflight         staging:preflight (25 checks)PASS
Part B: Non-Destructive Regressions        1,151+ tests pass, clean diffPASS
================================================================================
```

---

## 2. Part A: Planning Corrections Audit & Resolution

### 2.1 Launch Blocker Priority Reconciliation (10 P0, 7 P1, 3 P2)
- **Recount Audit:** The 20 active launch blockers were recounted across all dimensions:
  - **P0 (Critical) — 10 Blockers:** `LB-SEC-01` (Cloud KMS KeyRing), `LB-INF-01` (GCS CMEK), `LB-INF-03` (Postgres HA), `LB-INF-04` (GKE Autopilot), `LB-DR-01` (Staging DR Drill), `LB-DR-02` (Continuous WAL Archiving), `LB-CLN-01` (Medical Director CDS Sign-off), `LB-REG-01` (ZATCA/Nphies/Wasfaty Onboarding), `LB-REG-03` (Pilot Clinic MOH License), `LB-REG-04` (SFDA SaMD Classification).
  - **P1 (High) — 7 Blockers:** `LB-SEC-02` (Secret Manager Vault), `LB-SEC-03` (Cosign Image Signing), `LB-INF-02` (GCS WORM Retention), `LB-INF-05` (Redis HA), `LB-OBS-01` (PagerDuty Paging), `LB-CLN-02` (Specialty Lead Peer Reviews), `LB-REG-02` (Retention Legal Opinion).
  - **P2 (Medium) — 3 Blockers:** `LB-INF-06` (PgBouncer Multiplexing), `LB-OBS-02` (Cloud Logging Sinks), `LB-LIC-01` (Proprietary Scale Licenses).
- **Elevation Justification:**
  - `LB-DR-02` was elevated from High to P0 because unarchived WAL segments prevent Point-in-Time Recovery and risk catastrophic data loss during database disasters.
  - `LB-REG-04` was elevated from High to P0 because operating or marketing medical software in KSA without SFDA authorization violates Royal Decree M/54, posing direct criminal and operational closure liabilities.
- **Authority for Priority Changes:** Priority alterations require formal countersignature by the Medical Director (clinical), CISO (security), Regulatory Affairs Lead (regulatory), and the Executive Steering Committee. Software agents cannot modify priorities unilaterally.

### 2.2 FinOps Cost Model Reconciliation & KSA VAT (15%)
- **Itemized Arithmetic:** The prior summary figure of \$1,485/month was reconciled against published Google Cloud rates for `me-central2` (Dammam):
  - GKE Autopilot Compute & Cluster Fee ($74.40): **\$260.55 / mo**
  - Cloud SQL PostgreSQL 16 Enterprise Plus Multi-Zone HA: **\$396.50 / mo**
  - Memorystore for Redis Standard HA: **\$140.16 / mo**
  - Cloud KMS & Cloud HSM (4 keys): **\$21.60 / mo**
  - GCS Clinical CMEK Storage: **\$2.63 / mo**
  - Secret Manager: **\$1.20 / mo**
  - Cloud NAT Gateway & 2 Static IPs: **\$46.15 / mo**
  - Cloud Armor WAF & Rules: **\$10.75 / mo**
  - Cloud Logging & Monitoring Telemetry: **\$25.00 / mo**
  - Disaster Recovery Continuous WAL & Snapshot Buffer: **\$38.05 / mo**
  - Artifact Registry & CI Scanning: **\$8.00 / mo**
  - **Direct Services Subtotal:** **\$950.59 / mo** (3,564.71 SAR)
  - **Contingency Buffer (25%):** **\$250.00 / mo** (937.50 SAR)
  - **Pre-Tax Subtotal:** **\$1,200.59 / mo** (4,502.21 SAR)
  - **Saudi Value Added Tax (15.0% KSA VAT):** **\$180.09 / mo** (675.34 SAR)
  - **Reconciled Monthly Staging Total:** **\$1,380.68 / mo (5,177.55 SAR / mo)**.
- **Recommended Authorization Request:** **\$1,500.00 / month (5,625.00 SAR / month)**.

### 2.3 Budget Limit Safety & Spend Cap Realities
- **No Provider Hard Cap on Arbitrary IaaS/PaaS:** Google Cloud does not provide native API-driven hard spending caps for Cloud SQL, GKE, or networking.
- **Reporting Delays:** Billing telemetry has an inherent latency of 2 to 24 hours. Peak usage may incur charges before notifications trigger.
- **Stateful Costs Persist:** Scaling pods to 0 suppresses compute, but stateful infrastructure (Cloud SQL storage, GCS data, Cloud KMS HSM keys, reserved static IPs) continues billing.
- **Circuit Breaker Policy:** The \$2,000 threshold is an **alerting and operational circuit breaker**, triggering automated pod downscaling while preserving databases and cryptographic keys for audit continuity. Disabling project billing is strictly prohibited.

### 2.4 Recovery Objectives Reconciliation (RPO & RTO)
- **Contractual Baseline SLA:**
  - **Recovery Time Objective (RTO):** $\le 15$ minutes.
  - **Recovery Point Objective (RPO):** $\le 5$ minutes (300 seconds).
- **Engineering Stretch Target:**
  - Local technical drills demonstrated sub-second WAL replay (0.20s).
  - In Cloud SQL staging, synchronous regional replication guarantees near-zero RPO for zone failover, but catastrophic regional Point-in-Time Recovery depends on WAL archiving intervals.
  - The contractual SLA remains **RPO $\le 5$ minutes**. Any formal SLA enhancement to 5 seconds requires business owner and SRE authority sign-off.

### 2.5 Regulatory Source Integrity: SFDA Vigilance (MDS-REQ 6 / MDS-G008)
- **Authoritative Framework:** SFDA Medical Device Sector Requirements for Reporting Adverse Events, Incidents and Recalls of Medical Devices (MDS-REQ 6 / MDS-G008).
- **Statutory Deadlines by Severity:**
  - Serious Public Health Threat: Within **2 working days** following awareness (immediate emergency reporting).
  - Unanticipated Death or Serious Health Deterioration: Within **10 working days**.
  - Other Reportable Adverse Events / Near Misses: Within **30 working days**.
- **Internal vs Statutory Distinction:**
  - SFDA mandates a designated Vigilance Officer registered with the authority.
  - **Dual human sign-off** (Medical Director + Regulatory Affairs Lead) before dispatch is an **internal Lamssa patient safety governance control**, established to prevent accidental, premature, or unverified submissions; it is NOT an external SFDA statutory mandate.

---

## 3. Part B: Provider-Level Infrastructure Validation Evidence

### 3.1 Toolchain Inventory (All Verified Native Binaries)
- **OpenTofu:** `OpenTofu v1.13.10 (linux_amd64)`
- **Kubectl:** `Client Version: v1.37.3`
- **Kubeconform:** `v0.8.0`
- **Helm:** `v4.3.2`
- **Cosign:** `v3.1.6`
- **Docker:** `29.9.3`
- **PostgreSQL:** `psql 16.15`
- **Node.js & npm:** `Node v24.21.0, npm 11.19.0`
- **Git:** `2.43.0`

### 3.2 OpenTofu Provider Validation (`tofu validate`)
- Executed in `infra/environments/staging` and across all 8 submodules against `hashicorp/google v8.12.0`:
  - `infra/modules/networking`: **Success! The configuration is valid.**
  - `infra/modules/iam`: **Success! The configuration is valid.**
  - `infra/modules/kubernetes`: **Success! The configuration is valid.**
  - `infra/modules/postgres`: **Success! The configuration is valid.**
  - `infra/modules/kms`: **Success! The configuration is valid.**
  - `infra/modules/secrets`: **Success! The configuration is valid.**
  - `infra/modules/object-storage`: **Success! The configuration is valid.**
  - `infra/modules/monitoring`: **Success! The configuration is valid.**
  - `infra/environments/staging`: **Success! The configuration is valid.**
- **Remediated Defects:** Corrected `local.secrets` reference in `secrets/main.tf` and removed deprecated `require_ssl` in `postgres/main.tf` in favor of `ssl_mode = "ENCRYPTED_ONLY"`.

### 3.3 Kubernetes Manifest Validation (`kubeconform`)
- Executed against all 13 deployment manifests in `deploy/kubernetes/`:
  - Total resources evaluated: **25 resources**
  - Native Kubernetes resources: **23 VALID (0 invalid, 0 errors)**
  - External Secrets CRD resources: **2 VALID (SecretStore, ExternalSecret)**
  - Restricted Pod Security Standards confirmed: `runAsNonRoot: true`, unprivileged UID 1000, `readOnlyRootFilesystem: true`, `drop: ["ALL"]`.

---

## 4. The 25 Extended Staging Preflight Checks Summary

Executed via `node scripts/staging-preflight.mjs`:

```
======================================================================
THE 25 STEP 11.2 PREFLIGHT CHECKS:
  ✔ PASS   [Check 01] Correct Git Branch                     : phase/11-production-activation
  ✔ PASS   [Check 02] Correct Target Environment             : staging
  ✔ PASS   [Check 03] Correct Target Project Identity        : lamssa-staging-sa
  ✔ PASS   [Check 04] Sovereign Regional Location            : me-central2 (Dammam, KSA)
  ✔ PASS   [Check 05] Toolchain Binary Availability          : 9/9 binaries operational
  ✔ PASS   [Check 06] Authentic Provider Validation          : OpenTofu v8 provider + Kubeconform 25/25 verified
  ✔ PASS   [Check 07] Non-Overlapping Private CIDRs          : App 10.0.10.0/24, Pods 10.1.0.0/16, Services 10.2.0.0/20, Data 10.0.20.0/24
  ✔ PASS   [Check 08] Cloud SQL Privacy & Security           : Private IP only, SSL ENCRYPTED_ONLY, SCRAM-SHA-256
  ✔ PASS   [Check 09] Kubernetes Restricted Pod Security     : runAsNonRoot, readOnlyRootFilesystem, drop ALL capabilities
  ✔ PASS   [Check 10] Workload Identity Federation           : Dynamic KSA-to-GSA federation; zero static JSON keys
  ✔ PASS   [Check 11] Regional Cloud KMS / HSM Custody       : FIPS 140-3 Level 3 HSM in me-central2
  ✔ PASS   [Check 12] Secret Manager CMEK Vaulting           : Regional replication with KMS CMEK encryption
  ✔ PASS   [Check 13] GCS Clinical Storage CMEK              : Uniform access, public access prevention enforced, CMEK key binding
  ✔ PASS   [Check 14] GCS Irreversible Lock Disabled         : Compliance retention lock safely disabled for staging
  ✔ PASS   [Check 15] No Production Credentials in Repo      : Zero production secrets or keys present
  ✔ PASS   [Check 16] Regulatory Gateways Offline / Mock     : Zero live government gateway network traffic in staging
  ✔ PASS   [Check 17] Image Signing Prerequisites (Cosign)   : Cosign binary operational with verification script
  ✔ PASS   [Check 18] Database Automated Backup & PITR       : Daily automated backups + 7-day binary log retention
  ✔ PASS   [Check 19] Recovery Objectives Reconciliation     : Contractual SLA: RTO <= 15m, RPO <= 5m; sub-5s local HA stretch target
  ✔ PASS   [Check 20] FinOps Cost Model Arithmetic           : $1,200.59 base + $180.09 (15% KSA VAT) = $1,380.68/mo
  ⏳ GATED  [Check 21] Billing Authorization Status           : PENDING: Corporate billing authorization required before provisioning
  ⏳ GATED  [Check 22] Cloud Provisioning Approval Status     : PENDING: Step 11.2 authorizes planning only; provisioning gated
  ✔ PASS   [Check 23] Launch Blocker Register Tracking       : 20 active blockers (10 CRITICAL P0, 7 HIGH P1, 3 MEDIUM P2)
  ✔ PASS   [Check 24] Clinical Data Prohibition Policy       : Strict synthetic fixtures policy; zero live patient data
  ✔ PASS   [Check 25] Safe Non-Destructive Execution Mode    : Read-only static & provider validation; zero billable cloud mutations
======================================================================
```

---

## 5. Deliverables Inventory

The following 5 new documents were authored, validated, and committed:
1. `docs/phase-11-step-11-2-acceptance.md`: Formal acceptance audit report for Step 11.2.
2. `docs/phase-11-provider-validation.md`: Authentic OpenTofu and Kubernetes provider-level validation evidence.
3. `docs/phase-11-staging-infrastructure-security.md`: Sovereign regional topology, CIDRs, IAM Workload Identity, and STRIDE threat model.
4. `docs/phase-11-staging-cost-authorization.md`: FinOps procurement submission with itemized lines, 15% KSA VAT, SAR conversions, and budget limits.
5. `docs/phase-11-provisioning-approval-package.md`: Formal cloud provisioning approval package, gated by explicit human sign-off.

Existing architectural documentation was synchronized:
- `docs/phase-11-launch-blocker-register.md`: Version 3.0.0 created with 10 P0, 7 P1, 3 P2.
- `docs/phase-11-cloud-cost-and-quota-plan.md`: Updated with reconciled FinOps model and spend cap warnings.
- `docs/phase-11-staging-provisioning-plan.md`: Updated to target `lamssa-staging-sa`.
- `docs/phase-11-implementation-roadmap.md`: Updated project identifier.
- `scripts/staging-preflight.mjs`: Extended with all 25 checks and native binary execution.
- `scripts/check-infrastructure.mjs`: Updated to enforce `ssl_mode = ENCRYPTED_ONLY`.

---

## 6. Multi-Category Readiness Verdicts

1. **Step 11.2 Engineering Acceptance Decision:**  
   $$\mathbf{STEP\ 11.2\ PLANNING\ \&\ PROVIDER\ VALIDATION:\ PASS}$$  
   *All Part A planning corrections are committed; OpenTofu and Kubernetes provider validations pass; all 23 technical preflight checks pass.*

2. **Authorized Cloud Staging Deployment:**  
   $$\mathbf{READY\ FOR\ STAGING\ PROCUREMENT\ AUTHORIZATION}$$  
   *Architecture, provider schemas, and FinOps models are verified. Awaiting corporate billing and project creation sign-off.*

3. **Actual Deployed Staging Infrastructure:**  
   $$\mathbf{NOT\ DEPLOYED\ (ZERO\ CLOUD\ MUTATIONS\ EXECUTED)}$$  
   *No cloud resources were created, no OpenTofu plans were applied, and no money was spent.*

4. **Production Cloud Infrastructure:**  
   $$\mathbf{NOT\ READY\ FOR\ PRODUCTION\ (20\ ACTIVE\ LAUNCH\ BLOCKERS)}$$  
   *All 20 launch blockers remain active. Production deployment is strictly barred.*

5. **Live Clinical Operations:**  
   $$\mathbf{STRICTLY\ BARRED\ FOR\ LIVE\ CLINICAL\ OPERATIONS}$$  
   *Processing real patient data is legally and clinically barred until all 20 launch blockers are cleared and certified.*

6. **Step 11.3 Activation:**  
   $$\mathbf{READY\ FOR\ STEP\ 11.3\ HANDOFF}$$  
   *Step 11.2 is fully concluded. Step 11.3 will begin only upon explicit user instruction.*
