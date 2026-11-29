# Lamssa Phase 11: Launch Blocker Prioritization & Resolution Roadmap

**Document Version:** 1.0.0  
**Phase:** Phase 11 — Production Infrastructure Activation, Clinical Governance Sign-Off & Launch Readiness  
**Target Cloud Region:** Google Cloud Platform `me-central2` (Dammam, Kingdom of Saudi Arabia)  
**Baseline Git Commit:** `3081976c649621dbfc572ed51ba9e96c8aaeeb64` (branch `phase/11-production-activation`)  
**Regulatory Baseline:** SFDA MDS-G023, MDS-G027, MDS-G008; Saudi PDPL (Royal Decree M/19); ZATCA Phase 2; Nphies FHIR R4; Wasfaty; IEC 62304:2006/AMD1:2015; ISO 14971:2019  

---

## 1. Executive Summary & Governance Charter

This document provides the definitive prioritization, risk classification, and multi-wave resolution plan for all **20 active launch blockers** identified across the Lamssa healthcare platform.

### Core Governance Principles
1. **Strict Non-Circumvention:** Local code integration into `main` does NOT constitute authorization for live clinical operations or external gateway communication.
2. **Dual Sign-Off Mandate:** Every launch blocker requires independently verifiable technical evidence counter-signed by both the Assigned Technical Owner and the Designated Approval Authority.
3. **No Phantom Progress:** Passing local simulations, mock adapters, or unit tests does not close external regulatory, legal, or clinical certification blockers.
4. **Synthetic Data Policy:** All pre-launch cloud qualification, load testing, and staging disaster recovery drills must strictly utilize synthetic clinical data fixtures. Live patient data is strictly prohibited prior to final Step 11.7 authorization.

---

## 2. Priority Classification Schema & Governance Authority

| Priority Level | Definition | Impact on Launch | Blocker Count | Approval Authority for Priority Alteration |
| :---: | :--- | :--- | :---: | :--- |
| **P0 (Critical)** | Core cryptographic custody, sovereign data residency, medical safety clearance, statutory healthcare license, unrecoverable disaster vulnerability, or legal marketing authorization. | Absolute Launch Blocker. Cloud staging provisioning or live clinical operation cannot proceed without clearance. | **10** | CISO, Medical Director, Regulatory Affairs Lead, and Executive Steering Committee |
| **P1 (High)** | Enterprise multi-pod scalability, automated supply chain signing, continuous WAL resilience, operational paging observability, or clinical specialty workflow ratification. | Major Blocker. Staging qualification may proceed under controlled monitoring, but production cutover is barred. | **7** | Domain Leads (DevSecOps Lead, SRE Lead, Specialty Leads, Legal Counsel) |
| **P2 (Medium)** | Operational connection multiplexing efficiency, centralized log analytics sinks, or optional psychometric assessment questionnaires. | Launch Blocker unless formally mitigated, administratively disabled, or accepted by governance waiver. | **3** | DBA, DevSecOps Lead, Commercial Operations Lead |

> [!IMPORTANT]
> **Priority Reconciliation Audit:**
> The authoritative blocker inventory contains exactly **10 P0 (Critical), 7 P1 (High), and 3 P2 (Medium)** blockers (Total: 20 blockers).
> In Phase 10 baseline drafts, `LB-DR-02` (continuous WAL archiving) and `LB-REG-04` (SFDA SaMD classification & technical filing) were originally classified as "HIGH". During Step 11.1 risk analysis, they were properly elevated to **P0 (Critical)** because:
> 1. Failure of continuous WAL archiving directly invalidates database point-in-time recovery and risks unrecoverable data loss in production.
> 2. Operating or marketing an unclassified, unauthorized SaMD in the Kingdom of Saudi Arabia violates Royal Decree M/54 (SFDA Medical Devices Law), presenting immediate criminal and regulatory closure risk.
> Priority alterations cannot be made unilaterally by software agents or individual engineers; changes require formal written authorization from the designated Approval Authorities listed above.

---

## 3. Detailed 14-Dimension Profile for All 20 Launch Blockers

```
Dimensions Profiled:
1. Blocker ID | 2. Title | 3. Domain | 4. Priority | 5. Description | 6. Risk Impact | 
7. Statutory Reference | 8. Action Required | 9. Responsible Owner | 10. Clearance Criteria | 
11. Prerequisites | 12. Resolution Wave & Step | 13. Estimated Lead Time | 14. Current Baseline
```

### 3.1 Security Domain (SEC)

#### LB-SEC-01: Production Cloud KMS / Cloud HSM KeyRing Provisioning in me-central2
- **Blocker ID:** `LB-SEC-01`
- **Title:** Sovereign Hardware Security Module (HSM) Cryptographic Key Custody
- **Domain:** Security
- **Priority:** **P0 (Critical)**
- **Description:** Cloud KMS / Cloud HSM KeyRing has not been provisioned in GCP region `me-central2` (Dammam). Local development and tests utilize mock KMS providers and software master keys.
- **Risk Impact:** In-memory or software-based master cryptographic keys present catastrophic risk of credential theft, data compromise, and violation of statutory cryptographic isolation.
- **Statutory Reference:** FIPS 140-3 Level 3 mandate; Saudi Personal Data Protection Law (PDPL) Art. 15; NCA ECC-1:2018 Cryptography Controls.
- **Action Required:** Apply OpenTofu module `infra/modules/kms` to provision KeyRing `lamssa-keyring-me2` with CMEK keys for Cloud SQL, GCS, and envelope encryption. Configure Workload Identity access.
- **Responsible Owner:** Platform Security Lead / Cloud Security Architect
- **Clearance Criteria:** OpenTofu state output confirming active KeyRing in `me-central2`, successful encrypt/decrypt test via `GoogleCloudKmsProvider`, zero local fallback key in production configuration.
- **Prerequisites:** Corporate GCP staging project creation and IAM authorization.
- **Resolution Wave & Step:** Wave 1 (Step 11.3)
- **Estimated Lead Time:** 1–2 business days
- **Current Baseline:** `GoogleCloudKmsProvider` fully implemented with CRC32C verification; 28 unit/integration tests passing locally.

