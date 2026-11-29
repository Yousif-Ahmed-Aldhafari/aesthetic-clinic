# Lamssa Phase 10: Launch Blocker Register & Production Cutover Governance

**Document Version:** 2.0.0 (Reconciled from Phase 9 Register)  
**Phase:** Phase 10 — Regulatory Applicability, Quality Systems & Production Clinical Launch Readiness  
**Step:** 10.1 — Regulatory & Quality System Assessment  
**Author:** Principal Release Engineer, DevSecOps Lead & Regulatory Compliance Auditor  
**Mandate:** Code integration into `main` does NOT constitute authorization for live clinical operations. Every blocker in this register must be formally cleared and signed off before processing live patient data.

---

## 1. Blocker Reconciliation & Structural Alignment

In Phase 9, reporting summaries referenced 18 architectural dependencies while displaying 11 high-level blocker rows (`PB-SEC-01` through `PB-LIC-01`). 

In this Phase 10 register, the inventory is **fully reconciled and decomposed into 20 discrete, stable, and independently auditable Launch Blockers (LB)** across six operational domains:
- **SEC (Security & Cryptography):** Hardware cryptographic custody and secret vaulting.
- **INF (Infrastructure & Orchestration):** Sovereign cloud compute, storage, and database clustering.
- **OBS (Observability & Response):** External paging, alerting, and telemetry streaming.
- **DR (Disaster Recovery & Continuity):** Live cloud restoration drills and WAL archiving.
- **CLN (Clinical Governance & Safety):** Medical Director algorithmic authorization and peer review.
- **REG (Regulatory & Legal Compliance):** SFDA SaMD, MOH licensing, PDPL, ZATCA, and Nphies.
- **LIC (Licensing & Intellectual Property):** Proprietary psychometric outcome scale licensing.

---

## 2. Complete Launch Blocker Inventory

