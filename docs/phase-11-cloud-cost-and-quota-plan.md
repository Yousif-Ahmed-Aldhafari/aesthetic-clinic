# Lamssa Phase 11: Cloud Cost Modeling, Quota Management & Budget Governance

**Document Version:** 1.0.0  
**Phase:** Phase 11 — Production Infrastructure Activation, Clinical Governance Sign-Off & Launch Readiness  
**Target Cloud Region:** Google Cloud Platform `me-central2` (Dammam, Kingdom of Saudi Arabia)  
**Currency:** USD ($)  
**Governance Scope:** Pre-Launch Staging Qualification & Production Runway Forecasting  

---

## 1. Executive Cost Governance Summary

To support sovereign clinical qualification while maintaining fiscal discipline, Lamssa enforces strict cost modeling and automated budget controls in Google Cloud `me-central2` (Dammam).

### Core Financial Controls
1. **Zero Billable Provisioning without Corporate Sign-off:** No cloud resources may be provisioned prior to explicit Step 11.2 corporate authorization.
2. **Automated Budget Ceilings:** Multi-tier budget notifications at 75% ($1,500), 90% ($1,800), and a hard circuit breaker at 100% ($2,000) for staging workloads.
3. **Automated Resource Optimization:** Idle staging scale-to-zero / minimum replicas outside operational testing windows (20:00 to 07:00 AST).

---

## 2. Reconciled Itemized Monthly Cost Breakdown: Staging Baseline vs Production Runway

The table below provides the reconciled FinOps model based on published Google Cloud pricing for **`me-central2` (Dammam, KSA)**:

| Infrastructure Component | Staging Specification & Sizing | Staging Base / Mo ($) | Production Specification | Production Base / Mo ($) | Pricing Reference & Cost Drivers |
| :--- | :--- | :---: | :--- | :---: | :--- |
| **GKE Autopilot Compute & Cluster** | 4 vCPU, 16 GB RAM baseline + Cluster Management Fee ($74.40) | \$260.55 | 16 vCPU, 64 GB RAM baseline (HPA up to 32 vCPU) + Cluster Fee | \$819.00 | Autopilot per-pod pricing ($0.0440/vCPU-hr, $0.0048/GB-hr) + $0.10/hr cluster management fee. |
| **Cloud SQL PostgreSQL 16** | Enterprise Plus, `db-custom-2-8` (2 vCPU, 8 GB RAM), Multi-Zone HA, 50 GB SSD | \$396.50 | Enterprise Plus, `db-custom-4-16` (4 vCPU, 16 GB RAM), Multi-Zone HA, 250 GB SSD | \$835.00 | Enterprise Plus HA multiplier (2x compute/RAM), SSD storage ($0.204/GB-mo), backup retention. |
| **Memorystore for Redis** | Standard HA (1 Primary, 1 Replica), 2 GB capacity | \$140.16 | Standard HA, 5 GB capacity with auto-failover | \$350.40 | Multi-zone high-availability tier in `me-central2` (~$0.096/GB-hr). |
| **Cloud KMS & Cloud HSM** | 4 HSM keys (FIPS 140-3 Level 3) + crypto operations | \$21.60 | 8 HSM keys + ~1.5M crypto operations | \$65.00 | HSM key custody ($5.00/key/month) + envelope crypto operations ($0.03/10k ops). |
| **Google Cloud Storage (GCS)** | 100 GB Standard CMEK storage + API Class A/B ops | \$2.63 | 2 TB Standard CMEK storage + 1 TB WORM archive | \$52.00 | Regional standard storage in `me-central2` ($0.023/GB-mo) + Class A ($0.05/10k) & B ($0.004/10k). |
| **Google Secret Manager** | 15 secrets, ~100,000 payload access operations | \$1.20 | 35 secrets, ~500,000 payload operations | \$3.60 | Active secret versions ($0.06/mo) + runtime fetch operations ($0.03/10k ops). |
| **Networking & Cloud NAT** | Cloud NAT gateway, 2 static external IPs, 50 GB outbound | \$46.15 | Cloud NAT, 4 static IPs, ~500 GB outbound + Cloud Armor | \$115.00 | NAT gateway uptime ($0.045/hr) + 2 static IPs ($0.005/hr/IP) + regional data processing. |
| **Cloud Armor WAF** | Standard WAF policy (5 rules) + 1M web requests | \$10.75 | Advanced WAF (adaptive rate limiting, KSA geo-fencing) | \$65.00 | Standard policy ($5/mo) + rules ($1/rule/mo) + request inspection ($0.75/million). |
| **Cloud Logging & Monitoring** | 30 GB ingestion (within 50 GB free tier) + metric series | \$25.00 | 150 GB ingestion + BigQuery audit export | \$120.00 | Prometheus metric time-series beyond free tier + BigQuery audit storage/query. |
| **Disaster Recovery Storage** | Continuous WAL archiving + ephemeral DR drill buffer | \$38.05 | Continuous WAL stream + cross-region backup replica | \$140.00 | GCS coldline WAL storage ($0.012/GB-mo) + snapshot retention + 48h DR instance run. |
| **DevSecOps / CI Pipeline** | Artifact Registry (30 GB images, Cosign signatures) | \$8.00 | Artifact Registry + Vulnerability Scanning + SLSA Attestation | \$35.00 | Storage ($0.10/GB-mo) + automated vulnerability analysis. |
| **Direct Service Subtotal** | Subtotal before contingency and taxes | **\$950.59** | Subtotal before contingency and taxes | **\$2,600.00** | Direct GCP usage in `me-central2`. |
| **Contingency Buffer (25%)** | Unplanned compute spikes / DR drill execution | \$250.00 | Scaling buffer & emergency capacity | \$400.00 | Intensive disaster recovery drills and load testing buffer. |
| **Pre-Tax Subtotal** | Direct Services + Contingency Buffer | **\$1,200.59** | Direct Services + Contingency Buffer | **\$3,000.00** | Net taxable cloud expenditure. |
| **Saudi Value Added Tax (15%)**| Statutory KSA VAT under ZATCA digital service rules | **\$180.09** | Statutory KSA VAT under ZATCA digital service rules | **\$450.00** | 15% VAT on cross-border cloud and digital services. |
| **TOTAL RECONCILED MONTHLY** | — | **\$1,380.68 / mo**<br>*(~5,178 SAR)* | — | **\$3,450.00 / mo**<br>*(~12,938 SAR)* | Comprehensive fully-sovereign healthcare architecture. |

