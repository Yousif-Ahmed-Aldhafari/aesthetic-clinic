# Lamssa Phase 11: Cloud Staging Infrastructure Security & Threat Model

**Document Version:** 1.0.0  
**Phase:** Phase 11 — Production Infrastructure Activation, Clinical Governance Sign-Off & Launch Readiness  
**Target Environment:** Staging Sovereign Project (`lamssa-staging-sa`)  
**Target Cloud Region:** Google Cloud Platform `me-central2` (Dammam, Kingdom of Saudi Arabia)  
**Security Frameworks:** Saudi NCA ECC-1:2018 (Essential Cybersecurity Controls); Saudi NCA CSCC-1:2019 (Cloud Security); Saudi PDPL Art. 15, 29; CIS Google Cloud Foundations Benchmark v1.3; Zero Trust Architecture (NIST SP 800-207)  

---

## 1. Sovereign Regional Architecture & GCP Service Verification

All infrastructure components for the Lamssa Staging environment are localized exclusively within Google Cloud's **`me-central2` (Dammam, KSA)** region to guarantee national health data sovereignty.

### 1.1 Regional Service Availability & Configuration Constraints (`me-central2`)

| Google Cloud Service | Regional Availability | Multi-Zone Placement | Enforced Security Constraints |
| :--- | :---: | :---: | :--- |
| **GKE Autopilot** | Supported | Zones `a`, `b`, `c` | Datapath V2 (Cilium eBPF), private control plane endpoint, Restricted Pod Security Standards, Workload Identity. |
| **Cloud SQL PostgreSQL 16** | Supported | Primary `a`, Standby `b` | Enterprise Plus tier, Multi-Zone HA, Private IP only, SCRAM-SHA-256, CMEK storage, SSL ENCRYPTED_ONLY. |
| **Cloud KMS** | Supported | Regional KeyRing | FIPS 140-3 Level 3 HSM, automatic 90-day rotation, dual-custody access. |
| **Cloud HSM** | Supported | Regional KeyRing | Hardware-backed keys for CMEK (Cloud SQL, GCS, envelope encryption). |
| **Secret Manager** | Supported | Regional replication | User-managed replicas restricted to `me-central2`, CMEK encrypted, dynamic runtime injection. |
| **Cloud Storage (GCS)** | Supported | Regional `me-central2` | Uniform Bucket-Level Access, Public Access Prevention enforced, CMEK encrypted, object versioning enabled. |
| **Memorystore for Redis** | Supported | Primary `a`, Replica `b` | Standard HA tier, Private Service Access, in-transit TLS, Redis AUTH token. |
| **Artifact Registry** | Supported | Regional `me-central2` | Private OCI repository, Cosign signature verification, vulnerability scanning on push. |
| **Cloud NAT & Cloud Router** | Supported | Regional `me-central2` | 2 reserved static external IPs, strict outbound routing, zero direct internet ingress. |
| **Cloud Armor** | Supported | Global Load Balancer | OWASP Top 10 rule baseline, KSA geo-fencing, adaptive rate limiting. |
| **Cloud Logging / Monitoring** | Supported | Regional project | PHI-sanitized log sink export to BigQuery, low-cardinality Prometheus metrics. |

> [!NOTE]
> **Regional Constraint Note on Data Residency:**
> Google Cloud currently operates a single region in Saudi Arabia (`me-central2` Dammam). A secondary GCC region exists in Qatar (`me-central1` Doha). However, under Saudi PDPL Art. 29 and Saudi Ministry of Health regulations, patient identifiable data and clinical assets cannot cross international borders without SDAIA authorization. Consequently, **all primary, standby, and backup storage remain strictly contained within `me-central2` across its 3 independent availability zones**.

---

## 2. Network Topology & CIDR Allocation Schema

The staging virtual network is engineered under a strict **Zero Trust Default-Deny Architecture**:

```mermaid
flowchart TD
    subgraph WAN ["External Internet / Edge Network"]
        INTERNET["Public Internet / Clinician Browser"]
        GOV["Gov Gateways (ZATCA, Wasfaty, Nphies Sandbox)"]
    end

    subgraph GCP_EDGE ["Edge DMZ & Cloud Armor"]
        GLB["Google Cloud External Application Load Balancer\n+ Cloud Armor WAF & SSL Termination (TLS 1.3)"]
    end

    subgraph VPC_STAGING ["VPC: lamssa-vpc-staging (10.100.0.0/16)"]
        subgraph GKE_SUBNET ["Subnet: gke-nodes (10.100.0.0/20)"]
            INGRESS["Caddy Ingress Reverse Proxy Pods\nNamespace: lamssa-staging"]
            API["API Microservice Pods\nUID 1000 | Read-Only FS"]
            WEB["Web Static Frontend Pods\nUID 1000 | Read-Only FS"]
        end

        subgraph PEERED_DB ["Private Services Access (10.100.32.0/20)"]
            CSQL["Cloud SQL PostgreSQL 16 Enterprise Plus\nPrivate IP Only (10.100.32.x)\nMulti-Zone HA | CMEK Encrypted"]
            REDIS["Memorystore Redis HA (10.100.48.x)\nIn-Transit TLS | AUTH Token"]
        end

        NAT["Cloud NAT + Cloud Router\nStatic IPs: 2 reserved\nStrict Outbound Whitelisting"]
    end

    subgraph SOVEREIGN_CUSTODY ["Sovereign Security & Storage Services"]
        KMS["Cloud KMS / HSM KeyRing\nme-central2 | FIPS 140-3 Level 3"]
        GSM["Google Secret Manager\nme-central2 | CMEK Encrypted"]
        GCS["GCS CMEK Bucket\nlamssa-clinical-assets-staging-sa"]
    end

    INTERNET --> GLB
    GLB --> INGRESS
    INGRESS --> API
    INGRESS --> WEB
    API --> CSQL
    API --> REDIS
    API --> GCS
    API --> GSM
    API --> NAT
    NAT --> GOV
    KMS -.-> CSQL
    KMS -.-> GCS
    KMS -.-> GSM
```

