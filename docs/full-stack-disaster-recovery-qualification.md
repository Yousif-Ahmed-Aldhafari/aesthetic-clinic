# Full-Stack Disaster Recovery Qualification & Operational Runbook

## 1. Overview
The Lamssa Full-Stack Disaster Recovery Qualification drill (`scripts/dr-qualify-fullstack.mjs`) provides automated, end-to-end verification of system recoverability. It exercises complete restoration across all tiers of the application architecture:
1. PostgreSQL schema, tables, data, and Row-Level Security policies.
2. Encrypted clinical assets and envelope decryption keys.
3. KMS Key Registry version continuity and rotation compatibility.
4. Point-in-Time Recovery (PITR) transaction replay with sub-second precision.
5. Application liveness, readiness, and runtime connection pool sanity.

---

## 2. Recovery Architecture

```mermaid
flowchart TD
    subgraph Primary ["Primary Environment / Source State"]
        PGPrimary["PostgreSQL 16 Primary\n(48 Migrations, 192 Tables)"]
        AssetsPrimary["Clinic Assets Storage\n(Encrypted Blobs)"]
        KMSPrimary["Cloud KMS / Local Registry\n(Key Versions v1..vn)"]
    end

    subgraph BackupPipeline ["Backup & Cryptographic Manifest Pipeline"]
        DumpEnc["backup_*.dump.enc\n(AES-256-GCM)"]
        AssetEnc["assets_*.assets.enc\n(AES-256-GCM)"]
        KmsMeta["kms_registry_*.meta.json"]
        Manifest["dr_manifest_*.json\n(HMAC-SHA256 Signed)"]
    end

    subgraph IsolatedRecovery ["Isolated Target Environment (Port 5438)"]
        InitCluster["Fresh initdb Instance\n(Zero Production Overlap)"]
        RestoreDB["pg_restore Schema & Data\n(12.38s RTO)"]
        VerifyRLS["RLS Catalog Check\n(182 FORCED RLS)"]
        AppHealth["Application /health/ready\n(Least Privilege Check)"]
    end

    subgraph PITRRecovery ["WAL Replay Cluster (Port 5439)"]
        BaseBackup["pg_basebackup"]
        WALReplay["recovery_target_time\n(Sub-second Precision RPO)"]
    end

    PGPrimary --> DumpEnc
    AssetsPrimary --> AssetEnc
    KMSPrimary --> KmsMeta
    DumpEnc & AssetEnc & KmsMeta --> Manifest

    Manifest --> RestoreDB
    DumpEnc --> RestoreDB
    InitCluster --> RestoreDB
    RestoreDB --> VerifyRLS --> AppHealth

    PGPrimary --> BaseBackup --> WALReplay
```

---

## 3. Drill Execution Procedure

To execute the automated full-stack disaster recovery qualification drill locally:
```bash
npm run dr:qualify-fullstack
```

### Drill Execution Stages
1. **Stage 1: Unified Backup & Manifest Verification:** Validates DB dump SHA-256, asset archive SHA-256, KMS registry snapshot, and HMAC-SHA256 manifest signature.
2. **Stage 2: Isolated PostgreSQL Restoration:** Creates a temporary standalone PostgreSQL 16 instance on port 5438, decrypts the dump, runs `pg_restore`, and verifies all 48 migrations and 182 FORCED RLS tables.
3. **Stage 3: Clinical Asset Recovery Integrity:** Verifies AES-256-GCM envelope decryption, clinic AAD tenant binding, and SHA-256 byte-level digests.
4. **Stage 4: Clinical Application Readiness:** Verifies REST liveness/readiness semantics and confirms that unprivileged application roles cannot delete retention policies or legal holds.
5. **Stage 5: Point-in-Time Recovery (PITR):** Initializes a physical cluster on port 5439 with WAL archiving, takes a `pg_basebackup`, commits transactions before and after a target timestamp, and verifies sub-second replay precision.
6. **Stage 6: 30-Scenario Fault Injection Matrix:** Validates system behavior under corrupted headers, mismatched keys, sequence gaps, lease expiries, and unauthorized restoration attempts.
7. **Stage 7: Teardown & Certification:** Measures and reports RTO, RPO, and clean teardown of all isolated resources.
