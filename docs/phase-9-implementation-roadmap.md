# Lamssa — Phase 9: Enterprise Infrastructure Implementation Roadmap

**Status:** All Phase 9 Steps Complete (Steps 9.1 – 9.7 Completed & Verified)
**Date:** 2026-11-28
**Target Branch:** `phase/9-enterprise-infrastructure`  
**Prerequisites:** All Phase 9 Gates A, B, C Verified; Ready for Local Code Merge into `main`

---

## 1. Roadmap Overview & Milestones

Phase 9 transforms Lamssa from a verified local monolithic platform into an enterprise-ready, cloud-native healthcare platform. 

```mermaid
flowchart LR
    Step91["Step 9.1\nArchitecture & Assessment\n(COMPLETED)"] --> Step92["Step 9.2\nIaC Provisioning &\nEnvironment Isolation\n(COMPLETED)"]
    Step92 --> Step93["Step 9.3\nProduction KMS, Secrets &\nObject Storage\n(COMPLETED)"]
    Step93 --> Step94["Step 9.4\nMulti-Branch Scaling,\nPgBouncer & HA\n(COMPLETED)"]
    Step94 --> Step95["Step 9.5\nDurable Observability &\nAlert Routing\n(COMPLETED)"]
    Step95 --> Step96["Step 9.6\nDR Drill, PITR &\nResilience Verification\n(COMPLETED)"]
    Step96 --> Step97["Step 9.7\nProduction Acceptance &\nDual Verdicts\n(COMPLETED)"]
```

---

## 2. Step-by-Step Work Packages

### Step 9.2: Infrastructure Provisioning & Environment Isolation
- **Scope:** Define and validate OpenTofu/Terraform infrastructure modules for multi-AZ VPC, subnets, Kubernetes clusters, and container registries. Establish automated CI/CD pipeline using GitHub Actions OIDC.
- **Dependencies:** Step 9.1 Architectural Blueprint.
- **Deliverables:**
  - `infra/modules/vpc_networking/` (Multi-AZ VPC, subnets, NAT, VPC Endpoints).
  - `infra/modules/kubernetes_cluster/` (EKS / GKE node groups, least-privilege IAM roles).
  - `.github/workflows/deploy-staging.yml` (OIDC-authenticated staging deployment pipeline).
  - Automated deployment configuration validator updates.
- **Security Controls:** Zero hardcoded credentials; private subnets for all compute; non-root container security contexts; image signing via Sigstore/Cosign.
- **Integration Tests:** IaC linting (`tflint`), security scanning (`tfsec` / `checkov`), and dry-run plan validation (`tofu plan`).
- **Acceptance Criteria:** Reproducible staging environment provisioned with 100% automated IaC; zero manual console interventions.
- **Git Commit Policy:** `feat(infra): provision staging infrastructure and automated CI/CD pipeline`.

---

### Step 9.3: Production KMS, Secret Vault & Object Storage Adapters
- **Scope:** Replace mock external KMS with native Cloud KMS / AWS KMS / Vault HSM integration. Implement production S3/GCS-compatible `AssetStore` and `ClinicalMediaStore` adapters replacing local filesystem storage.
- **Dependencies:** Step 9.2 Network & Cloud IAM.
- **Deliverables:**
  - `apps/api/src/kms/cloud-kms.provider.ts` (Native Cloud KMS / Vault envelope encryption provider).
  - `apps/api/src/identity/s3-asset-store.ts` (S3/GCS object storage adapter for clinic branding assets).
  - `apps/api/src/clinical-photos/s3-clinical-media-store.ts` (Encrypted S3 object storage adapter for clinical media).
  - Dynamic secret injection configuration using External Secrets Operator.
- **Security Controls:** FIPS 140-2 Level 3 HSM master key custody; AES-256-GCM client-side encryption prior to network transmission; private bucket policies; automated key rotation logic.
- **Integration Tests:** KMS wrap/unwrap integration tests; S3 asset put/read/remove lifecycle tests; fail-closed validation when KMS endpoint is unreachable.
- **Acceptance Criteria:** Full cryptographic round-trip tests passing against staging KMS; local disk storage completely removed from production container paths.
- **Git Commit Policy:** `feat(security): implement Cloud KMS provider and S3 object storage adapters`.

---