#### LB-SEC-02: Secrets Injected via Local Files Rather than Dynamic Cloud Vault
- **Blocker ID:** `LB-SEC-02`
- **Title:** Dynamic Secret Management & Cloud Vault Integration
- **Domain:** Security
- **Priority:** **P1 (High)**
- **Description:** Application runtime configurations currently rely on static `.env` environment files rather than centralized, rotated secrets from a sovereign cloud vault.
- **Risk Impact:** Risk of accidental credential leakage in container images, source control, or local filesystems; inability to perform automated credential rotation.
- **Statutory Reference:** CIS Google Cloud Foundations Benchmark v1.3; ISO 27001:2022 A.8.24 (Use of Cryptography).
- **Action Required:** Deploy Google Secret Manager secrets in `me-central2`; bind application service accounts via Workload Identity to fetch secrets dynamically at runtime without disk persistence.
- **Responsible Owner:** DevSecOps Lead
- **Clearance Criteria:** Secret Manager audit log demonstrating automated runtime retrieval by application pods; zero plain-text secrets in Kubernetes ConfigMaps or image layers.
- **Prerequisites:** GCP project provisioning; Workload Identity enabled on GKE cluster.
- **Resolution Wave & Step:** Wave 1 (Step 11.3)
- **Estimated Lead Time:** 2 business days
- **Current Baseline:** `GoogleSecretManagerVaultProvider` implemented with in-memory TTL caching and graceful fallback.

#### LB-SEC-03: Container Image Supply Chain Signing via Cloud KMS & Cosign
- **Blocker ID:** `LB-SEC-03`
- **Title:** Cryptographic Image Signature Verification (SLSA Level 3)
- **Domain:** Security
- **Priority:** **P1 (High)**
- **Description:** Container images are currently built locally or in CI without hardware-backed cryptographic signing. Cosign keys are stored in software rather than Cloud KMS.
- **Risk Impact:** Vulnerability to supply chain tampering, unauthorized container modification, or deployment of unverified application binaries to staging/production clusters.
- **Statutory Reference:** Supply Chain Levels for Software Artifacts (SLSA) Level 3; NCA CSCC-1:2019 (Software Security).
- **Action Required:** Provision asymmetric Cloud KMS key for Sigstore/Cosign signing; integrate automated signing into the CI pipeline; enforce GKE Binary Authorization or admission webhook verification.
- **Responsible Owner:** DevSecOps Lead / Release Engineer
- **Clearance Criteria:** Container images signed in GCP Artifact Registry with KMS-backed Cosign; admission policy rejecting unsigned container images.
- **Prerequisites:** Cloud KMS KeyRing provisioned (`LB-SEC-01`); CI pipeline runner configured.
- **Resolution Wave & Step:** Wave 4 (Step 11.3 / 11.6)
- **Estimated Lead Time:** 3 business days
- **Current Baseline:** `verify-image-signature.mjs` and GitHub Actions release workflows operational locally.

---

### 3.2 Infrastructure Domain (INF)

#### LB-INF-01: Production Google Cloud Storage CMEK Bucket Unprovisioned
- **Blocker ID:** `LB-INF-01`
- **Title:** Sovereign Clinical Document Storage with CMEK Encryption
- **Domain:** Infrastructure
- **Priority:** **P0 (Critical)**
- **Description:** Object storage for clinical documents, medical photography, and laboratory reports has not been provisioned in Google Cloud `me-central2`. Local tests use local disk or mock storage.
- **Risk Impact:** Potential cross-border data transfer violation; failure to meet statutory data residency and encryption mandates.
- **Statutory Reference:** Saudi MoH Health Data Residency Guidelines; Saudi PDPL Art. 29 (Data Transfer Outside the Kingdom).
- **Action Required:** Apply OpenTofu module `infra/modules/gcs` to provision regional bucket `lamssa-clinical-assets-staging-me2` in `me-central2` with Uniform Bucket-Level Access and CMEK.
- **Responsible Owner:** Cloud Infrastructure Architect
- **Clearance Criteria:** Terraform output confirming bucket location `me-central2`, CMEK key binding, public access prevention enabled, and multi-tenant prefix isolation verified.
- **Prerequisites:** GCP project and Cloud KMS key provisioned (`LB-SEC-01`).
- **Resolution Wave & Step:** Wave 1 (Step 11.3)
- **Estimated Lead Time:** 1 business day
- **Current Baseline:** `GoogleCloudStorageAssetStore` fully implemented with streaming encryption and SHA-256 verification.

