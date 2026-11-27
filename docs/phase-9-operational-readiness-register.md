# Lamssa Phase 9: Operational Readiness Register & Production Cutover Prerequisites

**Document Version:** 1.0.0  
**Phase:** Phase 9 — Enterprise Infrastructure & Production Readiness  
**Step:** 9.7 — Final Infrastructure Acceptance & Verification  
**Auditor:** Principal Site Reliability Engineer & DevSecOps Lead  

---

## 1. Executive Summary

This register catalogs the comprehensive operational readiness state of Lamssa across **Compute, Storage, Database, Security, Observability, and Governance**. 

Every operational requirement is classified into one of four stages:
1. **IMPLEMENTED & LOCALLY VALIDATED:** Software code, IaC, migrations, and test suites are fully implemented and verified locally.
2. **INFRASTRUCTURE PENDING:** Requires live cloud provisioning (GCP project, billing, Cloud SQL, KMS, GKE).
3. **REGULATORY & LEGAL PENDING:** Requires formal certification and ministerial approvals (Saudi MOH, SFDA, NDMO).
4. **CLINICAL RATIFICATION PENDING:** Requires Medical Director and Clinical Governance Committee sign-off.

---

## 2. Operational Readiness Catalog

### Category A: Compute & Orchestration (GKE)
| ID | Operational Item | Implementation Status | Cutover Prerequisite |
| :--- | :--- | :--- | :--- |
| **OPS-CMP-01** | Kubernetes Manifests & PSS | IMPLEMENTED (12 manifests, Restricted PSS) | Provision GKE Autopilot cluster in `me-central2` |
| **OPS-CMP-02** | Container Image Builds | IMPLEMENTED (Distroless, non-root UID 10001) | Build production images via Cloud Build |
| **OPS-CMP-03** | Horizontal Pod Autoscaler | IMPLEMENTED (HPA min 3, max 20, CPU 70%) | Enable GKE metrics-server / Cloud Monitoring |
| **OPS-CMP-04** | Network Policies | IMPLEMENTED (Default deny, explicit ingress) | Verify GKE Datapath V2 / Calico enforcement |

### Category B: Database & Connection Management (Cloud SQL)
| ID | Operational Item | Implementation Status | Cutover Prerequisite |
| :--- | :--- | :--- | :--- |
| **OPS-DB-01** | Cloud SQL Instance Specification | IMPLEMENTED (OpenTofu module, Private IP) | Provision Cloud SQL Enterprise Plus (4 vCPU, 16GB) |
| **OPS-DB-02** | High Availability & Regional Failover | IMPLEMENTED (Multi-zone HA configuration) | Execute live Cloud SQL failover drill |
| **OPS-DB-03** | Connection Pooling & Multiplexing | IMPLEMENTED & VERIFIED (7 pooling tests pass) | Deploy PgBouncer sidecar or Cloud SQL Auth Proxy |
| **OPS-DB-04** | Point-in-Time Recovery (PITR) | IMPLEMENTED & VERIFIED (WAL replay verified) | Enable automated 7-day WAL backups in Cloud SQL |
| **OPS-DB-05** | Migration Lifecycle Decoupling | IMPLEMENTED (Pre-deployment Kubernetes Job) | Configure CI/CD release pipeline with migration gate |

### Category C: Cryptographic Custody & Storage (Cloud KMS & GCS)
| ID | Operational Item | Implementation Status | Cutover Prerequisite |
| :--- | :--- | :--- | :--- |
| **OPS-SEC-01** | Cloud KMS Cloud HSM KeyRing | IMPLEMENTED (Envelope encryption provider) | Create Cloud HSM KeyRing in `me-central2` |
| **OPS-SEC-02** | Secret Manager Integration | IMPLEMENTED (SecretManagerProvider adapter) | Populate production secrets in Secret Manager |
| **OPS-SEC-03** | Clinical Asset Storage (GCS) | IMPLEMENTED (GcsObjectStorageProvider) | Provision CMEK-encrypted GCS bucket with Bucket Lock |
| **OPS-SEC-04** | Container Image Signing | IMPLEMENTED & VERIFIED (Cosign & CycloneDX) | Configure Cloud KMS signing key in CI/CD pipeline |