### 2.1 CIDR Breakdown & Network Segmentation
- **VPC Address Space:** `10.100.0.0/16`
- **GKE Node Pool Subnet:** `10.100.0.0/20` (Supports up to 4,096 node IPs).
  - Secondary Range (Pods): `10.101.0.0/16` (Supports up to 65,536 pod IPs).
  - Secondary Range (Services): `10.102.0.0/20` (Supports up to 4,096 cluster service IPs).
- **Private Services Access (Cloud SQL):** `10.100.32.0/20` (Allocated via VPC Peering; no public IPv4).
- **Private Services Access (Memorystore Redis):** `10.100.48.0/24` (Allocated via VPC Peering; internal only).
- **Bastion / Runner Subnet (IAP only):** `10.100.16.0/24`.

---

## 3. Threat Model (STRIDE Methodology) & Zero-Trust Mitigations

| Threat Category | Identified Attack Vector | Platform Technical Mitigation |
| :--- | :--- | :--- |
| **Spoofing Identity** | Clinician credential theft; forged JWT session tokens; tenant context spoofing. | - Dual-factor authentication (TOTP MFA enforced on clinicians).<br>- Session revocation checked against database/Redis on every request.<br>- Transaction-local PostgreSQL session GUCs (`is_local = true`) cryptographically verified by `context_allows()`. |
| **Tampering with Data** | Unauthorized modification of medical orders, treatment plans, or audit records. | - PostgreSQL Row-Level Security (`FORCE ROW LEVEL SECURITY`) on all 182 tables.<br>- Runtime database role denied `UPDATE`/`DELETE` on `AuditTrail` and `AuditLegalHold`.<br>- Continuous cryptographic hash chaining for invoices (PIH SHA-256) and audit batches (HMAC-SHA256). |
| **Repudiation** | Clinician denies placing a high-risk medication order or amending medical notes. | - Immutable audit ledger with authenticated actor UUID, clinic UUID, timestamp, and SHA-256 state delta.<br>- Clinical order overrides require mandatory structured justification selection logged permanently. |
| **Information Disclosure** | Cross-tenant data leakage; PHI exposure in logs; accidental public storage access. | - Multi-tenant schema isolation enforced by RLS at the kernel level.<br>- Automated in-flight log sanitization (`PhiDataSanitizer`) masking National IDs, phone numbers, and clinical text.<br>- GCS `public_access_prevention = "enforced"` and Uniform Bucket-Level Access preventing public exposure. |
| **Denial of Service** | Volumetric HTTP flooding; PostgreSQL connection pool starvation. | - Cloud Armor DDoS mitigation and IP rate limiting at the edge.<br>- Standalone PgBouncer connection multiplexing defending PostgreSQL against pool exhaustion.<br>- Kubernetes PodDisruptionBudgets and HorizontalPodAutoscalers guaranteeing pod availability. |
| **Elevation of Privilege** | Container breakout; compromised microservice pod acquiring GCP root privileges. | - GKE Restricted Pod Security Standards (`runAsNonRoot: true`, unprivileged UID 1000, `readOnlyRootFilesystem: true`, capabilities dropped).<br>- Workload Identity Federation binding pods strictly to narrow Google Service Accounts with least-privilege IAM roles.<br>- Database runtime role explicitly denied DDL permissions (`CREATE`, `ALTER`, `DROP`). |

---

## 4. Identity & Access Management: Workload Identity Federation

No static service account keys (`.json` private keys) are permitted anywhere within the staging infrastructure. All identity federation is handled dynamically via **Google Cloud Workload Identity Federation**:

```
Kubernetes Service Account (KSA)                Google Cloud Service Account (GSA)
lamssa-api-sa (lamssa-staging)        -->      gsa-staging-api@lamssa-staging-sa.iam.gserviceaccount.com
lamssa-migration-sa (lamssa-staging)  -->      gsa-staging-migrator@lamssa-staging-sa.iam.gserviceaccount.com
lamssa-monitoring-sa (lamssa-staging) -->      gsa-staging-monitoring@lamssa-staging-sa.iam.gserviceaccount.com
```

### Least-Privilege IAM Role Assignments:
1. **`gsa-staging-api`:**
   - `roles/cloudkms.cryptoKeyEncrypterDecrypter` (Restricted strictly to `lamssa-kms-envelope-me2`).
   - `roles/secretmanager.secretAccessor` (Restricted to staging secrets).
   - `roles/storage.objectUser` (Restricted to bucket `lamssa-clinical-assets-staging-sa`).
   - `roles/cloudsql.client` (Allows connecting through Cloud SQL Auth Proxy).
2. **`gsa-staging-migrator`:**
   - `roles/cloudsql.client`.
   - `roles/secretmanager.secretAccessor` (For fetching migration credentials).
   - Zero access to Cloud KMS envelope keys or GCS clinical buckets.
3. **`gsa-staging-monitoring`:**
   - `roles/monitoring.metricWriter`.
   - `roles/logging.logWriter`.