#### LB-INF-02: GCS Bucket Lock (WORM Retention Policy) Inactive
- **Blocker ID:** `LB-INF-02`
- **Title:** Write-Once-Read-Many (WORM) Legal Retention for Audit and Clinical Archives
- **Domain:** Infrastructure
- **Priority:** **P1 (High)**
- **Description:** Audit archive and legal hold object storage lacks an immutable GCS Bucket Lock retention policy in COMPLIANCE mode.
- **Risk Impact:** Premature deletion or malicious tampering of audit trails and patient records, risking severe statutory penalties under Saudi healthcare law.
- **Statutory Reference:** Saudi MoH Medical Records Retention Directive; Saudi PDPL Art. 24; Saudi Evidence Law (Royal Decree M/43).
- **Action Required:** Configure and lock GCS bucket retention policy on the audit/archive bucket with a retention period of $\ge 10$ years in COMPLIANCE mode.
- **Responsible Owner:** Platform Security Lead / Legal Counsel
- **Clearance Criteria:** GCP Storage API response verifying locked retention policy in COMPLIANCE mode; simulated deletion attempts returning HTTP 403 RetentionPolicyViolation.
- **Prerequisites:** Audit storage bucket provisioned; legal retention opinion issued (`LB-REG-02`).
- **Resolution Wave & Step:** Wave 2 / Wave 4 (Step 11.7)
- **Estimated Lead Time:** 2 business days
- **Current Baseline:** Migration 047 `AuditRetentionPolicy` and legal hold engine operational in PostgreSQL.

#### LB-INF-03: Cloud SQL PostgreSQL Multi-Zone High Availability Unprovisioned
- **Blocker ID:** `LB-INF-03`
- **Title:** Enterprise Database Multi-Zone High Availability & Automated Failover
- **Domain:** Infrastructure
- **Priority:** **P0 (Critical)**
- **Description:** Database runs on a single local PostgreSQL 16 instance without regional high availability, automated multi-zone replication, or synchronous standby failover.
- **Risk Impact:** Single point of failure; loss of clinical service availability during primary zone outage; potential data loss violating RPO $\le 5$s SLA.
- **Statutory Reference:** Saudi Essential Cybersecurity Controls (ECC-1:2018) Resiliency Mandates; ISO 22301:2019 (Business Continuity).
- **Action Required:** Apply OpenTofu module `infra/modules/postgres` to provision Cloud SQL PostgreSQL 16 Enterprise Plus in `me-central2` with Multi-Zone HA, Private IP, and CMEK storage.
- **Responsible Owner:** PostgreSQL Security Architect / Database Administrator
- **Clearance Criteria:** Cloud SQL console/API showing Primary in `me-central2-a` and Standby in `me-central2-b`; automated failover drill executed with zero data loss and failover duration $< 60$s.
- **Prerequisites:** VPC private services access established in GCP staging project.
- **Resolution Wave & Step:** Wave 1 (Step 11.2 / 11.4)
- **Estimated Lead Time:** 2 business days
- **Current Baseline:** 48 migrations and 182 FORCED RLS tables verified locally; Cloud SQL Terraform configuration modeled.

#### LB-INF-04: GKE Autopilot Sovereign Cluster Unprovisioned in me-central2
- **Blocker ID:** `LB-INF-04`
- **Title:** Hardened Managed Kubernetes Cluster in me-central2
- **Domain:** Infrastructure
- **Priority:** **P0 (Critical)**
- **Description:** Application microservices run locally on bare-metal Node.js without sovereign Kubernetes orchestration, network isolation, or automated scaling.
- **Risk Impact:** Lack of resilient workload scheduling, zero container isolation, inability to enforce Pod Security Standards, vulnerability to localized host failure.
- **Statutory Reference:** NCA ECC-1:2018 Infrastructure Security; Saudi PDPL Data Localization Mandate.
- **Action Required:** Apply OpenTofu module `infra/modules/gke` to provision GKE Autopilot cluster in `me-central2` with private nodes, Datapath V2 (Cilium), and Restricted Pod Security Standards.
- **Responsible Owner:** Principal Cloud Infrastructure Architect
- **Clearance Criteria:** Running GKE Autopilot cluster in `me-central2`; Datapath V2 network policies active; all pods passing Restricted Pod Security admission checks.
- **Prerequisites:** Sovereign VPC and subnets provisioned.
- **Resolution Wave & Step:** Wave 1 (Step 11.2)
- **Estimated Lead Time:** 2 business days
- **Current Baseline:** 12 production Kubernetes manifests in `deploy/kubernetes/`; policy validator passing 10/10 checks.

#### LB-INF-05: Memorystore Redis HA Cluster Unprovisioned
- **Blocker ID:** `LB-INF-05`
- **Title:** Distributed Session Cache & Real-Time Sync Cluster
- **Domain:** Infrastructure
- **Priority:** **P1 (High)**
- **Description:** Distributed caching and WebSocket event routing currently rely on local single-node Redis or fallback in-memory PostgreSQL structures.
- **Risk Impact:** Cache stampedes, session state loss during container restarts, degraded multi-pod API performance.
- **Statutory Reference:** Healthcare High Availability Architecture Guidelines; SLA 99.95% Availability.
- **Action Required:** Apply OpenTofu module `infra/modules/redis` to provision Google Cloud Memorystore for Redis in `me-central2` with multi-zone read replica and in-transit TLS.
- **Responsible Owner:** Distributed Systems Engineer
- **Clearance Criteria:** Memorystore Redis instance active; AUTH and in-transit encryption enabled; application session failover verified across simulated node restart.
- **Prerequisites:** VPC Private Services Access connection configured.
- **Resolution Wave & Step:** Wave 2 (Step 11.4)
- **Estimated Lead Time:** 1 business day
- **Current Baseline:** `DistributedSessionCacheService` implemented with fail-closed PostgreSQL fallback.

