# Lamssa — Resilience Verification & Failure Injection Register

**Document Version:** 1.0.0  
**Date:** 2026-11-27  
**Test Suite:** `apps/api/test/phase-9-step-9-6-failure-injection.test.ts`  
**Auditor:** Principal Site Reliability Engineer & Independent QA Auditor

---

## 1. Overview & Test Methodology

Step 9.6 implements an exhaustive 27-scenario automated failure injection and corruption test suite to verify Lamssa's resilience against infrastructure disruptions, cryptographic tampering, cross-tenant leak attempts, and edge case failures.

All tests execute in automated CI/CD and local environments, verifying that the system fails closed, preserves tenant isolation, and alarms appropriately.

---

## 2. 27-Scenario Failure Injection Results

| # | Failure / Corruption Scenario | Injected Condition | Expected Behavior | Test Result |
| :---: | :--- | :--- | :--- | :---: |
| **1** | Primary DB Sudden Kill | `SIGKILL` / 57P01 admin shutdown | In-flight transactions aborted; error classified as transient | **PASS** |
| **2** | Replica Replication Lag | Replication lag $> 5000$ms | Automatic fallback to primary database | **PASS** |
| **3** | DB Network Partition | Connection pool connect timeout ($> 100$ms) | Fails fast with `ETIMEDOUT` without indefinite hang | **PASS** |
| **4** | Redis Cluster Partition | Redis node failover / cluster down | Enters degraded mode; forces authoritative PostgreSQL check | **PASS** |
| **5** | Worker Crash Mid-Flight | Outbox worker killed during HTTP call | Message remains locked until `leasedUntil`, then recovered | **PASS** |
| **6** | Stale Worker Delivery | Stale worker calls `markOutboxDelivered` | Rejected (`updateCount: 0`); cannot overwrite reassigned lease | **PASS** |
| **7** | Webhook Timestamp Drift | Replay with timestamp $> 300$s old | Rejected with `TIMESTAMP_EXPIRED` | **PASS** |
| **8** | Webhook Key Rotation | Webhook signed with older secret | Accepted during rotation window via dual-secret array | **PASS** |
| **9** | Audit Hash Chain Tampering | Sequence or previousHash altered | Detected by `AuditIntegrityVerifier`; fires P1 alert | **PASS** |
| **10** | Manifest Signature Tampering | Manifest HMAC altered by 1 bit | Rejected with `INVALID_SIGNATURE` | **PASS** |
| **11** | Missing Clinical Asset | Asset file deleted from storage | Returns 404 NotFound; logs operational warning | **PASS** |
| **12** | Ciphertext Bit-Flip | 1 bit flipped in AES-GCM ciphertext | Authentication tag failure; decryption aborts cleanly | **PASS** |
| **13** | Cross-Tenant Asset Hijack | Decrypt with clinic $B$ AAD context | Rejected by AES-GCM AAD mismatch; zero data leak | **PASS** |
| **14** | Unapproved Retention Purge | Purge attempt with draft/unapproved policy | Fails closed with `NO_APPROVED_RETENTION_POLICY` | **PASS** |
| **15** | Legal Hold Non-Owner Bypass | Non-owner attempts to lift hold | ForbiddenException; hold remains strictly active | **PASS** |
| **16** | Corrupt Dump Header | Malformed backup dump header | Fails decryption preflight before database touches | **PASS** |
| **17** | Missing Migration in Restore | Dump missing migration 047 | Fails restore verification (`expected >= 47`) | **PASS** |
| **18** | Prohibited Target DB Name | Restore to `lamssa_prod` or `lamssa_dev` | Blocked unconditionally by target allowlist guard | **PASS** |
| **19** | Session Cache on High-Risk Action | High-risk clinical/financial action | Enforces authoritative check regardless of cache state | **PASS** |
| **20** | Event Bus Sequence Gap | Topic receives gap (rev 1 -> rev 5) | `onGapDetected` fires; channel flagged for resync | **PASS** |
| **21** | Connection Pool Exhaustion | Pool reaches capacity | Error classified as transient (57P01 / 53300) | **PASS** |
| **22** | Order Transaction Rollback | Allergy contraindication during order | Child items rolled back completely; zero partial records | **PASS** |
| **23** | Non-Idempotent Mutation Retry | Transient error on mutation without key | Fails closed without retry to prevent duplicate side effects | **PASS** |
| **24** | KMS Key Version Deprecation | Decrypt record encrypted under KMS v1 | KMS key registry resolves v1; decryption succeeds | **PASS** |
| **25** | Read-Only Root Filesystem | Attempt to write to `/app` or `/etc` | Rejected with `EROFS`; only `/tmp` writable | **PASS** |
| **26** | Point-in-Time Boundary Replay | Journal replay up to $T_{\text{target}}$ | Transactions $> T_{\text{target}}$ excluded; precision window $\le 5$s | **PASS** |
| **27** | Image Signature & SBOM | Cosign ECDSA signature + CycloneDX SBOM | Authenticated successfully; 3 components verified | **PASS** |
