# Lamssa Phase 11: Cloud Staging Cost Authorization & FinOps Package

**Document Version:** 1.0.0  
**Phase:** Phase 11 — Production Infrastructure Activation, Clinical Governance Sign-Off & Launch Readiness  
**Target Environment:** Staging Sovereign Project (`lamssa-staging-sa`)  
**Target Cloud Region:** Google Cloud Platform `me-central2` (Dammam, Kingdom of Saudi Arabia)  
**Base Currency:** United States Dollar (USD / $)  
**Local Settlement Currency:** Saudi Riyal (SAR / ر.س) at official pegged rate 3.7500 SAR = 1.0000 USD  
**Statutory Tax:** 15.0% Value Added Tax (KSA VAT under ZATCA regulations for digital services)  

---

## 1. Executive FinOps Summary & Authorization Request

This document establishes the formal, approval-ready financial procurement package for provisioning the Lamssa Staging Environment in Google Cloud `me-central2` (Dammam).

### 1.1 Funding Request Overview
- **Estimated Net Service Expenditure:** **\$1,200.59 / month** (4,502.21 SAR / month)
- **Applicable Saudi VAT (15%):** **\$180.09 / month** (675.34 SAR / month)
- **Total Reconciled Monthly Staging Runway:** **\$1,380.68 / month** (5,177.55 SAR / month)
- **Recommended Procurement Authorization Ceiling:** **\$1,500.00 / month** (5,625.00 SAR / month)
- **Operational Risk Circuit Breaker:** **\$2,000.00 / month** (7,500.00 SAR / month)

---

## 2. Reconciled Itemized Monthly Expenditure Breakdown

All line items are derived from Google Cloud published pricing for the Dammam (`me-central2`) region:

| Service / Resource Category | Sizing & Configuration Parameters | Monthly Cost (USD) | Monthly Cost (SAR) | Cost Center & Governance Notes |
| :--- | :--- | :---: | :---: | :--- |
| **GKE Autopilot Baseline** | 4 vCPU, 16 GB RAM baseline + $0.10/hr Cluster Fee | \$260.55 | 977.06 SAR | Per-pod vCPU ($0.0440/hr) and memory ($0.0048/GB-hr) + cluster management. |
| **Cloud SQL PostgreSQL 16** | Enterprise Plus `db-custom-2-8` (2 vCPU, 8 GB RAM), Multi-Zone HA, 50 GB SSD | \$396.50 | 1,486.88 SAR | Enterprise Plus 2x HA multiplier for regional multi-zone synchronous failover. |
| **Memorystore for Redis** | Standard HA (1 Primary, 1 Replica), 2 GB capacity | \$140.16 | 525.60 SAR | In-transit TLS and automated multi-zone failover cache. |
| **Cloud KMS & Cloud HSM** | 4 Cloud HSM keys (FIPS 140-3 Level 3) + crypto ops | \$21.60 | 81.00 SAR | Hardware key custody ($5.00/key/month) plus envelope cryptographic volume. |
| **Google Cloud Storage (GCS)**| 100 GB Standard CMEK storage + Class A/B API ops | \$2.63 | 9.86 SAR | Primary clinical documents and medical imaging repository in Dammam. |
| **Google Secret Manager** | 15 active secret versions + 100,000 API operations | \$1.20 | 4.50 SAR | Dynamic secret injection into application pods via Workload Identity. |
| **Cloud NAT & Static IPs** | 1 Cloud NAT gateway + 2 static external IPv4s + 50 GB | \$46.15 | 173.06 SAR | Uptime ($0.045/hr) + static IPs ($0.005/hr) + outbound traffic processing. |
| **Cloud Armor WAF** | Standard Security Policy (5 rules) + 1M web requests | \$10.75 | 40.31 SAR | Edge DDoS mitigation and OWASP Top 10 web application firewall. |
| **Cloud Logging & Monitoring**| 30 GB log ingestion (within free tier) + metric series | \$25.00 | 93.75 SAR | Prometheus metric time-series and BigQuery audit export pipeline. |
| **Disaster Recovery Storage** | Continuous WAL archive (GCS) + 48h ephemeral DR instance | \$38.05 | 142.69 SAR | PostgreSQL continuous WAL archiving and periodic DR drill compute buffer. |
| **DevSecOps / CI Pipeline** | Artifact Registry (30 GB container images) + scans | \$8.00 | 30.00 SAR | Secure container storage, vulnerability analysis, and Cosign signatures. |
| **Direct Services Subtotal** | Direct GCP usage in `me-central2` | **\$950.59** | **3,564.71 SAR** | Subtotal before contingency and taxes. |
| **Contingency Buffer (25%)** | Load testing, scaling spikes, and intensive DR drills | \$250.00 | 937.50 SAR | Operational buffer for high-intensity qualification testing. |
| **Pre-Tax Subtotal** | Direct Services + Contingency | **\$1,200.59** | **4,502.21 SAR** | Net taxable cloud expenditure. |
| **Saudi VAT (15.0%)** | Statutory tax under ZATCA digital service regulations | **\$180.09** | **675.34 SAR** | 15% VAT on cross-border cloud and digital services. |
| **TOTAL RECONCILED RUNWAY**| — | **\$1,380.68 / mo** | **5,177.55 SAR / mo** | Total monthly staging financial commitment. |

