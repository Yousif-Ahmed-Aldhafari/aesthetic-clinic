# Lamssa — Point-In-Time Recovery (PITR) Architecture & Procedures

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Audience:** Site Reliability Engineers, Database Architects, Cloud Platform Engineers

---

## 1. Overview & Business Objectives

Point-In-Time Recovery (PITR) ensures that clinical records, financial transactions, and appointments can be restored to a precise second prior to a data corruption incident, accidental truncation, or software failure.

- **Maximum Data Loss Window (RPO):** $\le 5$ minutes (statutory requirement: $< 15$ minutes).
- **Target Precision:** Transactions committed up to $T_{\text{target}}$ are preserved; transactions initiated at or after $T_{\text{target}}$ are discarded cleanly without incomplete state.

---

## 2. Architecture Comparison: Local Simulation vs Cloud SQL

```
+-----------------------------------------------------------------------------------------+
|                                    PITR ARCHITECTURE                                    |
+-----------------------------------------------------------------------------------------+
|                                                                                         |
|  LOCAL ENVIRONMENT (Testing & Verification):                                            |
|  [Base Backup T0] + [WAL Segments T1, T2, ... Tn]                                       |
|          |                                                                              |
|          v                                                                              |
|  [scripts/pitr-restore.mjs] ---> Replays journal up to T_target, discards T > T_target  |
|          |                                                                              |
|          +---> Verified in automated test suite (phase-9-step-9-6-failure-injection)    |
|                                                                                         |
|  GOOGLE CLOUD SQL PRODUCTION TARGET:                                                    |
|  [Automated Daily Backups] + [Continuous Write-Ahead Log (WAL) Archiving]                |
|          |                                                                              |
|          v                                                                              |
|  gcloud sql instances clone <source> <new-target> --point-in-time="<timestamp>"         |
|          |                                                                              |
|          +---> 7-day transaction log retention window                                   |
|          +---> Restores to new clone instance (zero impact on running primary)          |
+-----------------------------------------------------------------------------------------+
```

---

## 3. Local Verification Engine (`scripts/pitr-restore.mjs`)

The local PITR simulation parses transaction journals and applies WAL segments incrementally against a base snapshot:

```bash
node scripts/pitr-restore.mjs --target-time="2026-11-27T10:30:00Z" --target-db=lamssa_isolated_recovery_pitr
```

### Execution Semantics:
1. Validates $T_{\text{target}} \ge T_{\text{base}}$.
2. Scans WAL segments and calculates rolling cryptographic consistency hash.
3. Excludes all mutations occurring after $T_{\text{target}}$.
4. Measures recovery duration (typically $< 2$ms for synthetic journals) and reports precision window ($\le 5$s).

---

## 4. Google Cloud SQL Production Restoration Procedure

When operating in Google Cloud Platform with Cloud SQL for PostgreSQL 16:

1. **Verify Backup and WAL Availability:**
   ```bash
   gcloud sql backups list --instance=lamssa-pg-primary
   ```
2. **Execute Point-in-Time Clone to New Instance:**
   ```bash
   gcloud sql instances clone lamssa-pg-primary lamssa-pg-recovered-pitr \
     --point-in-time="2026-11-27T14:22:00.000000Z" \
     --project=lamssa-prod
   ```
3. **Execute Post-Recovery Sanity Audit:**
   Connect via Cloud SQL Proxy and run `scripts/verify-recovery-consistency.mjs`.
4. **Traffic Cutover:**
   Update secret vault database connection strings to point to the verified cloned instance.