| Blocker ID | Domain | Severity | Blocker Description | Legal / Engineering Basis | Assigned Owner | Required Evidence for Clearance | Current Implementation & Evidence | Approval Authority | Status | Recommended Action |
| :--- | :--- | :---: | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :--- |
| **LB-SEC-01** | Security | **CRITICAL** | Production Cloud KMS / Cloud HSM KeyRing not provisioned in `me-central2` | FIPS 140-3 Level 3 mandate; PDPL Art. 15 | Platform Security Lead | Terraform state audit; KMS KeyRing resource ID in `me-central2`; zero local KEK fallback | `GoogleCloudKmsProvider` fully implemented with CRC32C checks; 28 tests pass locally | CISO / Security Architect | **BLOCKED** | Provision Cloud KMS KeyRing in GCP staging project |
| **LB-SEC-02** | Security | **HIGH** | Secrets injected via local `.env` files rather than dynamic cloud vault | CIS Benchmark 1.3; least-privilege secret management | DevSecOps Lead | Google Secret Manager audit; runtime Workload Identity binding; zero disk secrets | `GoogleSecretManagerVaultProvider` implemented with in-memory caching | DevSecOps Lead | **BLOCKED** | Populate staging secrets in Secret Manager |
| **LB-SEC-03** | Security | **HIGH** | Cosign image signing key stored locally; cloud CI signing pipeline inactive | Supply chain integrity; SLSA Level 3 | Release Engineer | Cloud KMS signing key resource; automated GitHub Actions / Cloud Build release signature | `verify-image-signature.mjs` and release workflow implemented; verified locally | Release Engineer | **BLOCKED** | Configure Cloud KMS key in GitHub Actions OIDC |
| **LB-INF-01** | Infrastructure | **CRITICAL** | Production Google Cloud Storage (GCS) CMEK bucket unprovisioned | Saudi MOH data residency; PDPL Art. 29 | Cloud Architect | GCS bucket resource in `me-central2`; CMEK binding; uniform bucket-level access enabled | `GoogleCloudStorageAssetStore` implemented; tenant prefix isolation verified | Cloud Architect | **BLOCKED** | Execute `tofu apply` for storage module in staging |
| **LB-INF-02** | Infrastructure | **HIGH** | GCS Bucket Lock (WORM retention) not bound to audit and backup archives | Statutory healthcare record retention; PDPL Art. 24 | Platform Security Lead | GCS retention policy in COMPLIANCE mode; lock retention period $\ge 10$ years | Cross-domain `recovery_consistency_manifest` implemented; HMAC verified | Legal & CISO | **BLOCKED** | Bind Bucket Lock policy to backup storage bucket |
| **LB-INF-03** | Infrastructure | **CRITICAL** | Single-node PostgreSQL without regional HA or automated failover | High Availability SLA 99.95%; RPO $\le 5$s | PostgreSQL HA Lead | Cloud SQL Enterprise Plus multi-zone instance; automated regional failover test log | Cloud SQL module modeled in `infra/modules/postgres/`; connection pooling verified | SRE Lead | **BLOCKED** | Provision Cloud SQL HA instance in staging GCP |
| **LB-INF-04** | Infrastructure | **CRITICAL** | GKE Autopilot sovereign cluster not provisioned in `me-central2` | Restricted Pod Security Standards; in-country residency | Kubernetes Architect | GKE cluster output; Datapath V2 network policies active; non-root pods verified | 12 production K8s manifests in `deploy/kubernetes/`; policy validator passes 10/10 | Principal Cloud Architect | **BLOCKED** | Deploy GKE cluster via OpenTofu in staging |
| **LB-INF-05** | Infrastructure | **HIGH** | Memorystore Redis HA cluster not provisioned | Distributed session and branch pub/sub scaling | Distributed Systems Lead | Memorystore Redis instance ID in `me-central2`; multi-zone replication enabled | `DistributedSessionCacheService` implemented; fail-closed Postgres fallback verified | SRE Lead | **BLOCKED** | Provision Memorystore Redis in staging GCP |
| **LB-INF-06** | Infrastructure | **MEDIUM** | Standalone PgBouncer daemon not deployed (direct `pg.Pool` used locally) | PostgreSQL connection exhaustion defense under peak load | Database Administrator | PgBouncer deployment manifest active; transaction-mode multiplexing verified | Connection multiplexing & GUC safety verified locally over `pg.Pool` (15/15 tests) | Database Administrator | **BLOCKED** | Deploy PgBouncer sidecar in Kubernetes staging |
| **LB-OBS-01** | Observability | **HIGH** | External alerting webhooks not connected to live on-call paging service | Production SRE Incident Response; MTTD $< 5$ min | SRE Lead | Live PagerDuty / Opsgenie service key; test incident escalation confirmation | Transactional outbox, `SKIP LOCKED` batch lease, and HMAC webhook adapter verified | SRE Lead | **BLOCKED** | Onboard PagerDuty on-call schedule and API keys |
| **LB-OBS-02** | Observability | **MEDIUM** | Centralized Cloud Logging & Cloud Monitoring sinks inactive | Continuous security monitoring; audit retention | DevSecOps Lead | Log router sink streaming to BigQuery / Cloud Storage archive; metrics dashboard active | PHI-safe log sanitizer and Prometheus low-cardinality metrics implemented | SRE Lead | **BLOCKED** | Connect OpenTelemetry collector to Cloud Logging |
| **LB-DR-01** | Resilience | **CRITICAL** | End-to-end disaster recovery drill on staging infrastructure not executed | Business Continuity Plan; RTO $< 15$m, RPO $< 5$m | QA & Release Lead | Staging DR drill execution report; full restore verification; post-restore RLS audit | Full-stack DR qualification drill completed locally (`npm run dr:qualify-fullstack`): 12.38s RTO, 0.2s RPO, 48 migrations, 182 FORCED RLS, 30 fault scenarios passed; awaiting staging cloud execution prior to production cutover | CISO & Lead Architect | **BLOCKED** | Conduct formal DR restoration drill on staging |
| **LB-DR-02** | Resilience | **HIGH** | Cloud SQL continuous WAL archiving & automated PITR slider inactive | RPO $\le 5$s transaction log protection | Database Administrator | Cloud SQL automated backups enabled with 7-day binary log retention | Genuine WAL-based PITR verified locally (516ms replay, sub-second target precision) | Database Administrator | **BLOCKED** | Enable Cloud SQL automated WAL backup pipeline |
| **LB-CLN-01** | Clinical Safety | **CRITICAL** | Clinical Decision Support (CDS) rules lack formal Medical Director clearance | Clinical Governance; patient safety assurance | Medical Director | Signed Clinical Decision Support Clearance Certificate covering all 8 rules | Full CDS lifecycle state machine, anti-self-approval, and preflight validation operational (Step 10.3) | Medical Director | **BLOCKED** | Convene Clinical Review Board for formal sign-off |
| **LB-CLN-02** | Clinical Safety | **HIGH** | Specialty clinical workflows lack written specialty lead peer approval | Specialty medical accuracy and clinical workflow alignment | Specialty Clinical Leads | Written peer review sign-offs for OB/GYN, Pediatrics, Dental, Ortho, Ophth, ENT | Full clinical specialty workflows implemented and passing 486 DB integration tests | Clinical Specialty Leads | **BLOCKED** | Complete specialty clinical validation reviews |
| **LB-REG-01** | Regulatory | **CRITICAL** | Live regulatory integration gateways unauthenticated (ZATCA, Wasfaty, Nphies) | Statutory national healthcare integration mandates | Regulatory Compliance Lead | Production mTLS certificates, CSID issuance, and sandbox clearance certificates | Canonical payload generators, FHIR mappers, and sandbox adapters implemented | Regulatory Compliance Officer | **BLOCKED** | Onboard pilot clinic credentials on portals |
| **LB-REG-02** | Regulatory | **HIGH** | Clinical data retention policies lack formal jurisdictional legal approval | Saudi MOH Health Data Retention Policy; PDPL Art. 24 | Legal & Compliance Officer | Written legal opinion ratifying 10y adult, 28y pediatric, 25y obstetric retention schedules | Migration 047 applied; `AuditRetentionPolicy` and legal hold engine operational | Legal Counsel | **BLOCKED** | Obtain formal legal opinion on retention rules |
| **LB-REG-03** | Regulatory | **CRITICAL** | Pilot healthcare facility lacks active MOH Private Health Institution license | Law of Private Health Institutions (M/40) | Clinic Operations Lead | Copy of valid MOH Private Healthcare Institution License for pilot clinic | System enforces clinic registration and practitioner credentialing models | Ministry of Health | **BLOCKED** | Verify customer facility license prior to live use |
| **LB-REG-04** | Regulatory | **HIGH** | SFDA SaMD formal classification determination & technical file unsubmitted | SFDA Medical Devices Law (M/54); MDS-G023 / MDS-G027 | Regulatory Affairs Lead | SFDA Classification confirmation letter or MDMA Medical Device Marketing Authorization | SaMD provisional classification documented; technical documentation prepared | SFDA Medical Devices Sector | **BLOCKED** | Submit SFDA SaMD classification enquiry |
| **LB-LIC-01** | Intellectual Property | **MEDIUM** | Commercial licenses for proprietary outcome measures (ODI 2.0, QuickDASH) unprocured | Copyright law; psychometric scale licensing compliance | Commercial Operations Lead | Executed license agreement with Mapi Research Trust (ODI 2.0) and IWH (QuickDASH) | Scoring calculation engines implemented; questionnaires disabled in UI | Legal & Commercial Lead | **BLOCKED** | Execute commercial licenses or keep disabled |

---

## 3. Governance Protocol for Blocker Clearance

No launch blocker may be closed based on design documentation, local test passing, or oral assurances. Clearance requires:
1. **Verifiable Technical Evidence:** Automated execution logs, cloud resource URIs, or official cryptographic certificates archived in `docs/clearance/`.
2. **Dual Sign-Off:** Counter-signature by the Assigned Technical Owner and the Designated Approval Authority.
3. **Audit Immutability:** Any status change must be recorded in an immutable Git commit with reference to the supporting evidence artifact.
