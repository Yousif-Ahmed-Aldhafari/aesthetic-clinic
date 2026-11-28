# Lamssa — Staging Deployment Preflight Checker Specification

**Command:** `npm run staging:preflight`  
**Script Path:** `scripts/staging-preflight.mjs`  
**Status:** Operational Pre-Deployment Tool  

---

## 1. Purpose & Capabilities

The Staging Deployment Preflight Checker is a non-destructive, read-only diagnostic utility that evaluates the host toolchain, OpenTofu infrastructure configurations, Kubernetes manifests, database security invariants, and cryptographic contracts before initiating cloud provisioning.

### 1.1 Output Modes
- **Human-Readable Terminal Report:** Default execution (`node scripts/staging-preflight.mjs`).
- **Machine-Readable JSON Output:** Activated via `--json` flag (`node scripts/staging-preflight.mjs --json`), designed for automated CI/CD pipeline gating.

---

## 2. Preflight Check Categories

| Category | Checks Evaluated | Pass Criteria |
| :--- | :--- | :--- |
| **Toolchain Inventory** | Presence and version of `docker`, `psql`, `node`, `npm`, `git`, `tofu`, `terraform`, `gcloud`, `kubectl`, `helm`. | Records available tool versions; cleanly falls back to static validation for missing remote tools. |
| **IaC Integrity** | 8 OpenTofu modules completeness; staging environment configuration; region mapping; prod leak prevention. | All 8 modules present with `main.tf`, `variables.tf`, `outputs.tf`; region strictly `me-central2`; zero prod references. |
| **Kubernetes Compliance** | 13 manifests parsed; Restricted Pod Security Standards; non-root user; read-only root FS; no privilege escalation; liveness/readiness probes. | All 13 manifests valid; API and Web deployments comply with Restricted PSS. |
| **Database Hardening** | Cloud SQL private IP; SSL enforced (`ENCRYPTED_ONLY`); SCRAM-SHA-256; CMEK disk encryption; PostgreSQL 16 engine; automated backups & PITR. | All database security invariants verified in HCL. |
| **KMS & Storage Security** | GCS public access prevention; uniform bucket-level access; CMEK; approval-gated Bucket Lock; Workload Identity IAM. | GCS and KMS security invariants verified in HCL. |
| **Launch Blocker Gating** | Active Launch Blockers parsed from `docs/phase-10-launch-blocker-register.md`. | Accurately parses 20 blockers (8 Critical) and displays blocker summary. |

---

## 3. Preflight Execution Verification

Sample terminal execution output:

```
======================================================================
       LAMSSA CLOUD STAGING PREFLIGHT EVALUATION REPORT
======================================================================
Timestamp:        2026-11-28T00:06:10.015Z
Target Provider:  Google Cloud Platform
Target Region:    me-central2 (Dammam, Kingdom of Saudi Arabia)
Environment:      staging
----------------------------------------------------------------------
TOOLCHAIN INVENTORY:
  ✖ tofu        : NOT INSTALLED (Static validation mode)
  ✖ terraform   : NOT INSTALLED (Static validation mode)
  ✖ gcloud      : NOT INSTALLED (Static validation mode)
  ✖ kubectl     : NOT INSTALLED (Static validation mode)
  ✖ helm        : NOT INSTALLED (Static validation mode)
  ✔ docker      : Docker version 29.9.3, build 5457199
  ✔ psql        : psql (PostgreSQL) 16.15 (Ubuntu 16.15-0ubuntu0.24.04.1)
  ✔ node        : v24.21.0
  ✔ npm         : 11.19.0
  ✔ git         : git version 2.43.0
----------------------------------------------------------------------
IaC Validation:           ✔ PASS (11 checks)
Kubernetes Validation:    ✔ PASS (17 checks)
Database Validation:      ✔ PASS (6 checks)
KMS/Storage Validation:   ✔ PASS (5 checks)
----------------------------------------------------------------------
ACTIVE LAUNCH BLOCKERS:   20 total (8 CRITICAL)
----------------------------------------------------------------------
VERDICTS:
  1. Local Staging Preflight:             ✔ READY
  2. Authorized Cloud Staging Deployment: ✖ NOT READY (Blocked by cloud access & credentials)
  3. Production Infrastructure:           ✖ NOT READY (20 Launch Blockers unresolved)
  4. Live Clinical Operations:            ✖ NOT READY (Regulatory & Clinical Governance pending)
======================================================================
```
