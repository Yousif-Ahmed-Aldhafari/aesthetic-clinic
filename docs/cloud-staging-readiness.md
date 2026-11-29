# Lamssa — Cloud Staging Readiness Architecture & Provider Verification

**Document Version:** 1.0.0  
**Status:** Staging Readiness Specification  
**Date:** 2026-11-28  
**Provider:** Google Cloud Platform (GCP)  
**Target Sovereign Region:** `me-central2` (Dammam, Kingdom of Saudi Arabia)  

---

## 1. Overview & Scope

This specification establishes the technical, operational, and security parameters required to prepare Lamssa for isolated staging provisioning in Google Cloud Dammam (`me-central2`).

> [!IMPORTANT] Non-Provisioning & Safety Invariant
> This milestone evaluates configuration contracts, provider validation, and environment isolation. It does **not** provision billable resources, acquire live domain names, issue public TLS certificates, or process patient data. Synthetic data and mock credentials are used exclusively.

---

## 2. Google Cloud Dammam (`me-central2`) Service Availability Matrix

All core services required by Lamssa are confirmed available in the sovereign Dammam region:

| Service / Capability | Regional Availability in `me-central2` | Regional vs Global Endpoint | Data Sovereignty & Residency Invariants |
| :--- | :--- | :--- | :--- |
| **Google Kubernetes Engine (GKE)** | **Available** (Standard & Autopilot) | Regional (`me-central2-a`, `b`, `c`) | Control plane and worker nodes remain strictly within KSA borders. |
| **Cloud SQL for PostgreSQL** | **Available** (PostgreSQL 14, 15, 16) | Regional (`me-central2`) | Cloud SQL Enterprise Plus multi-zone HA; zero cross-border replication. |
| **Cloud Key Management Service (Cloud KMS)** | **Available** (Software & Cloud HSM) | Regional KeyRings | FIPS 140-3 Level 3 HSM keys reside in `me-central2`. |
| **Secret Manager** | **Available** | Regional replication | Automatic replication restricted strictly to `me-central2`. |
| **Google Cloud Storage (GCS)** | **Available** (Standard, Nearline, Coldline) | Regional buckets (`me-central2`) | Enforced public access prevention; default CMEK; dual-region to non-KSA prohibited. |
| **Cloud Monitoring & Cloud Logging** | **Available** | Regional Log Router | Logs stream to regional BigQuery and regional GCS audit sinks. |
| **Virtual Private Cloud (VPC) & Cloud NAT** | **Available** | Regional subnets | Private Google Access; zero public IPs on backend databases. |
| **Artifact Registry** | **Available** | Regional repositories | Container images stored and signed in `me-central2`. |

---

## 3. Staging Environment Isolation Guarantees

The staging environment is strictly segregated from production across multiple isolation planes:

1. **Dedicated Project Isolation:** Staging runs within `lamssa-staging-sa`, with independent billing, resource quotas, and IAM policies.
2. **Dedicated VPC & Network Topology:** A private `/20` subnet (`10.100.0.0/20`) decoupled from production VPC peering.
3. **Dedicated Workload Identity Federation:** Kubernetes Service Accounts (`lamssa-api-sa`, `lamssa-migration-sa`, `lamssa-monitoring-sa`) bind exclusively to staging Google Service Accounts. Cross-project IAM role assumption is prohibited.
4. **Independent Cryptographic Keys:** Dedicated staging Cloud KMS KeyRing (`lamssa-staging-keyring`) with independent KEKs for clinical assets, databases, and secrets.
5. **Database & Schema Separation:** Staging runs on an independent Cloud SQL instance with separate credentials and zero replication linkage to production.
6. **Zero Live Patient Data:** Staging uses synthetic database fixtures only. Real patient records are prohibited.
7. **Zero Live External Integrations:** Government endpoints (ZATCA, Wasfaty, Nphies) are disabled by default (`FEATURE_*_INTEGRATION="false"`).

---

## 4. Kubernetes Deployment & Pod Security Standards

The 13 production Kubernetes manifests in `deploy/kubernetes/` comply with Kubernetes Restricted Pod Security Standards:
- `runAsNonRoot: true` and `runAsUser: 1000` (API) / `101` (Web).
- `readOnlyRootFilesystem: true` with ephemeral `emptyDir` for temporary files (`/tmp`).
- All Linux capabilities dropped (`drop: ["ALL"]`).
- `allowPrivilegeEscalation: false`.
- Network policies enforce `default-deny-all` with explicit ingress and egress port whitelisting.
- Ingress drops public access to operational telemetry (`/api/v1/metrics`).
