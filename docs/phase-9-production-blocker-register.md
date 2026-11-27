# Lamssa — Phase 9: Production Blocker Register

**Status:** Official Pre-Production Clearance Register  
**Date:** 2026-11-21
**Classification:** Critical Platform Governance  
**Mandate:** Code integration into `main` does NOT constitute authorization for live clinical operations. All blockers in this register must be formally cleared and signed off before processing live patient data.

---

## 1. Blocker Classification & Governance

Blockers are categorized into six core domains:
1. **SEC (Security & Cryptography):** Hardware cryptographic custody and secret management.
2. **INFRA (Infrastructure & Resilience):** High-availability clusters, connection pooling, and multi-region networking.
3. **DR (Disaster Recovery & Data Protection):** Verified restoration drills and immutable backup custody.
4. **CLIN (Clinical Governance & Safety):** Medical Director algorithmic sign-off and safety matrix acceptance.
5. **REG (Regulatory & Compliance):** Health authority compliance, e-prescribing, e-invoicing, and insurance clearance.
6. **LIC (Intellectual Property & Licensing):** Commercial outcome instrument licenses.

---

## 2. Production Blockers Register

| Blocker ID | Domain | Severity | Blocker Description | Required Clearance Criteria | Assigned Owner | Clearance Target | Status |
| :--- | :--- | :---: | :--- | :--- | :--- | :---: | :---: |
| **PB-SEC-01** | Security | **CRITICAL** | Dev/Test mock envelope encryption in use; local master key fallback exists in non-prod. | Full integration with Cloud KMS / HSM (FIPS 140-3 Level 3). Production fail-closed validation verified with zero local master key fallback. *(Step 9.3 progress: `GoogleCloudKmsProvider` implemented with HSM custody and fail-closed error taxonomy; 28 tests pass; awaiting live GCP project activation).* | Platform Security Lead | Step 9.7 | **BLOCKED** |
| **PB-SEC-02** | Security | **HIGH** | Secrets injected via static environment variables in staging Docker Compose. | Dynamic secret injection via Google Secret Manager / Vault with in-memory mounting and automated rotation. *(Step 9.3 progress: `GoogleSecretManagerVaultProvider` implemented with in-memory caching and Workload Identity support; awaiting live GCP project binding).* | DevSecOps Lead | Step 9.7 | **BLOCKED** |
| **PB-INFRA-01**| Infrastructure | **CRITICAL** | Local POSIX asset store (`LocalAssetStore`) used for clinic media & documents. | Implementation of production S3/GCS Object Storage adapter with private bucket policies, CMEK, and authorized streaming endpoints. *(Step 9.3 progress: `GoogleCloudStorageAssetStore` and authorized `/stream` endpoint implemented with tenant prefix defense and migration CLI; awaiting live GCS bucket provisioning).* | Cloud Architect | Step 9.7 | **BLOCKED** |
| **PB-INFRA-02**| Infrastructure | **CRITICAL** | Single-node PostgreSQL without automated failover or connection pool management. | Multi-AZ Primary/Standby PostgreSQL deployment with synchronous replication (planned maintenance RPO=0, unplanned RPO $\le$ 5s) and bounded connection pooling. *(Step 9.4 progress: Cloud SQL Regional HA modeled in `infra/modules/postgres/` with primary/secondary zones in `me-central2` and `max_connections=200`; `ConnectionManagementService` implemented with bounded pool, transient error classification, retry safety guard, and graceful pool draining; 20 tests pass in `phase-9-step-9-4-scaling-ha.test.ts`; awaiting live Cloud SQL instance provisioning).* | PostgreSQL HA Lead | Step 9.7 | **BLOCKED** |
| **PB-INFRA-03**| Infrastructure | **HIGH** | In-memory alerting engine (`AlertingService`) with zero durable external notification. | Integration with durable alert router (Alertmanager, PagerDuty, Opsgenie) with tested on-call escalation and SMS/phone paging. *(Step 9.5 progress: `OperationalAlertService`, transactional `AlertOutboxMessage`, distributed lease dispatcher with exponential backoff & dead-letter queue, HMAC-SHA256 webhook adapter, and PagerDuty/OpsGenie adapters implemented; 28 tests pass; awaiting live external credential provisioning in Step 9.7).* | SRE Lead | Step 9.7 | **BLOCKED** |
| **PB-DR-01** | Resilience | **CRITICAL** | Full database restoration drill skipped in CI/local test suite due to CREATEDB constraint. | Execution of complete end-to-end disaster recovery drill on isolated staging infrastructure with verified RTO < 15m, RPO < 5m, and post-restore RLS audit. *(Step 9.7 progress: Genuine isolated PostgreSQL 16 cluster restore executed locally via `scripts/audit-genuine-recovery.mjs` on port 5434: 188 tables, 146,889 rows restored via `pg_restore` in 9.96s [Total RTO 10.22s], 47 migrations verified, 179 tables FORCED RLS, least privilege confirmed; genuine WAL PITR verified on port 5435 in 516ms with sub-second precision; awaiting staging cloud execution prior to production cutover).* | Release Engineer / QA Lead | Production Cutover | **BLOCKED** |
| **PB-DR-02** | Resilience | **HIGH** | Backups lack WORM immutability and off-site cross-account replication. | Implementation of S3 / GCS Object Lock (Compliance Mode) with cross-region, cross-account immutable replication. *(Step 9.7 progress: Cross-domain `recovery_consistency_manifest` cryptographically linking PostgreSQL backups, assets, and KMS registries via HMAC-SHA256 verified; awaiting live Cloud Storage bucket lock infrastructure binding).* | Platform Security Lead | Production Cutover | **BLOCKED** |
| **PB-CLIN-01**| Clinical | **CRITICAL** | Clinical Decision Support (CDS) rules lack formal Medical Director written sign-off. | Formal review and written clinical authorization of all 8 CDS rules, WHO pediatric growth percentiles, and obstetric dating logic. | Medical Director | Step 9.7 | **BLOCKED** |
| **PB-REG-01** | Compliance | **CRITICAL** | Regulatory sandbox credentials only; live integration gateways not authenticated. | Production certificate issuance, cryptographic onboarding, and clearance testing for ZATCA Phase 2, Wasfaty e-prescribing, and Nphies insurance claims. | Regulatory Compliance Lead | Step 9.7 | **BLOCKED** |
| **PB-REG-02** | Compliance | **HIGH** | Clinical data retention schedules not formally approved for specific jurisdiction. | Formal legal approval of data retention policies (10-year adult, pediatric age 18+10, lifetime oncology) under applicable healthcare data protection laws. *(Step 9.5 progress: `AuditRetentionService` implemented with statutory retention categories [Adult 10y, Pediatric 28y, Obstetric 25y, Financial 10y, Security 3y] and active legal hold enforcement; awaiting formal legal counsel jurisdictional sign-off in Step 9.7).* | Legal & Compliance Officer | Step 9.7 | **BLOCKED** |
| **PB-LIC-01** | Licensing | **MEDIUM** | Proprietary outcome measures (ODI 2.0, QuickDASH) disabled pending commercial license. | Procurement of institutional enterprise license from Mapi Research Trust (ODI 2.0) and IWH (QuickDASH) prior to enabling questionnaire templates. | Commercial Operations Lead | Step 9.7 | **BLOCKED** |

---

## 3. Clearance Protocol & Governance Gates

Each blocker requires:
1. **Technical Evidence:** Automated integration test logs, cryptographic verification reports, or cloud configuration state audits.
2. **Dual-Signoff:** Engineering Lead and Domain Owner (e.g., Medical Director for `PB-CLIN-01`, Legal Officer for `PB-REG-02`).
3. **Immutability:** Clearance certificates archived in `docs/clearance/` with cryptographic hash digests.
