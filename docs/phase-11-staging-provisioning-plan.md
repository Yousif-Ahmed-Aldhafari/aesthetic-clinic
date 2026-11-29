# Lamssa Phase 11: Cloud Staging Provisioning Plan (GCP me-central2)

**Document Version:** 1.0.0  
**Phase:** Phase 11 — Production Infrastructure Activation, Clinical Governance Sign-Off & Launch Readiness  
**Target Cloud Region:** Google Cloud Platform `me-central2` (Dammam, Kingdom of Saudi Arabia)  
**IaC Tooling:** OpenTofu / Terraform (modules located in `infra/modules/`)  
**Target Environment:** Staging Sovereign Environment (`lamssa-staging-me2`)  
**Statutory Data Residency:** Kingdom of Saudi Arabia (Saudi PDPL Art. 29, Saudi MoH Health Data Regulations)  

---

## 1. Architecture Overview & Sovereign Placement

To ensure strict compliance with Saudi Arabian health data sovereignty mandates, all computational workloads, cryptographic keys, transactional databases, and object storage for Lamssa Staging are localized exclusively within Google Cloud's **`me-central2` (Dammam, KSA)** region.

```mermaid
flowchart TD
    subgraph Internet ["External Access (Controlled)"]
        CLINICIAN["Clinician Browser / Mobile"]
        GATEWAY["Gov Gateways (ZATCA / Nphies / Wasfaty)"]
    end

    subgraph GCP_Project ["GCP Project: lamssa-staging-me2 (me-central2)"]
        subgraph Cloud_Armor ["Edge Security & Load Balancing"]
            LB["Global External HTTPS Load Balancer\n+ Cloud Armor WAF Policies"]
        end

        subgraph VPC_Sovereign ["VPC: lamssa-vpc-staging (10.100.0.0/16)"]
            subgraph GKE_Subnet ["Subnet: gke-nodes-me2 (10.100.0.0/20)"]
                GKE["GKE Autopilot Cluster (Private)\nDatapath V2 (Cilium)\nPod Security: Restricted\nWorkload Identity"]
            end

            subgraph DB_Subnet ["Private Services Access (10.100.32.0/20)"]
                CSQL["Cloud SQL PostgreSQL 16 Enterprise Plus\nMulti-Zone HA (Primary: a, Standby: b)\nPrivate IP Only | CMEK Encrypted"]
                REDIS["Memorystore for Redis HA\nIn-Transit TLS | AUTH Enabled\nPrivate Service Access"]
            end

            NAT["Cloud NAT + Cloud Router\nStatic Egress IP\nStrict Outbound Whitelisting"]
        end

        subgraph Storage_Security ["Sovereign Security & Storage Tier"]
            KMS["Cloud KMS KeyRing (me-central2)\nCMEK Keys (Cloud SQL, GCS, DB Envelope)\nFIPS 140-3 Level 3 HSM"]
            GSM["Google Secret Manager (me-central2)\nDynamic Secret Injection via Workload Identity"]
            GCS["GCS CMEK Bucket: lamssa-clinical-assets-staging-me2\nUniform Bucket-Level Access\nPublic Access Prevention: Enforced"]
        end
    end

    CLINICIAN --> LB
    LB --> GKE
    GKE --> CSQL
    GKE --> REDIS
    GKE --> GCS
    GKE --> GSM
    GKE --> NAT
    NAT --> GATEWAY
    KMS -.-> CSQL
    KMS -.-> GCS
    KMS -.-> GKE
```

---

## 2. Virtual Private Cloud (VPC) & Network Topology

### 2.1 Subnet Allocation Schema
The VPC is configured with dedicated non-overlapping CIDR blocks designed for high isolation and zero public routability for internal data stores:

| Subnet Identifier | Primary CIDR | Purpose | Secondary CIDRs (Pods / Services) |
| :--- | :--- | :--- | :--- |
| `subnet-gke-staging-me2` | `10.100.0.0/20` | GKE Autopilot Nodes | Pods: `10.101.0.0/16`<br>Services: `10.102.0.0/20` |
| `subnet-bastion-me2` | `10.100.16.0/24` | IAP-secured Bastion / Runners | None |
| `psa-range-db-me2` | `10.100.32.0/20` | Private Service Access (Cloud SQL) | Reserved for Cloud SQL peered VPC |
| `psa-range-redis-me2` | `10.100.48.0/24` | Private Service Access (Redis) | Reserved for Memorystore Redis peering |