> [!NOTE]
> **FinOps Arithmetic Reconciliation:**
> In the initial Step 11.1 draft, an unrounded sum of \$1,385 was cited alongside a rounded total of \$1,485 without explicit tax modeling.
> The reconciled model itemizes all components with official Google Cloud rates for `me-central2`, accounts for GKE cluster fees ($74.40/mo), Cloud SQL Enterprise Plus HA multipliers (2x), and incorporates the mandatory **15% Saudi VAT**, establishing a verified baseline of **\$1,380.68 / month (5,178 SAR / month)**. A conservative planning figure of **\$1,450 / month (5,438 SAR / month)** is recommended for procurement authorization.

---

## 3. Google Cloud Regional Resource Quotas (me-central2)

Before provisioning resources in `me-central2`, the project must request and verify the following minimum regional quota allocations:

| Quota Identifier | Service | Staging Minimum Required | Production Requirement | Purpose |
| :--- | :--- | :---: | :---: | :--- |
| `CPUS_ALL_REGIONS` | Compute Engine | 32 | 128 | Aggregate compute quota for GKE node pools |
| `IN_USE_ADDRESSES` | Compute Engine | 8 | 24 | Static external IPs for Cloud NAT, VPN, and Load Balancers |
| `DISKS_TOTAL_GB` | Compute Engine | 500 GB | 5,000 GB | Persistent disks for GKE stateful sets and log buffers |
| `cloudsql.googleapis.com/instances` | Cloud SQL | 4 | 8 | Primary, standby, and isolated DR drill instances |
| `cloudsql.googleapis.com/cpus` | Cloud SQL | 8 | 32 | Database vCPU allocation |
| `cloudsql.googleapis.com/disk_total_gb` | Cloud SQL | 500 GB | 2,000 GB | High-performance SSD storage for PostgreSQL |
| `redis.googleapis.com/instances` | Memorystore | 2 | 4 | Redis caching instances |
| `cloudkms.googleapis.com/hsm_keys` | Cloud KMS | 10 | 25 | Hardware-backed cryptographic keys |

---

