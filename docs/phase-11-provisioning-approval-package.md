# Lamssa Phase 11: Staging Cloud Provisioning Approval Package

**Document Version:** 1.0.0  
**Phase:** Phase 11 — Production Infrastructure Activation, Clinical Governance Sign-Off & Launch Readiness  
**Target Environment:** Staging Sovereign Project (`lamssa-staging-sa`)  
**Target Cloud Region:** Google Cloud Platform `me-central2` (Dammam, Kingdom of Saudi Arabia)  
**Governance Boundary:** Approval Package Only. **Zero cloud resources may be provisioned in Step 11.2.** Provisioning requires explicit, written human authorization.  

---

## 1. Provisioning Governance & Boundary Statement

This package constitutes the formal submission for authorization to provision the Lamssa Cloud Staging Environment in Google Cloud `me-central2`.

> [!CAUTION]
> **STRICT EXECUTION BOUNDARY:**
> 1. Approval of this document or completion of Step 11.2 does **NOT** authorize applying OpenTofu plans, enabling cloud billing, or provisioning live resources.
> 2. Live cloud provisioning is strictly deferred to future authorized execution (Step 11.3 / 11.4).
> 3. AI agents and automated pipelines are legally and technically prohibited from self-authorizing cloud provisioning.

---

## 2. Target Project & Billing Specifications

| Specification Item | Target Parameter | Governance Compliance |
| :--- | :--- | :---: |
| **GCP Project ID** | `lamssa-staging-sa` | Sovereign isolated project; zero production overlap |
| **Billing Account** | Corporate Master Billing Account (Saudi Aramco / Google Cloud KSA) | Approved enterprise payment profile |
| **Regional Location** | `me-central2` (Dammam, Kingdom of Saudi Arabia) | Mandatory Saudi PDPL Art. 29 Data Residency |
| **Authorized Monthly Cap** | **\$1,500.00 USD (5,625.00 SAR)** including 15% KSA VAT | Strict financial threshold |
| **Operational Ceiling** | **\$2,000.00 USD (7,500.00 SAR)** | Circuit breaker trigger |

---

## 3. Services to be Provisioned & Technical Baselines

| Service Component | Sizing & Configuration | Security Hardening Baseline |
| :--- | :--- | :--- |
| **VPC Network** | Dedicated VPC `lamssa-vpc-staging` (`10.100.0.0/16`) | Zero public IPs for database/GKE; Cloud NAT with 2 static external IPs. |
| **GKE Autopilot** | Regional cluster in `me-central2` (Zones `a`, `b`, `c`) | Datapath V2 (Cilium); private control plane; Restricted Pod Security Standards. |
| **Cloud SQL PostgreSQL 16** | Enterprise Plus `db-custom-2-8`, Multi-Zone HA (`a` & `b`) | Private IP only; SCRAM-SHA-256; CMEK encryption; continuous WAL archiving. |
| **Memorystore for Redis** | Standard HA tier (2 GB capacity) | Multi-zone failover; Private Service Access; in-transit TLS; AUTH token. |
| **Cloud KMS & Cloud HSM** | KeyRing `lamssa-keyring-me2` with 4 HSM keys | FIPS 140-3 Level 3 hardware custody; automated 90-day key rotation. |
| **Secret Manager** | Regional secrets replicated strictly within `me-central2` | CMEK encrypted; dynamic runtime retrieval via Workload Identity. |
| **Google Cloud Storage** | Bucket `lamssa-clinical-assets-staging-sa` | Uniform Bucket-Level Access; Public Access Prevention: enforced; CMEK. |
| **Cloud Armor & LB** | Regional Application Load Balancer + WAF Policy | OWASP Top 10 rules; IP rate limiting; TLS 1.3 termination. |

---

## 4. IAM & Workload Identity Changes

All runtime privileges are bound through Workload Identity Federation; zero static service account keys (`.json`) are generated:

| Kubernetes Service Account (KSA) | Google Cloud Service Account (GSA) | Assigned IAM Roles |
| :--- | :--- | :--- |
| `lamssa-api-sa` (Namespace: `lamssa-staging`) | `gsa-staging-api@lamssa-staging-sa.iam.gserviceaccount.com` | `roles/cloudkms.cryptoKeyEncrypterDecrypter`<br>`roles/secretmanager.secretAccessor`<br>`roles/storage.objectUser`<br>`roles/cloudsql.client` |
| `lamssa-migration-sa` (Namespace: `lamssa-staging`) | `gsa-staging-migrator@lamssa-staging-sa.iam.gserviceaccount.com` | `roles/cloudsql.client`<br>`roles/secretmanager.secretAccessor` |
| `lamssa-monitoring-sa` (Namespace: `lamssa-staging`) | `gsa-staging-monitoring@lamssa-staging-sa.iam.gserviceaccount.com` | `roles/monitoring.metricWriter`<br>`roles/logging.logWriter` |

---

## 5. Security Risks & Mitigations

1. **Risk of Accidental Data Exposure:**
   - *Mitigation:* Database and cache instances are provisioned without public IPv4 addresses; GCS public access prevention is enforced at the organization and bucket level.
2. **Risk of Cross-Border Data Transfer:**
   - *Mitigation:* OpenTofu configuration strictly hardcodes `region = "me-central2"` and rejects multi-region GCS or cross-border replication.
3. **Risk of Financial Overrun:**
   - *Mitigation:* Multi-tier alerts at \$1,500 (75%) and \$1,800 (90%), with automated scale-to-zero circuit breaker at \$2,000 (100%).

---

## 6. Execution Runbook & Verification Steps (For Future Authorized Execution)

When explicit written authorization is granted, provisioning must follow this verified sequence:

```bash
# Step 1: Project & Billing Authentication
gcloud auth login
gcloud config set project lamssa-staging-sa
gcloud config set compute/region me-central2

# Step 2: OpenTofu Foundational Orchestration
cd infra/environments/staging
tofu init
tofu plan -out=staging.tfplan
tofu apply staging.tfplan

# Step 3: Post-Provisioning Validation
npm run staging:preflight
```

---

## 7. Emergency Rollback & Decommissioning Plan

In the event of an provisioning defect, security finding, or billing anomaly:
1. Immediately run:
   ```bash
   cd infra/environments/staging
   tofu destroy -auto-approve
   ```
2. Verify in Google Cloud Console that all compute instances, disks, and database instances in `lamssa-staging-sa` are terminated.
3. Post incident report to `#ops-infrastructure` Slack channel.

---

## 8. Formal Human Approval Record

| Role / Authority | Designated Individual | Status | Signature / Date |
| :--- | :--- | :---: | :--- |
| **Principal Cloud Infrastructure Architect** | Lead Cloud Architect | **RECOMMENDED** | ____________________ Date: ________ |
| **Chief Information Security Officer (CISO)**| CISO / Security Architect | **RECOMMENDED** | ____________________ Date: ________ |
| **Corporate FinOps / Finance Lead** | Finance Operations Director | **PENDING** | ____________________ Date: ________ |
| **Executive Sponsor & Steering Committee** | Program Director | **PENDING** | ____________________ Date: ________ |

**Final Step 11.2 Status:** **READY FOR AUTHORIZATION (Awaiting Corporate Human Sign-Off)**