#### LB-INF-06: Standalone PgBouncer Multiplexing Daemon Unprovisioned
- **Blocker ID:** `LB-INF-06`
- **Title:** PostgreSQL Connection Multiplexing & Connection Spike Defense
- **Domain:** Infrastructure
- **Priority:** **P2 (Medium)**
- **Description:** NestJS API pods connect directly to PostgreSQL via `pg.Pool` rather than through a dedicated transaction-mode connection pooler.
- **Risk Impact:** PostgreSQL connection exhaustion during high-concurrency clinical traffic or batch synchronization events, leading to database starvation.
- **Statutory Reference:** Database Engineering Best Practices; Performance & Scalability Standard ISO/IEC 25010.
- **Action Required:** Deploy PgBouncer sidecar or standalone deployment in GKE in transaction mode with parameter status monitoring (`server_reset_query`).
- **Responsible Owner:** Database Administrator
- **Clearance Criteria:** GKE PgBouncer deployment active; transaction pooling verified under 500 concurrent synthetic requests with zero connection dropouts.
- **Prerequisites:** GKE cluster and Cloud SQL instance provisioned.
- **Resolution Wave & Step:** Wave 2 (Step 11.4)
- **Estimated Lead Time:** 2 business days
- **Current Baseline:** Connection multiplexing and GUC safety verified locally over `pg.Pool` (15/15 tests passing).

---

### 3.3 Observability Domain (OBS)

#### LB-OBS-01: External Alerting Webhooks Not Connected to Live Paging Service
- **Blocker ID:** `LB-OBS-01`
- **Title:** Production SRE Incident Alerting & On-Call Escalation
- **Domain:** Observability
- **Priority:** **P1 (High)**
- **Description:** Alert delivery engine utilizes local transactional outbox tables and mock HTTP adapters without active integration to PagerDuty or Opsgenie.
- **Risk Impact:** Mean Time to Detect (MTTD) and Mean Time to Respond (MTTR) exceed safe clinical boundaries during out-of-hours production outages.
- **Statutory Reference:** SRE Incident Management Framework; ISO 27001:2022 A.8.16 (Monitoring Activities).
- **Action Required:** Configure live PagerDuty/Opsgenie integration service keys; establish escalation policies for P0/P1 clinical safety alerts; verify end-to-end incident triggering and escalation.
- **Responsible Owner:** Site Reliability Engineering Lead
- **Clearance Criteria:** Successful test incident triggered, routed to on-call mobile client, acknowledged, and resolved via webhook callback.
- **Prerequisites:** Staging application deployment active.
- **Resolution Wave & Step:** Wave 2 / Wave 4 (Step 11.7)
- **Estimated Lead Time:** 1 business day
- **Current Baseline:** Transactional outbox with `SKIP LOCKED` lease and HMAC webhook signing verified locally.

#### LB-OBS-02: Centralized Cloud Logging & Monitoring Sinks Inactive
- **Blocker ID:** `LB-OBS-02`
- **Title:** Centralized Audit Telemetry & PHI-Sanitized Cloud Logging Sinks
- **Domain:** Observability
- **Priority:** **P2 (Medium)**
- **Description:** Structured logs are currently emitted to stdout/stderr locally without streaming export to centralized Cloud Logging, BigQuery, or SIEM analytics sinks.
- **Risk Impact:** Inability to perform centralized forensic investigation across microservice pods; risk of log loss during ephemeral pod eviction.
- **Statutory Reference:** Saudi PDPL Art. 34; NCA ECC-1:2018 Event Logging and Monitoring Controls.
- **Action Required:** Create GCP Log Router sinks directing application and audit logs to Cloud Storage and BigQuery; verify that all PHI is scrubbed by `PhiDataSanitizer`.
- **Responsible Owner:** DevSecOps Lead / Security Auditor
- **Clearance Criteria:** Log Sink streaming live to BigQuery audit dataset; automated scanner confirming zero unmasked National ID, phone numbers, or clinical notes.
- **Prerequisites:** GCP project and GKE cluster active.
- **Resolution Wave & Step:** Wave 2 / Wave 4 (Step 11.7)
- **Estimated Lead Time:** 2 business days
- **Current Baseline:** In-memory PHI sanitizer and Prometheus low-cardinality metrics pipeline operational.

---

### 3.4 Resilience & Disaster Recovery Domain (DR)