### Category D: Observability & Incident Response
| ID | Operational Item | Implementation Status | Cutover Prerequisite |
| :--- | :--- | :--- | :--- |
| **OPS-OBS-01** | Transactional Outbox Alerting | IMPLEMENTED & VERIFIED (`SKIP LOCKED` leasing) | Configure PagerDuty / Opsgenie webhook endpoints |
| **OPS-OBS-02** | PHI-Safe Logging & Tracing | IMPLEMENTED & VERIFIED (Regex sanitizer, W3C) | Stream logs to Cloud Logging with exclusion filters |
| **OPS-OBS-03** | Prometheus Metrics & Dashboards | IMPLEMENTED (Low-cardinality OpenTelemetry) | Connect Managed Prometheus to Grafana instance |
| **OPS-OBS-04** | Security Incident Escalation | IMPLEMENTED (Automated P1 incident triggers) | Establish 24/7 SRE on-call rotation schedule |

### Category E: Disaster Recovery & Business Continuity
| ID | Operational Item | Implementation Status | Cutover Prerequisite |
| :--- | :--- | :--- | :--- |
| **OPS-DR-01** | Cold Snapshot Backup & Decryption | IMPLEMENTED & VERIFIED (AES-256-GCM authenticated) | Configure automated scheduled daily export |
| **OPS-DR-02** | Isolated Database Recovery Runbook | IMPLEMENTED & VERIFIED (10.22s full restore) | Conduct formal recovery drill on staging cluster |
| **OPS-DR-03** | Cross-Domain Recovery Manifest | IMPLEMENTED & VERIFIED (HMAC-SHA256 manifest) | Bind DB snapshots, asset archives, and KMS keys |
| **OPS-DR-04** | Secondary Region Recovery | IMPLEMENTED (IaC module for secondary region) | Reserve cold DR capacity in `me-central1` |

### Category F: Clinical Governance & Regulatory Compliance
| ID | Operational Item | Implementation Status | Cutover Prerequisite |
| :--- | :--- | :--- | :--- |
| **OPS-REG-01** | Saudi MOH Data Residency | IMPLEMENTED (Dammam `me-central2` regional lock) | Obtain MOH Telehealth & EHR Platform License |
| **OPS-REG-02** | SFDA Medical Software Classification | IMPLEMENTED (Audit logs, clinical decision rules) | Submit SFDA Class II Software as a Medical Device dossier |
| **OPS-REG-03** | Clinical Audit Retention Policies | IMPLEMENTED (Migration 047 statutory policies) | Ratify retention schedule with Legal & Compliance |
| **OPS-REG-04** | Medical Director Final Approval | NOT APPLICABLE IN SOFTWARE | Formal written authorization from Medical Director |

---

## 3. Operational Cutover Decision Protocol

Production deployment must follow this strict 5-stage sequential cutover protocol:

```mermaid
flowchart TD
    S1["Stage 1: Local Code Integration\n(Merge Phase 9 into main)"] --> S2["Stage 2: Staging Cloud Provisioning\n(OpenTofu apply in staging)"]
    S2 --> S3["Stage 3: Staging Disaster Recovery Drill\n(Restore & WAL PITR verification)"]
    S3 --> S4["Stage 4: Regulatory & Clinical Ratification\n(MOH/SFDA licenses & Medical Director)"]
    S4 --> S5["Stage 5: Production Cloud Cutover\n(Live traffic activation)"]
```

**Current Stage:** **Stage 1 (Local Code Integration Acceptance)**.  
Stages 2 through 5 remain strictly unauthorized and blocked.