### Step 9.4: Multi-Branch Scaling, Connection Management & High Availability
- **Scope:** Implement bounded PostgreSQL connection management, transaction retry safety, Cloud SQL Regional High Availability modeling, distributed event routing across clinic branches, and distributed session caching.
- **Dependencies:** Step 9.2 VPC & Step 9.3 Cryptographic Foundation.
- **Deliverables:**
  - `apps/api/src/prisma/connection-management.service.ts` (Bounded connection pool limits, transient error classification for 40001, 40P01, 57P01, 57P03, 08006, transaction retry engine with jittered backoff and strict non-idempotent mutation protection, and safe pool draining).
  - `infra/modules/postgres/` (Cloud SQL Regional HA in `me-central2` spanning primary `me-central2-a` and standby `me-central2-b`, with `max_connections = 200` database flag).
  - `apps/api/src/events/distributed-event-bus.ts` (Pluggable Redis Pub/Sub transport, local in-memory fallback, tenant/branch channel scoping `clinic:<clinicId>:branch:<branchId>:queue`, sliding 60s deduplication, and zero PHI).
  - `apps/api/src/auth/distributed-session-cache.ts` (SHA-256 hashed keys, bounded 60s TTL, user/session invalidation, and seamless fallback to authoritative PostgreSQL `Session` table).
  - `apps/api/test/phase-9-step-9-4-scaling-ha.test.ts` (20 automated scaling, connection pooling, and HA resilience tests).
- **Security Controls:** Zero PHI in event channels; non-idempotent mutation safety preventing blind retries on financial and clinical writes; hashed session cache keys; bounded connection allocation preventing database saturation.
- **Integration Tests:** 20 automated tests verifying pool bounds, retry safety, graceful draining, session caching, Redis fallback, branch isolation, deduplication, monotonic counter concurrency, and idempotency replay.
- **Acceptance Criteria:** 100% test pass rate across Step 9.4 suite and platform regressions; safe connection pool draining verified; zero cross-branch event contamination.
- **Git Commit Policy:** `feat(platform): implement Phase 9 multi-branch scaling and HA foundations`.

---

### Step 9.5: Durable Observability, Alert Routing & Clinical Audit Retention (COMPLETED)
- **Scope:** Durable operational alerts, deduplication engine, transactional notification outbox with distributed lease dispatching, external notification adapters (Webhook with HMAC-SHA256, PagerDuty, OpsGenie), centralized OpenTelemetry tracing, low-cardinality Prometheus metrics, structured JSON logging with deep redaction, statutory clinical audit retention (Adult 10y, Pediatric 28y, Obstetric 25y, Financial 10y, Security 3y), legal hold enforcement, and WORM archive sealing with rolling SHA-256 hash chains.
- **Dependencies:** Step 9.2 Compute Cluster & Step 9.4 Distributed Foundation.
- **Deliverables:**
  - Additive migration 046 (`20261127000100_durable_observability_and_audit_retention`) with FORCE RLS and runtime role grants.
  - `apps/api/src/prisma/observability.repository.ts` & `apps/api/src/prisma/audit-retention.repository.ts` (encapsulating all DB queries behind architectural boundaries).
  - `apps/api/src/observability/operational-alert.service.ts` (Durable operational alerts with multi-instance deduplication and lifecycle).
  - `apps/api/src/observability/alert-outbox-dispatcher.ts` (Transactional outbox leasing, exponential backoff with jitter, retryable vs dead-letter routing, graceful shutdown lease release).
  - `apps/api/src/observability/notification/` (`WebhookNotificationAdapter` with HMAC-SHA256, `PagerDutyNotificationAdapter`, `OpsGenieNotificationAdapter`).
  - `apps/api/src/observability/telemetry.service.ts` (W3C trace context, SQL query literal stripping, Prometheus low-cardinality counters).
  - `apps/api/src/observability/incident-response.service.ts` (`INC-OPS-YYYYMMDD-XXX` operational incident lifecycle).
  - `apps/api/src/audit/audit-retention.service.ts` (Statutory retention calculation, active legal hold override).
  - `apps/api/src/audit/audit-archival.service.ts` (WORM archive sealing, rolling SHA-256 hash chain, HMAC-SHA256 manifest signature).
  - `apps/api/src/audit/audit-integrity-verifier.ts` (Continuous archive integrity verification, P1_CRITICAL alert dispatch on tampering).
  - `deploy/kubernetes/12-otel-collector.yaml` (Kubernetes OpenTelemetry collector deployment and service).
  - `apps/api/test/phase-9-step-9-5-observability-retention.test.ts` (28 multi-instance test scenarios; 100% pass rate).
- **Security Controls:** Strict recursive PII/PHI redaction in logs; SQL query statement sanitization; metric cardinality bounds; HMAC-SHA256 webhook signatures; active legal hold immutability; rolling SHA-256 hash chain tamper resistance.
- **Integration Tests:** 28 multi-instance concurrency scenarios covering alert deduplication, outbox leasing races, worker crash recovery, exponential backoff, rate limits, cross-tenant isolation, audit integrity gaps, legal hold enforcement, and degraded cache fail-closed behavior.
- **Acceptance Criteria:** 28 passing tests; 0 architectural boundary violations; clean builds; verified dual release verdicts.
- **Git Commit Policy:** `feat(observability): implement durable alerting and clinical audit retention`.