#### LB-DR-01: Staging Disaster Recovery Drill on Cloud Infrastructure Not Executed
- **Blocker ID:** `LB-DR-01`
- **Title:** Live Cloud Staging Disaster Recovery Qualification Drill
- **Domain:** Resilience
- **Priority:** **P0 (Critical)**
- **Description:** Disaster recovery qualification has been validated locally in isolated Docker/Postgres environments, but has not been executed on live Google Cloud staging infrastructure.
- **Risk Impact:** Potential failure of cloud restore procedures during an actual regional disaster, invalidating business continuity commitments.
- **Statutory Reference:** Saudi MoH Business Continuity Regulations; ISO 22301:2019; Target SLA: RTO $< 15$ min, RPO $< 5$ sec.
- **Action Required:** Execute an end-to-end cloud DR drill in `me-central2`: take Cloud SQL snapshot and WAL backup, perform point-in-time recovery into an isolated staging instance, verify 48 migrations and 182 FORCED RLS tables, deploy GKE pods, execute authenticated clinical journey, and retrieve streaming encrypted documents.
- **Responsible Owner:** Principal SRE & DR Architect / QA Release Lead
- **Clearance Criteria:** Documented DR Drill Execution Report showing Full Application RTO $< 15$ minutes, RPO $\le 5$ seconds, 100% data integrity, and countersignature by Lead Architect and CISO.
- **Prerequisites:** Cloud SQL HA instance (`LB-INF-03`) and GCS CMEK bucket (`LB-INF-01`) provisioned in staging.
- **Resolution Wave & Step:** Wave 2 (Step 11.4)
- **Estimated Lead Time:** 3 business days
- **Current Baseline:** Local full-stack DR drill passing with 14.24s RTO, 0.20s RPO precision, and 30 fault scenarios verified.

#### LB-DR-02: Cloud SQL Continuous WAL Archiving & Automated PITR Inactive
- **Blocker ID:** `LB-DR-02`
- **Title:** Continuous Transaction Log Archiving & Point-in-Time Recovery Slider
- **Domain:** Resilience
- **Priority:** **P0 (Critical)**
- **Description:** Continuous PostgreSQL Write-Ahead Log (WAL) archiving to durable cloud storage is not configured for Cloud SQL.
- **Risk Impact:** Inability to perform sub-minute Point-in-Time Recovery (PITR); data loss spanning the gap between daily snapshots, violating the 5-second RPO SLA.
- **Statutory Reference:** Healthcare High Availability Architecture; RPO SLA $\le 5$s.
- **Action Required:** Enable automated backups and 7-day binary log retention in Cloud SQL OpenTofu configuration; configure point-in-time recovery to enable restoration to any second.
- **Responsible Owner:** Database Administrator
- **Clearance Criteria:** Cloud SQL instance details showing `binaryLogEnabled: true` and point-in-time recovery enabled; automated test restoring to target timestamp within $\pm 1$s.
- **Prerequisites:** Cloud SQL instance provisioned (`LB-INF-03`).
- **Resolution Wave & Step:** Wave 2 (Step 11.4)
- **Estimated Lead Time:** 1 business day
- **Current Baseline:** Local WAL PITR test verifies 0.20s precision under continuous pg_receivewal.

---

### 3.5 Clinical Safety Domain (CLN)

#### LB-CLN-01: Clinical Decision Support (CDS) Rules Lack Formal Medical Director Clearance
- **Blocker ID:** `LB-CLN-01`
- **Title:** Medical Director Clinical Decision Support (CDS) Safety Clearance
- **Domain:** Clinical Safety
- **Priority:** **P0 (Critical)**
- **Description:** The 8 automated Clinical Decision Support rules (drug-allergy, drug-drug, dose ceiling, pregnancy teratogenicity, pediatric dosing, high-risk diagnostic flags, specialty incompatibility, inappropriate order combinations) lack formal clinical validation and written clearance by the Medical Director.
- **Risk Impact:** Risk of inappropriate clinical recommendations, adverse drug events, patient injury, clinical alert fatigue, or malpractice liability.
- **Statutory Reference:** SFDA Medical Device Software Guidance (MDS-G023); ISO 14971:2019 (Application of Risk Management to Medical Devices); IEC 62304 Class B Software Safety Requirements.
- **Action Required:** Convene formal Clinical Review Board session; execute validation protocol against synthetic clinical challenge datasets; obtain signed Clinical Decision Support Clearance Certificate from the Medical Director.
- **Responsible Owner:** Medical Director / Clinical Informatics Lead
- **Clearance Criteria:** Duly signed CDS Clearance Certificate covering all 8 rules, zero unresolved Class 1 clinical hazards, and documented clinician feedback review.
- **Prerequisites:** CDS rules test suite operational; clinical challenge datasets prepared.
- **Resolution Wave & Step:** Wave 3 (Step 11.5)
- **Estimated Lead Time:** 5 business days
- **Current Baseline:** CDS lifecycle state machine, anti-self-approval controls, and rule preflight engine implemented and passing 100% of automated unit tests.

#### LB-CLN-02: Specialty Clinical Workflows Lack Written Specialty Lead Peer Approval
- **Blocker ID:** `LB-CLN-02`
- **Title:** Specialty Department Lead Clinical Workflow Peer Reviews
- **Domain:** Clinical Safety
- **Priority:** **P1 (High)**
- **Description:** Specialty-specific clinical templates, order sets, and documentation schemas for Pediatrics, OB/GYN, Dental, Orthopedics, Ophthalmology, and ENT have not been peer-reviewed and signed off by licensed Saudi specialty consultants.
- **Risk Impact:** Clinical workflow misfit, omission of critical clinical specialty findings, user dissatisfaction, or documentation non-compliance during clinical audits.
- **Statutory Reference:** Saudi Council of Health Specialties (SCFHS) Clinical Practice Guidelines; SFDA MDS-G023 Clinical Usability.
- **Action Required:** Deliver clinical review packages to designated specialty leads; conduct structured review walkthroughs; collect written and signed Specialty Module Acceptance Certificates.
- **Responsible Owner:** Specialty Department Leads / Clinical QA Lead
- **Clearance Criteria:** 6 signed Specialty Module Acceptance Certificates (Pediatrics, OB/GYN, Dental, Orthopedics, Ophthalmology, ENT) without outstanding critical change requests.
- **Prerequisites:** Specialty documentation modules operational in staging.
- **Resolution Wave & Step:** Wave 3 (Step 11.5)
- **Estimated Lead Time:** 10 business days
- **Current Baseline:** Specialty clinical workflows implemented and passing 522 database integration tests.

