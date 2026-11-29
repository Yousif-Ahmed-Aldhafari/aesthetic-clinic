# Cloud SQL Staging & Production Recovery Runbook

## 1. Scope & Objective
This runbook defines the operational procedure for executing disaster recovery and Point-in-Time Recovery (PITR) in Google Cloud Platform (GCP) for Cloud SQL PostgreSQL 16 instances.

> [!IMPORTANT]
> This runbook is an operational specification for authorized SRE personnel. In Phase 10 local verification, no live billable GCP resources were provisioned. All recovery capabilities were qualified using local PostgreSQL 16 clusters.

---

## 2. Cloud SQL Automated Backup & PITR Architecture

In GCP Cloud SQL:
- Automated backups are scheduled daily during low-traffic windows (e.g. 02:00 UTC).
- Continuous binary logging (WAL archiving) is enabled, providing Point-in-Time Recovery with sub-minute precision over a 7-day retention window.
- Backups are encrypted with Customer-Managed Encryption Keys (CMEK) via Google Cloud KMS.

---

## 3. Step-by-Step Recovery Procedure

### Step 1: Declare Incident & Establish Safe Target
1. Triage incident severity (P1 Disaster).
2. Ensure no restore operation overwrites the live production database (`lamssa-prod-pg`).
3. Define the isolated recovery target instance: `lamssa-recovery-<YYYYMMDD>-<timestamp>`.

### Step 2: Execute Point-in-Time Recovery via gcloud CLI
```bash
# Identify target recovery point (e.g. 1 minute prior to corruption event)
export RECOVERY_TIME="2026-11-29T02:00:00Z"
export SOURCE_INSTANCE="lamssa-prod-db"
export TARGET_INSTANCE="lamssa-recovery-20261129-drill"

# Clone / restore instance to target timestamp
gcloud sql instances clone ${SOURCE_INSTANCE} ${TARGET_INSTANCE} \
  --point-in-time "${RECOVERY_TIME}" \
  --project="lamssa-prod"
```

### Step 3: Run Database Schema & Security Audit
1. Connect via Cloud SQL Auth Proxy to the recovered instance.
2. Verify applied migrations:
   ```sql
   SELECT count(*) FROM _prisma_migrations WHERE rolled_back_at IS NULL;
   -- Must return >= 48
   ```
3. Verify FORCE Row-Level Security:
   ```sql
   SELECT count(*) FROM pg_class WHERE relforcerowsecurity = true;
   -- Must return >= 182
   ```

### Step 4: Verify Encrypted Clinical Assets
1. Mount restored Cloud Storage snapshot to isolated staging storage bucket.
2. Execute asset consistency verification script:
   ```bash
   node scripts/verify-asset-consistency.mjs --bucket="lamssa-recovery-assets"
   ```

### Step 5: Traffic Cutover & Canary Verification
1. Direct read-only traffic to canary services connected to recovered instance.
2. Verify `/health/ready` returns `200 OK`.
3. Route production traffic once Medical Director and SRE Lead provide formal authorization.