### 2.2 Egress Control & Cloud NAT
1. **Zero Direct Internet Ingress:** GKE node pools and Cloud SQL instances are provisioned without external public IP addresses (`enable_public_endpoint = false`).
2. **Deterministic Egress:** Outbound traffic from GKE pods (e.g., reaching government sandbox gateways or PagerDuty) routes through a managed **Cloud NAT gateway** backed by 2 reserved static IP addresses in `me-central2`.
3. **Network Policies:** Enforced via Datapath V2 (Cilium eBPF). Default deny-all ingress policy across all namespaces; explicit egress policies whitelisting Cloud SQL, Redis, and authorized external HTTPS endpoints.

---

## 3. Compute Tier: GKE Autopilot Sovereign Cluster

### 3.1 Cluster Configuration
The Kubernetes cluster is provisioned via the `infra/modules/gke` OpenTofu module using GKE Autopilot for automated security baseline management:
- **Cluster Name:** `lamssa-gke-staging-me2`
- **Location:** Regional `me-central2` (Control plane distributed across zones `me-central2-a`, `me-central2-b`, `me-central2-c`).
- **Release Channel:** `STABLE`
- **Networking:** Datapath V2 (Cilium eBPF network security and telemetry).
- **Private Cluster Mode:**
  - Control plane endpoint access: Private only (accessible strictly via authorized VPC subnets and Cloud Interconnect / VPN / Cloud Shell IAP).
  - Nodes have private IPs only.
- **Workload Identity:** Enabled (`lamssa-staging-me2.svc.id.goog`).
- **Pod Security Standards:** `Restricted` mode enforced cluster-wide (prohibits privileged containers, host networking, host namespaces, and requires non-root user execution).

---

## 4. Database & Cache Tier: Cloud SQL & Memorystore

### 4.1 Cloud SQL PostgreSQL 16 Enterprise Plus
- **Instance Identifier:** `lamssa-pgsql-staging-me2`
- **Database Engine:** PostgreSQL 16 (Enterprise Plus tier).
- **High Availability:** Multi-Zone HA (`REGIONAL`), with automated synchronous replication between `me-central2-a` (primary) and `me-central2-b` (standby).
- **Network Interface:** Private IP only via VPC Private Service Connect (PSA). Public IPv4 address is explicitly disabled.
- **Storage & Encryption:**
  - Storage Type: SSD (minimum 50 GB with automatic storage increase enabled up to 500 GB).
  - Storage Encryption: Customer-Managed Encryption Keys (CMEK) referencing Cloud KMS key `lamssa-kms-csql-me2`.
- **Database Flags:**
  - `rds.force_ssl = on` (Enforce TLS 1.3 for all client connections).
  - `log_connections = on` and `log_disconnections = on`.
  - `log_lock_waits = on` and `deadlock_timeout = 1000` (1 second).
  - `password_encryption = scram-sha-256`.
  - `shared_preload_libraries = pg_stat_statements, pgaudit`.
- **Automated Backup & Continuous WAL Archiving:**
  - Automated daily backups enabled with a 7-day retention window.
  - Continuous binary logging enabled, supporting Point-in-Time Recovery (PITR) to any second within the past 7 days.

### 4.2 Memorystore for Redis HA
- **Instance Identifier:** `lamssa-redis-staging-me2`
- **Tier:** `STANDARD_HA` (provides automated failover with an active primary and a warm replica across separate availability zones).
- **Capacity:** 2 GB memory capacity with `allkeys-lru` eviction policy.
- **Security:**
  - Transit Encryption: `SERVER_AUTHENTICATION` (TLS 1.2+ required).
  - Authentication: Redis AUTH token required (stored in Google Secret Manager).
  - Network: Private VPC access only.

---

## 5. Object Storage Tier: GCS CMEK Bucket

### 5.1 Bucket Specification
- **Bucket Name:** `lamssa-clinical-assets-staging-me2`
- **Location:** Regional `me-central2` (Dammam).
- **Storage Class:** `STANDARD`
- **Access Control:** Uniform Bucket-Level Access enabled (legacy ACLs permanently disabled).
- **Public Access Prevention:** `enforced` (prevents any bucket or object from being exposed to `allUsers` or `allAuthenticatedUsers`).
- **CMEK Encryption:** Bound to KMS key `lamssa-kms-gcs-me2`.
- **Object Versioning:** Enabled (preserves overwritten or deleted clinical assets for auditability).
- **Multi-Tenant Isolation:** Enforced at the application layer via cryptographic folder prefixes (`tenants/{clinicId}/records/{patientId}/...`).