---

### 3.6 Regulatory & Legal Domain (REG)

#### LB-REG-01: Live Regulatory Integration Gateways Unauthenticated (ZATCA, Wasfaty, Nphies)
- **Blocker ID:** `LB-REG-01`
- **Title:** National Healthcare & Financial Integration Gateway Production Clearance
- **Domain:** Regulatory
- **Priority:** **P0 (Critical)**
- **Description:** National gateway integrations (ZATCA Phase 2 E-Invoicing, CHI Nphies Insurance Claims, MoH Wasfaty E-Prescribing) operate locally via mock adapters and synthetic cryptographic fixtures without live portal onboarding or production digital certificates.
- **Risk Impact:** Inability to issue legally valid tax invoices (ZATCA fines), inability to bill health insurance (denial of payment), inability to dispense prescriptions at community pharmacies.
- **Statutory Reference:** ZATCA E-Invoicing Resolution (Phase 2 Integration); Council of Health Insurance (CHI) Nphies Mandate; Saudi MoH Wasfaty Directive.
- **Action Required:** Complete portal registration for pilot clinic; generate Cryptographic Stamp Identifiers (CSIDs); execute sandbox compliance testing; obtain production certificates and credentials.
- **Responsible Owner:** Regulatory Compliance Lead / Integration Engineer
- **Clearance Criteria:** Production ZATCA CSID issued, CHI Nphies portal compliance certificate obtained, MoH Wasfaty production API credentials validated.
- **Prerequisites:** Pilot clinic commercial registration and tax identification number active.
- **Resolution Wave & Step:** Wave 4 (Step 11.6)
- **Estimated Lead Time:** 15 business days
- **Current Baseline:** Full UBL 2.1 schemas, 9-tag TLV QR encoding, ECDSA secp256k1 signing, 17 FHIR R4 mappers, and Wasfaty adapters passing 30 compliance tests.

#### LB-REG-02: Clinical Data Retention Policies Lack Formal Jurisdictional Legal Approval
- **Blocker ID:** `LB-REG-02`
- **Title:** Saudi Health Data Retention Schedule Legal Ratification
- **Domain:** Regulatory
- **Priority:** **P1 (High)**
- **Description:** Retention periods implemented in the database (10 years adult, 28 years pediatric / age 21 + 7, 25 years obstetric) lack formal written confirmation from qualified Saudi healthcare legal counsel.
- **Risk Impact:** Unlawful premature destruction of patient records or unlawful excessive retention violating Saudi PDPL Art. 24, risking regulatory penalties.
- **Statutory Reference:** Saudi MoH Medical Records Retention Directive; Saudi PDPL Art. 24; Saudi Evidence Law (Royal Decree M/43).
- **Action Required:** Engage licensed Saudi healthcare legal counsel to review retention schedules; issue formal written legal opinion confirming statutory alignment.
- **Responsible Owner:** Legal Counsel / Data Protection Officer
- **Clearance Criteria:** Signed Legal Opinion Letter ratifying the retention matrix across adult, pediatric, obstetric, and legal hold categories.
- **Prerequisites:** Audit retention database policies active (Migration 047).
- **Resolution Wave & Step:** Wave 3 (Step 11.5)
- **Estimated Lead Time:** 7 business days
- **Current Baseline:** Migration 047 `AuditRetentionPolicy` and legal hold enforcement operational in database.

#### LB-REG-03: Pilot Healthcare Facility Lacks Active MoH Private Health Institution License
- **Blocker ID:** `LB-REG-03`
- **Title:** Pilot Clinical Facility Licensing & Data Processing Agreement (DPA)
- **Domain:** Regulatory
- **Priority:** **P0 (Critical)**
- **Description:** Pilot clinical customer facility has not provided proof of an active Private Health Institution License issued by the Saudi Ministry of Health (MoH), and bilateral Data Processing Agreement (DPA) is unexecuted.
- **Risk Impact:** Illegal clinical operation of an unlicensed healthcare facility; catastrophic statutory liability for operating health software in an unauthorized clinical setting.
- **Statutory Reference:** Law of Private Health Institutions (Royal Decree M/40); Saudi PDPL Art. 7 (Data Controller Obligations).
- **Action Required:** Verify pilot clinic license on MoH Seha portal; execute bilateral Saudi PDPL Data Processing Agreement (DPA) binding clinic and platform.
- **Responsible Owner:** Commercial Operations Lead / Clinic Operations Manager
- **Clearance Criteria:** Verified active MoH Private Health Institution license document on file; fully executed bilateral Saudi PDPL DPA.
- **Prerequisites:** Pilot customer commercial agreement signed.
- **Resolution Wave & Step:** Wave 4 (Step 11.6)
- **Estimated Lead Time:** 5 business days
- **Current Baseline:** Tenant registration and practitioner credentialing data models operational.

