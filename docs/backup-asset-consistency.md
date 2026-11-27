# Lamssa — Cryptographic Backup & Clinical Asset Consistency Manifest

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Audience:** Security Architects, Compliance Auditors, Site Reliability Engineers

---

## 1. The Cross-Domain Consistency Problem

In enterprise clinical systems, database records (e.g. `PatientDocument`, `ClinicalPhoto`, `MedicalAttachment`) contain metadata references to unstructured binary objects stored in object storage (Google Cloud Storage / AWS S3).

A catastrophic failure occurs if:
1. The database backup restored belongs to time $T_A$, while object storage assets restored belong to time $T_B$.
2. Dangling document pointers reference non-existent media.
3. Encryption keys used to decrypt assets in $T_A$ were rotated or destroyed before $T_B$.
4. Tenant AAD bindings (`clinic:<clinicId>`) fail authentication because clinic identifiers drifted.

---

## 2. Recovery Consistency Manifest Specification

Lamssa addresses cross-domain divergence through the **Recovery Consistency Manifest** (`recovery_consistency_manifest_<timestamp>.json`).

### Manifest Structure:
```json
{
  "manifestVersion": 2,
  "manifestId": "rcm-ebb6c68f-00e7-4fdc-908a-5315492b90f0",
  "timestamp": "2026-11-27T18:20:00.297Z",
  "environment": "production",
  "database": {
    "metaFile": "backup_lamssa_test_2026-11-27T18-15-19-387Z.meta.json",
    "dumpFile": "backup_lamssa_test_2026-11-27T18-15-19-387Z.dump.enc",
    "dumpSha256": "25049bbb5c223d3e9f6b0e6c4cd45a3e77f44221eb873fa9983914afb14bf33b",
    "databaseName": "lamssa_test",
    "migrationCount": 47,
    "latestMigration": "20261127000200_audit_retention_policy_and_least_privilege",
    "tableCount": 189,
    "totalRows": 146889,
    "cipher": "aes-256-gcm"
  },
  "assets": {
    "metaFile": "assets_2026-11-27T18-15-19-406Z.assets.meta.json",
    "archiveFile": "assets_2026-11-27T18-15-19-406Z.assets.enc",
    "sha256": "372510e8847abf9897f866fe4b666e93896c9deb92a17017d5c53b4586dace00",
    "fileCount": 0,
    "totalBytes": 0,
    "cipher": "aes-256-gcm"
  },
  "kms": {
    "registryFile": "kms_registry_test_2026-11-27T18-15-19-473Z.meta.json",
    "sha256": "b06e048038b9461455bdb884e5eef1bdf27d77b9b665f55f6a115c592e631334",
    "totalKeys": 1,
    "activeVersion": "v1"
  },
  "migrationContinuity": {
    "declaredMigrationCount": 47,
    "latestMigrationFolder": "20261127000200_audit_retention_policy_and_least_privilege",
    "verifiedConsecutive": true
  },
  "signature": "d87fa74ea6fe7a96281168ac84fae598c117ae452e61d8b3fb2645573bbe0543",
  "signedAt": "2026-11-27T18:20:00.297Z"
}
```

---

## 3. Cryptographic Custody & Signature Verification

1. **HMAC-SHA256 Signing:** The manifest payload is serialized deterministically and signed using the independent custody secret (`BACKUP_ENCRYPTION_KEY` or `AUDIT_INDEPENDENT_CUSTODY_SECRET`).
2. **Pre-Restoration Verification:** `scripts/verify-recovery-consistency.mjs` verifies the HMAC signature using constant-time `timingSafeEqual`.
3. **Payload Authentication:** The SHA-256 digests of the encrypted database dump, asset archive, and KMS registry are recalculated and verified against the manifest before any restoration operation proceeds.