---

### Step 9.6: Disaster Recovery Drill, Automated PITR & Resilience Verification (COMPLETED)
- **Scope:** Complete end-to-end disaster recovery drill on isolated target database with full schema and clinical asset restoration. Automated Point-In-Time Recovery (PITR) architecture and journal replay engine. Cryptographic cross-domain Recovery Consistency Manifest. Container provenance, CycloneDX SBOM verification, and Cosign image signing. 27-scenario failure injection and corruption test suite.
- **Dependencies:** Step 9.3 KMS/S3 & Step 9.4 PostgreSQL HA & Step 9.5 Observability.
- **Deliverables:**
  - Additive migration 047 (`20261127000200_audit_retention_policy_and_least_privilege`) with statutory policy schedules, RLS enforcement, and runtime role `DELETE` privilege revocation on governance tables.
  - `scripts/isolated-dr-restore.mjs` (Isolated database restoration with strict allowlist pattern `lamssa_isolated_recovery_*`, preflight check, sub-second archive validation, and post-restore RLS audits).
  - `scripts/backup-consistency-manifest.mjs` & `scripts/verify-recovery-consistency.mjs` (Cross-domain recovery manifest cryptographically linking PostgreSQL dumps, assets, KMS keys, and migration state via HMAC-SHA256).
  - `scripts/pitr-restore.mjs` (Local WAL transaction log replay engine with precision window $\le 5$s and target timestamp boundary enforcement).
  - `scripts/verify-image-signature.mjs` (Container image digest verification, Cosign ECDSA signature check, and CycloneDX SBOM validation).
  - `docs/sbom.cyclonedx.json` (Release Software Bill of Materials).
  - `.github/workflows/release-verification.yml` (Reproducible release and DR verification workflow).
  - `apps/api/test/phase-9-step-9-6-part-a-safety-gate.test.ts` (13 mandatory safety gate tests including live PostgreSQL negative tests; 100% pass rate).
  - `apps/api/test/phase-9-step-9-6-failure-injection.test.ts` (27 automated failure injection and corruption scenarios; 100% pass rate).
  - 6 new operational and architecture documents (`docs/phase-9-step-9-6-acceptance.md`, `docs/isolated-disaster-recovery-drill.md`, `docs/point-in-time-recovery.md`, `docs/backup-asset-consistency.md`, `docs/secure-release-and-artifact-signing.md`, `docs/recovery-failure-injection.md`).
- **Security Controls:** Absolute target database isolation; tamper-evident HMAC-SHA256 consistency manifests; AES-256-GCM AEAD ciphertext and AAD tenant binding verification; read-only root container filesystem simulation; supply chain Cosign image signing and SBOM provenance.
- **Measured Recovery Metrics:** Archive TOC verification RTO: 0.09s; snapshot restore RTO: 2.35s; PITR precision window $\le 5$s; snapshot RPO: 1–8 minutes; clinical asset RPO: 0.
- **Acceptance Criteria:** Dual release verdicts: Code Integration READY FOR STEP 9.7; Production Clinical Deployment NOT READY FOR PRODUCTION.
- **Git Commit Policy:** `feat(resilience): implement isolated disaster recovery and secure release verification`.

---

### Step 9.7: Final Production Readiness & Enterprise Operational Acceptance
- **Scope:** Conduct final multi-disciplinary acceptance review across release engineering, platform security, SRE, clinical safety, and regulatory compliance. Deliver independent dual verdicts.
- **Dependencies:** Steps 9.1 – 9.6 Complete.
- **Deliverables:**
  - `docs/phase-9-final-acceptance.md` (Comprehensive acceptance audit).
  - Formal Medical Director signed clearance certificate.
  - Regulatory onboarding clearance certificates (ZATCA, Wasfaty, Nphies).
  - Production Blocker Register final status review.
- **Security Controls:** Final review of production cloud IAM, KMS policies, network ingress boundaries, and audit logging.
- **Integration Tests:** Complete regression test suite execution (Unit, DB, Browser Smoke, Deployment, DR).
- **Acceptance Criteria:** Dual independent verdicts: Code Integration READY for main merge; Production Clinical Deployment status clearly adjudicated against cleared blockers.
- **Git Commit Policy:** `chore(release): finalize Phase 9 enterprise production readiness acceptance`.