## 4. Multi-Tier Budget Alerting & Spend Risk Mitigation

> [!WARNING]
> **Provider-Level Spend Cap Constraints & Budget Safety Realities:**
> Google Cloud Billing Budgets are **monitoring and alerting mechanisms**, NOT guaranteed provider-level hard spending caps.
> 1. **Usage Reporting Latency:** Google Cloud billing telemetry experiences an inherent latency of several hours (up to 24–48 hours for certain services). Billed usage may exceed budget thresholds before notifications fire.
> 2. **Stateful Services Incur Continuous Costs:** Scaling application pods to zero replicas suppresses dynamic compute costs, but does **not** stop stateful charges. Cloud SQL storage and instance reservations, GCS stored objects, Cloud KMS HSM key custody (\$5.00/key/month), and reserved static IP addresses continue billing even when the application is idle.
> 3. **Prohibition on Automated Billing Disabling:** Programmatically disabling billing on the project (`billingAccounts.projects.update`) causes Google Cloud to immediately schedule all project resources (including databases and storage buckets) for destruction, causing irreversible data loss and audit continuity failure.
> 4. **Verdict on Spend Caps:** Provider-level hard spending caps are not supported for arbitrary Cloud SQL / GKE workloads in GCP without specialized reseller agreements. Therefore, the **\$2,000 monthly ceiling is strictly a risk-management and operational alerting circuit breaker**, rather than an automated financial guarantee.

```mermaid
flowchart LR
    SPEND["Live Cloud Billing Telemetry\n(Ingestion Latency: 2-24h)"] --> T1["75% ($1,500)\nAdvisory Notification"]
    SPEND --> T2["90% ($1,800)\nWarning & Escalation"]
    SPEND --> T3["100% ($2,000)\nOperational Circuit Breaker"]

    T1 --> SLACK["Slack #ops-billing Alert\nEmail to FinOps & DevSecOps"]
    T2 --> PAGER["PagerDuty High-Priority Page\nDevSecOps On-Call Review"]
    T3 --> FUNCTION["Cloud Function: Circuit Breaker\nScale Non-Essential Test Pods to 0\nSuspend Batch Background Jobs\n(Retain DB & KMS for Integrity)"]
```

### 4.1 Alert Threshold Details & Operational Procedures
1. **Tier 1 (75% of Budget — \$1,500 USD):**
   - Notification sent via email to FinOps Lead and DevSecOps Lead.
   - Automated notification posted to Slack `#ops-billing`.
   - Action: Review resource scaling metrics, ephemeral storage accumulation, and active DR instances.
2. **Tier 2 (90% of Budget — \$1,800 USD):**
   - High-priority incident paged to DevSecOps on-call via PagerDuty.
   - Action: Conduct immediate audit of high-cost services (Cloud SQL, GKE node autoscaling, Cloud NAT egress).
3. **Tier 3 (100% of Budget — \$2,000 USD Operational Circuit Breaker):**
   - Automated Google Cloud Function triggered via Pub/Sub.
   - Circuit Breaker Action: Scales down non-critical GKE staging deployments (e.g., test runners, batch workers) to zero replicas; suspends non-essential background jobs.
   - **Crucial Safety Guard:** Databases (Cloud SQL), object storage (GCS), and cryptographic keys (Cloud KMS) remain online to prevent data corruption or loss of audit continuity. Programmatic billing termination is strictly prohibited.

---

## 5. Lifecycle Management & Environment Cleanup Policies

1. **Automated Staging Workload Downscaling:**
   - Outside active qualification windows (20:00 to 07:00 Asia/Riyadh, Monday through Thursday, and full weekends Friday/Saturday), GKE test workloads scale down to single-pod minimums.
2. **Ephemeral DR Drill Instance Teardown:**
   - Isolated disaster recovery instances provisioned for testing (`lamssa-csql-dr-drill-me2`) must be destroyed within **24 hours** following drill completion.
   - Automated Cloud Scheduler job scans for and alerts on any DR drill database instance older than 24 hours.
3. **Storage Lifecycle Policies:**
   - GCS temporary test fixtures bucket: Objects older than 7 days automatically purged.
   - GCS backup archives: Automatically transitioned to Archive storage class after 90 days.
   - Audit trail bucket: Permanently locked via GCS Bucket Lock; lifecycle deletion rules are strictly disabled to prevent retention violations.