#### LB-REG-04: SFDA SaMD Formal Classification Determination & Technical File Submission
- **Blocker ID:** `LB-REG-04`
- **Title:** SFDA Software as a Medical Device (SaMD) Classification & Filing
- **Domain:** Regulatory
- **Priority:** **P0 (Critical)**
- **Description:** Software as a Medical Device (SaMD) documentation file has been drafted internally but has not been submitted to the Saudi Food & Drug Authority (SFDA) Medical Devices Sector for formal classification determination and Medical Device Marketing Authorization (MDMA).
- **Risk Impact:** Marketing or clinically deploying uncertified medical device software in the Kingdom, resulting in criminal/regulatory sanctions, product seizure, and total operation shutdown.
- **Statutory Reference:** SFDA Medical Devices Law (Royal Decree M/54); SFDA MDS-G023 (SaMD Guidance); MDS-G027 (Clinical Evaluation of Medical Devices).
- **Action Required:** Submit the 23-section SaMD Draft Technical Documentation File and Clinical Traceability Matrix to SFDA via the GHAD portal; obtain formal classification decision letter.
- **Responsible Owner:** Regulatory Affairs Lead / Medical Device Quality Lead
- **Clearance Criteria:** Official SFDA Classification Letter determining SaMD class, or official MDMA approval notice.
- **Prerequisites:** 23-section technical documentation file finalized; clinical evaluation report completed.
- **Resolution Wave & Step:** Wave 4 (Step 11.6)
- **Estimated Lead Time:** 30–45 business days
- **Current Baseline:** 23-section SaMD Technical File and Clinical Safety Traceability Matrix finalized in `docs/sfda-software-technical-file-draft.md`.

---

### 3.7 Intellectual Property & Licensing Domain (LIC)

#### LB-LIC-01: Commercial Licenses for Proprietary Outcome Measures Unprocured
- **Blocker ID:** `LB-LIC-01`
- **Title:** Proprietary Clinical Psychometric Scale Copyright Clearance
- **Domain:** Intellectual Property
- **Priority:** **P2 (Medium)**
- **Description:** Standardized psychometric questionnaires embedded in the platform (Oswestry Disability Index [ODI 2.0], QuickDASH, Lysholm Knee Scale) are subject to proprietary copyright licensing (e.g., MAPI Research Trust, Institute for Work & Health). Commercial licenses have not been executed.
- **Risk Impact:** Copyright infringement claims, statutory damages, and legal injunctions preventing clinical use of specific questionnaires.
- **Statutory Reference:** Saudi Copyright Law (Royal Decree M/41); Berne Convention for the Protection of Literary and Artistic Works.
- **Action Required:** Procure formal commercial licenses from MAPI Research Trust (ODI) and IWH (QuickDASH), or activate fail-closed administrative deactivation keys in `terminology.service.ts` to suppress unlicensed scales.
- **Responsible Owner:** Commercial Operations Lead / Legal Counsel
- **Clearance Criteria:** Executed license agreements on file, or verified administrative suppression of unlicensed questionnaires returning HTTP 403 Forbidden.
- **Prerequisites:** Questionnaire usage audit completed.
- **Resolution Wave & Step:** Wave 3 (Step 11.5)
- **Estimated Lead Time:** 15 business days
- **Current Baseline:** Fail-closed licensing check implemented in `terminology.service.ts`; questionnaire retrieval throws HTTP 403 unless valid license key is registered.

---

## 4. Priority Ranking Matrix

| Rank | Blocker ID | Priority | Domain | Owner | Resolution Wave | Lead Time |
| :---: | :--- | :---: | :--- | :--- | :---: | :---: |
| 1 | **LB-SEC-01** | **P0** | Security | Platform Security Lead | Wave 1 | 2 days |
| 2 | **LB-INF-01** | **P0** | Infrastructure | Cloud Architect | Wave 1 | 1 day |
| 3 | **LB-INF-03** | **P0** | Infrastructure | PostgreSQL HA Lead | Wave 1 | 2 days |
| 4 | **LB-INF-04** | **P0** | Infrastructure | Kubernetes Architect | Wave 1 | 2 days |
| 5 | **LB-DR-02** | **P0** | Resilience | Database Administrator | Wave 2 | 1 day |
| 6 | **LB-DR-01** | **P0** | Resilience | QA & Release Lead | Wave 2 | 3 days |
| 7 | **LB-CLN-01** | **P0** | Clinical Safety | Medical Director | Wave 3 | 5 days |
| 8 | **LB-REG-03** | **P0** | Regulatory | Clinic Operations Lead | Wave 4 | 5 days |
| 9 | **LB-REG-04** | **P0** | Regulatory | Regulatory Affairs Lead | Wave 4 | 30–45 days |
| 10 | **LB-REG-01** | **P0** | Regulatory | Regulatory Compliance Lead | Wave 4 | 15 days |
| 11 | **LB-SEC-02** | **P1** | Security | DevSecOps Lead | Wave 1 | 2 days |
| 12 | **LB-INF-05** | **P1** | Infrastructure | Distributed Systems Lead | Wave 2 | 1 day |
| 13 | **LB-INF-02** | **P1** | Infrastructure | Platform Security Lead | Wave 2 | 2 days |
| 14 | **LB-OBS-01** | **P1** | Observability | SRE Lead | Wave 2 | 1 day |
| 15 | **LB-CLN-02** | **P1** | Clinical Safety | Specialty Clinical Leads | Wave 3 | 10 days |
| 16 | **LB-REG-02** | **P1** | Regulatory | Legal & Compliance Officer | Wave 3 | 7 days |
| 17 | **LB-SEC-03** | **P1** | Security | Release Engineer | Wave 4 | 3 days |
| 18 | **LB-INF-06** | **P2** | Infrastructure | Database Administrator | Wave 2 | 2 days |
| 19 | **LB-OBS-02** | **P2** | Observability | DevSecOps Lead | Wave 2 | 2 days |
| 20 | **LB-LIC-01** | **P2** | Intellectual Property | Commercial Operations Lead | Wave 3 | 15 days |