---

## 6. Security, Key Custody & Identity Federation

### 6.1 Cloud KMS / HSM KeyRing Specification
- **KeyRing Identifier:** `lamssa-keyring-me2`
- **Location:** `me-central2`
- **Protection Level:** `HSM` (FIPS 140-3 Level 3 validated hardware security modules).
- **Key Hierarchy:**
  1. `lamssa-kms-csql-me2`: Symmetric encryption key for Cloud SQL database storage.
  2. `lamssa-kms-gcs-me2`: Symmetric encryption key for GCS clinical object storage.
  3. `lamssa-kms-envelope-me2`: Symmetric key for application-level clinical document envelope encryption.
  4. `lamssa-kms-cosign-me2`: Asymmetric EC-P256 key for container image supply-chain signing.
- **Rotation Period:** 90 days automatic rotation schedule.

### 6.2 Workload Identity Federation Mappings
Kubernetes Service Accounts (KSA) are cryptographically bound to Google Service Accounts (GSA) with strict least privilege:

| Kubernetes Service Account (KSA) | Google Cloud Service Account (GSA) | IAM Roles Assigned |
| :--- | :--- | :--- |
| `lamssa-api-sa` (Namespace: `staging`) | `gsa-staging-api@lamssa-staging-me2.iam.gserviceaccount.com` | `roles/cloudkms.cryptoKeyEncrypterDecrypter`<br>`roles/secretmanager.secretAccessor`<br>`roles/storage.objectAdmin` (on clinical bucket) |
| `lamssa-migrator-sa` (Namespace: `staging`) | `gsa-staging-migrator@lamssa-staging-me2.iam.gserviceaccount.com` | `roles/cloudsql.client`<br>`roles/secretmanager.secretAccessor` |
| `lamssa-worker-sa` (Namespace: `staging`) | `gsa-staging-worker@lamssa-staging-me2.iam.gserviceaccount.com` | `roles/pubsub.subscriber`<br>`roles/secretmanager.secretAccessor` |

---

## 7. Step-by-Step Provisioning Runbook (Step 11.2 Execution Guide)

Upon corporate authorization, Step 11.2 execution must strictly adhere to the following sequence:

```bash
# Phase 1: Environment & Project Authentication
gcloud auth login
gcloud config set project lamssa-staging-me2
gcloud config set compute/region me-central2

# Phase 2: OpenTofu Foundational VPC Provisioning
cd infra/modules/vpc
tofu init
tofu plan -var-file=staging.tfvars -out=vpc.tfplan
tofu apply vpc.tfplan

# Phase 3: Cloud KMS & Security Vault Provisioning
cd ../kms
tofu init
tofu plan -var-file=staging.tfvars -out=kms.tfplan
tofu apply kms.tfplan

# Phase 4: Data Tier Provisioning (Cloud SQL, Redis, GCS)
cd ../postgres
tofu init
tofu plan -var-file=staging.tfvars -out=csql.tfplan
tofu apply csql.tfplan

cd ../redis
tofu init
tofu plan -var-file=staging.tfvars -out=redis.tfplan
tofu apply redis.tfplan

cd ../gcs
tofu init
tofu plan -var-file=staging.tfvars -out=gcs.tfplan
tofu apply gcs.tfplan

# Phase 5: GKE Autopilot Cluster Provisioning & Workload Identity Binding
cd ../gke
tofu init
tofu plan -var-file=staging.tfvars -out=gke.tfplan
tofu apply gke.tfplan

# Phase 6: Post-Provisioning Validation
npm run staging:preflight
```

---

## 8. Rollback & Emergency Teardown Plan
In the event of an provisioning error, budget overrun, or security policy failure, the environment can be cleanly destroyed in reverse order:
1. `tofu destroy` on GKE module.
2. `tofu destroy` on Redis and Cloud SQL modules.
3. `tofu destroy` on GCS module (subject to retention locks).
4. `tofu destroy` on KMS and VPC modules.
5. All teardown actions are logged to the corporate audit ledger.
