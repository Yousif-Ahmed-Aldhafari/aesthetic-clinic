# Lamssa — Isolated Disaster Recovery Drill Runbook

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Audience:** Site Reliability Engineers, Platform Operations, Database Administrators

---

## 1. Overview & Operational Principles

The Lamssa Disaster Recovery drill framework provides automated, reproducible verification of database and clinical asset restoration while maintaining absolute environment isolation.

### Non-Negotiable Safety Principles:
1. **Never Overwrite Running Environments:** Drills and restorations must never target `lamssa_dev`, `lamssa_test`, `lamssa_prod`, or `lamssa`. Any attempt to target these protected names is blocked unconditionally by the naming guard.
2. **Strict Allowlist Pattern:** Target database names must match `/^lamssa_(dr|isolated|recovery)_[a-zA-Z0-9_]+$/`.
3. **Cryptographic Authentication First:** Ciphertext dumps and manifest signatures are authenticated via HMAC-SHA256 and AES-256-GCM authentication tags before any database connection or DDL execution.
4. **Maintenance Role Isolation:** Recovery operations require maintenance credentials (`MIGRATION_DATABASE_URL` / `lamssa_migrator`) to establish schema and RLS policies; runtime application roles (`lamssa_app`) are forbidden from executing restore procedures.

---

## 2. Command Reference

### A. Non-Destructive Archive Verification Drill
Inspects the latest encrypted backup bundle, authenticates the ciphertext SHA-256, verifies the AES-256-GCM authentication tag, and checks the 3,700+ Table of Contents entries without modifying or connecting to any database.

```bash
npm run dr:drill
# Or directly:
node scripts/dr-restore.mjs --drill
```

### B. Isolated Target Full Restoration Drill
Creates an isolated sandbox database, decrypts the backup payload into memory, restores tables, constraints, indices, and RLS policies, and runs post-restore sanity queries.

```bash
npm run dr:isolated-restore -- --target-db=lamssa_isolated_recovery_drill_01 --drop-after
```

### C. Unified Status Inspection
Reports the freshness of the latest backup, RPO age, and verification status:

```bash
npm run dr:status
```

---

## 3. Post-Restore Verification Checklist

Every executed recovery drill automatically checks and validates:

1. **Migration State:** Exactly matches or exceeds the declared migration baseline (47 applied migrations, latest: `20261127000200_audit_retention_policy_and_least_privilege`).
2. **Table Inventory:** All 189 public tables present and populated.
3. **Row-Level Security (RLS):** 181 tables verified with `relrowsecurity = true` and `relforcerowsecurity = true`.
4. **Audit Hash Integrity:** Checkpoints and financial audit chains verified using `AuditIntegrityVerifier`.
5. **Cross-Tenant Isolation:** Multi-tenant queries under clinic context $A$ fail to retrieve data from clinic context $B$.

---

## 4. Recovery Time & Point Objectives (RTO / RPO)

| Metric | Target SLA | Measured Local Hardware | Production Target Architecture (GCP Cloud SQL) |
| :--- | :---: | :---: | :---: |
| **Archive Verification RTO** | $< 15$ min | **0.09s – 0.26s** | $< 5$ min |
| **Full DB Restoration RTO** | $< 30$ min | **2.35s – 4.12s** | $< 20$ min |
| **Snapshot RPO** | $< 60$ min | **1 – 8 min** | Automated snapshot every 6 hours |
| **Point-in-Time RPO** | $< 5$ min | **$\le 5$s** | Google Cloud SQL Continuous WAL Archival |