---

## 3. Budget Limits, Circuit Breakers & Spend Cap Realities

### 3.1 Understanding Google Cloud Billing Architecture
Stakeholders and finance approvers must recognize that Google Cloud Billing Budgets are **alerting and risk-management mechanisms**, not provider-guaranteed hard spend caps:
1. **Telemetry Latency:** Billing metrics are delayed by 2 to 24 hours. Peak usage events may incur charges before alerts are received.
2. **Stateful Services Incur Continuous Costs:** Even if application pods are scaled to zero replicas, stateful infrastructure (Cloud SQL storage, GCS data, Cloud KMS HSM keys, reserved static IPs) continues to accrue charges.
3. **Disabling Billing is Prohibited:** Programmatically disabling project billing is destructive and triggers automated resource decommissioning.

### 3.2 Tiered Alerting & Escalation Matrix
- **Tier 1 Alert (\$1,500 / 5,625 SAR — 75% of Ceiling):**
  - Automated notification dispatched to `#ops-billing` Slack channel and email to FinOps Lead.
  - Action: Audit resource scaling trends and storage accumulation.
- **Tier 2 Alert (\$1,800 / 6,750 SAR — 90% of Ceiling):**
  - PagerDuty high-priority alert paged to DevSecOps on-call.
  - Action: Enforce workload scale-down and delete unneeded test datasets.
- **Tier 3 Operational Circuit Breaker (\$2,000 / 7,500 SAR Hard Ceiling):**
  - Automated Cloud Function triggered via Cloud Pub/Sub.
  - **Circuit Breaker Action:** Scales all stateless deployments (API, Web, batch workers) to 0 replicas; suspends test runners.
  - **Data Preservation Guard:** Cloud SQL, Cloud KMS, and GCS object storage remain online to ensure zero data corruption and preserve cryptographic audit trails.

---

## 4. Teardown & Decommissioning Runbook

If staging testing is concluded or an emergency financial freeze is mandated, the environment can be cleanly dismantled using OpenTofu in reverse dependency order:

```bash
# Emergency Workload Suspension (Stops dynamic compute immediately)
kubectl scale deployment lamssa-api --replicas=0 -n lamssa-staging
kubectl scale deployment lamssa-web --replicas=0 -n lamssa-staging

# Clean Infrastructure Teardown (Execute via OpenTofu)
cd infra/environments/staging
tofu destroy -target=module.kubernetes -auto-approve
tofu destroy -target=module.postgres -auto-approve
tofu destroy -target=module.object_storage -auto-approve
tofu destroy -auto-approve
```

---

## 5. Formal Approval Request

- **Proposed Staging Project:** `lamssa-staging-sa`
- **Authorized Maximum Monthly Budget:** **\$1,500.00 USD (5,625.00 SAR)**
- **Designated Financial Approver:** Corporate FinOps Lead / Executive Sponsor
- **Status:** **PENDING FORMAL HUMAN SIGN-OFF (Zero cloud resources provisioned in Step 11.2)**