---

## 5. Dependency Graph & Critical Path

The resolution of the 20 launch blockers follows a strict dependency hierarchy structured across 4 sequential and parallel execution waves:

```mermaid
flowchart TD
    subgraph Wave1 ["Wave 1: Staging Cloud Foundation & Cryptographic Custody (Step 11.2 - 11.3)"]
        direction TB
        GCP_AUTH["Corporate Cloud Authorization"] --> LB_INF_04["LB-INF-04\nGKE Autopilot me-central2 (P0)"]
        GCP_AUTH --> LB_SEC_01["LB-SEC-01\nCloud KMS / HSM me-central2 (P0)"]
        LB_SEC_01 --> LB_INF_01["LB-INF-01\nGCS CMEK Bucket (P0)"]
        LB_SEC_01 --> LB_INF_03["LB-INF-03\nCloud SQL HA Multi-Zone (P0)"]
        LB_SEC_01 --> LB_SEC_02["LB-SEC-02\nSecret Manager Vault (P1)"]
    end

    subgraph Wave2 ["Wave 2: Data Tier, Scaling & Staging DR Qualification (Step 11.4)"]
        direction TB
        LB_INF_03 --> LB_DR_02["LB-DR-02\nContinuous WAL Archiving (P0)"]
        LB_INF_03 --> LB_INF_05["LB-INF-05\nMemorystore Redis HA (P1)"]
        LB_INF_03 --> LB_INF_06["LB-INF-06\nPgBouncer Multiplexing (P2)"]
        LB_INF_01 --> LB_INF_02["LB-INF-02\nGCS Bucket Lock WORM (P1)"]
        LB_INF_04 --> LB_OBS_01["LB-OBS-01\nPagerDuty Live Alerting (P1)"]
        LB_INF_04 --> LB_OBS_02["LB-OBS-02\nCloud Logging Sinks (P2)"]
        
        LB_DR_02 --> LB_DR_01["LB-DR-01\nStaging DR Drill me-central2 (P0)"]
        LB_INF_01 --> LB_DR_01
        LB_INF_04 --> LB_DR_01
    end

    subgraph Wave3 ["Wave 3: Clinical Governance & Legal Approvals (Step 11.5)"]
        direction TB
        CRB_INIT["Clinical Review Board Convenes"] --> LB_CLN_01["LB-CLN-01\nMedical Director CDS Sign-off (P0)"]
        CRB_INIT --> LB_CLN_02["LB-CLN-02\nSpecialty Peer Reviews (P1)"]
        LEGAL_INIT["Legal Counsel Review"] --> LB_REG_02["LB-REG-02\nRetention Legal Opinion (P1)"]
        COMM_INIT["Commercial Review"] --> LB_LIC_01["LB-LIC-01\nOutcome Scale Licenses (P2)"]
    end

    subgraph Wave4 ["Wave 4: External Gateways, Regulatory Filings & Cutover (Step 11.6 - 11.7)"]
        direction TB
        LB_SEC_01 --> LB_SEC_03["LB-SEC-03\nCosign Image Signing (P1)"]
        LB_CLN_01 --> LB_REG_04["LB-REG-04\nSFDA SaMD Submission (P0)"]
        PILOT_SIGN["Pilot Clinic Agreement"] --> LB_REG_03["LB-REG-03\nClinic MOH License & DPA (P0)"]
        LB_REG_03 --> LB_REG_01["LB-REG-01\nZATCA / Nphies / Wasfaty (P0)"]
        
        LB_DR_01 --> CUTOVER["Step 11.7\nProduction Cutover Gate"]
        LB_REG_04 --> CUTOVER
        LB_REG_01 --> CUTOVER
        LB_SEC_03 --> CUTOVER
    end

    Wave1 --> Wave2
    Wave1 --> Wave3
    Wave2 --> Wave4
    Wave3 --> Wave4
```

### Critical Path Analysis
- **Critical Path Duration:** 45–60 business days.
- **Pacing Factor:** `LB-REG-04` (SFDA SaMD Submission and Review) has the longest statutory lead time (30–45 business days).
- **Secondary Path:** Wave 1 (Cloud Procurement) $\rightarrow$ Wave 2 (Data Tier & DR Drill) $\rightarrow$ Wave 4 (ZATCA/Nphies/Wasfaty Onboarding).
- **Parallel Track:** Wave 3 (Clinical Review Board and Legal Opinion) proceeds independently alongside Wave 1 and Wave 2, converging before final regulatory submission and cutover.
