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

## 2. Itemized Monthly Cost Breakdown: Staging Baseline vs Production Runway

The table below contrasts the baseline **Staging Qualification Environment** against the projected **Phase 1 Production Environment** (supporting up to 5 pilot clinics and 50 concurrent clinicians):

| Infrastructure Component | Staging Specification | Staging Est. / Mo ($) | Production Specification | Production Est. / Mo ($) | Cost Driver & Optimization Strategy |
| :--- | :--- | :---: | :--- | :---: | :--- |
| **GKE Autopilot Compute** | 4 vCPU, 16 GB RAM baseline (API + Worker pods) | \$280 | 16 vCPU, 64 GB RAM baseline (HPA up to 32 vCPU) | \$1,120 | Autopilot per-pod resource pricing; auto-scaling based on CPU/memory utilization. |
| **Cloud SQL PostgreSQL 16** | Enterprise Plus, `db-custom-2-8` (2 vCPU, 8 GB RAM), Multi-Zone HA, 50 GB SSD | \$365 | Enterprise Plus, `db-custom-4-16` (4 vCPU, 16 GB RAM), Multi-Zone HA, 250 GB SSD | \$780 | High availability multi-zone replication; Enterprise Plus data cache and fast failover. |
| **Memorystore for Redis** | Standard HA (1 Primary, 1 Replica), 2 GB capacity | \$140 | Standard HA, 5 GB capacity with auto-failover | \$320 | Distributed session caching; in-transit encryption. |
| **Cloud KMS & Cloud HSM** | 4 HSM keys (FIPS 140-3 Level 3) + ~100k crypto operations | \$85 | 8 HSM keys + ~1.5M crypto operations | \$210 | HSM key custody costs ($5.00/key/month) plus envelope cryptographic operation volume. |
| **Google Cloud Storage (GCS)** | 100 GB Standard CMEK storage + 50 GB backup archive | \$15 | 2 TB Standard CMEK storage + 1 TB WORM archive | \$110 | Clinical assets (DICOM, scans) and WAL transaction log backups. |
| **Google Secret Manager** | 15 secrets, ~50,000 payload access operations | \$5 | 35 secrets, ~300,000 payload operations | \$20 | Dynamic runtime injection into GKE pods; secrets cached in memory via TTL. |
| **Networking & Egress** | Cloud NAT gateway, 2 static IPs, ~50 GB outbound | \$80 | Cloud NAT, 4 static IPs, ~500 GB outbound + Cloud Armor | \$380 | Static IP reservations, NAT gateway hourly uptime, and external gateway traffic. |
| **Cloud Armor WAF** | Standard WAF policy (OWASP Top 10 + IP rate limit) | \$45 | Advanced WAF (adaptive rate limiting, geo-fencing KSA) | \$185 | DDoS mitigation and web application firewall rules. |
| **Cloud Logging & Monitoring** | 20 GB ingestion (PHI-sanitized audit + app logs) | \$55 | 150 GB ingestion + BigQuery long-term export | \$325 | Log router sinks streaming to BigQuery; metric telemetry retention. |
| **Disaster Recovery Storage** | Automated daily snapshots + continuous WAL stream | \$40 | Continuous WAL stream + cross-region backup replica | \$160 | PostgreSQL continuous WAL log archiving and automated snapshot backups. |
| **DevSecOps / CI Pipeline** | Artifact Registry (10 container images, Cosign signatures) | \$25 | Artifact Registry + Vulnerability Scanning + SLSA Attestation | \$90 | Container image storage, binary authorization, and automated security scans. |
| **Contingency Buffer (20%)** | Unplanned compute spikes / DR drill execution | \$250 | Scaling buffer & emergency capacity | \$150 | Buffer for intensive disaster recovery qualification drills and performance testing. |
| **TOTAL ESTIMATED MONTHLY** | — | **\$1,485 / mo** | — | **\$3,850 / mo** | Comprehensive fully-sovereign healthcare architecture. |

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

## 4. Multi-Tier Budget Governance & Circuit Breakers

To protect the organization against unintended billing overruns, Google Cloud Billing Alerts and automated Pub/Sub circuit breakers are configured:

```mermaid
flowchart LR
    SPEND["Live Spend Tracker"] --> T1["75% ($1,500)\nAdvisory Notification"]
    SPEND --> T2["90% ($1,800)\nWarning & Escalation"]
    SPEND --> T3["100% ($2,000)\nCircuit Breaker Activated"]

    T1 --> SLACK["Slack #ops-billing Alert\nEmail to FinOps"]
    T2 --> PAGER["PagerDuty High-Priority Page\nDevSecOps Lead Alert"]
    T3 --> FUNCTION["Cloud Function: Circuit Breaker\nScale Non-Essential Pods to 0\nBlock Non-Critical Jobs"]
```

### 4.1 Alert Threshold Details
1. **Tier 1 (75% of Budget — \$1,500 USD):**
   - Notification sent via email to FinOps Lead and DevSecOps Lead.
   - Automated notification posted to Slack `#ops-billing`.
   - Action: Review resource scaling metrics and storage accumulation.
2. **Tier 2 (90% of Budget — \$1,800 USD):**
   - High-priority incident paged to DevSecOps on-call via PagerDuty.
   - Action: Conduct immediate audit of high-cost services (Cloud SQL, GKE node autoscaling).
3. **Tier 3 (100% of Budget — \$2,000 USD Hard Ceiling):**
   - Automated Google Cloud Function triggered via Pub/Sub.
   - Circuit Breaker Action: Scales down non-critical GKE staging deployments (e.g., test runners, batch workers) to zero replicas; suspends non-essential background jobs.
   - Database and Cloud KMS remain online to prevent data corruption or loss of audit continuity.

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
