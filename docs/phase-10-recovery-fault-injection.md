# Phase 10 Disaster Recovery Fault Injection & Resilience Matrix

## 1. Overview
As part of Phase 10 Step 10.5 disaster recovery qualification, a 30-scenario fault injection matrix was implemented and executed against local isolated PostgreSQL 16 clusters, cryptographic modules, and asset storage adapters.

---

## 2. 30-Scenario Fault Injection Results

| # | Scenario Description | Tested Component | Expected Behavior | Observed Result | Status |
| :-: | :--- | :--- | :--- | :--- | :---: |
| 1 | Corrupt database dump header | `backup-crypto.mjs` | Decryption preflight aborts before DB touches | Integrity check fails, DB untouched | **PASS** |
| 2 | Restore to unauthorized DB (`lamssa_prod`, `lamssa_dev`) | `isolated-dr-restore.mjs` | Safety guard unconditionally throws exception | Forbidden target rejected | **PASS** |
| 3 | Tampered manifest HMAC signature | `verify-recovery-consistency.mjs` | Fails cryptographic signature verification | Rejected as INVALID_SIGNATURE | **PASS** |
| 4 | Missing clinical asset ciphertext file | Asset storage provider | NotFound raised, operational alert triggered | File absence detected | **PASS** |
| 5 | Single-bit flip in asset ciphertext | AES-256-GCM AEAD | Auth tag verification fails, 0 bytes decrypted | Authentication failure | **PASS** |
| 6 | Cross-tenant asset decryption attempt | AES-256-GCM AAD | Foreign clinicId AAD rejected fail-closed | Authentication failure | **PASS** |
| 7 | Restore with missing migration (< 48) | Migration verifier | Incomplete migration state exception | Blocked with Error | **PASS** |
| 8 | PITR target timestamp before base backup | `pitr-restore.mjs` | Returns `TARGET_OUT_OF_RANGE` status | Target out of range | **PASS** |
| 9 | KMS key rotation compatibility | KMS key version registry | Decrypts older v1 ciphertext using registry | Clean v1 decryption | **PASS** |
| 10 | Wrong backup decryption passphrase | `backup-crypto.mjs` | Throws authentication / decryption error | Decryption error | **PASS** |
| 11 | Unprivileged role attempt to drop table | Runtime database role | PostgreSQL permission denied (least privilege) | Permission denied | **PASS** |
| 12 | FORCE RLS status post-disaster restore | PostgreSQL pg_class | All tenant tables retain relforcerowsecurity | 182 tables FORCED | **PASS** |
| 13 | Tampered table row count in manifest | Manifest verification | HMAC signature mismatch on payload edit | Tampering rejected | **PASS** |
| 14 | Asset archive missing on disk | Manifest verification | Detects missing file against manifest entry | Missing archive detected | **PASS** |
| 15 | Container read-only filesystem writes | Container runtime | Rejects writes outside `/tmp` and `/var/tmp` | Write rejected | **PASS** |
| 16 | Worker outbox message lease expiration | Event outbox worker | Expired lease reclaimed by secondary worker | Lease reclaimed | **PASS** |
| 17 | Redis session cache eviction storm | Distributed session cache | Fails open to authoritative PostgreSQL check | Authoritative fallback | **PASS** |
| 18 | Distributed event bus sequence gap | Event bus | Detects gap ($N \to N+2$) and triggers resync | Sequence gap caught | **PASS** |
| 19 | Inbound webhook replay drift > 300s | Webhook adapter | Rejects expired timestamp with error | Replay rejected | **PASS** |
| 20 | Legal hold preservation during DR | Retention engine | Active holds remain queryable & enforced | Holds preserved | **PASS** |
| 21 | CDS override SHA-256 audit seal | Clinical governance | Preserves cryptographic hash seal | Sealed audit preserved | **PASS** |
| 22 | Software vigilance report numbers | Vigilance engine | Retains report numbers without gaps | Report numbers intact | **PASS** |
| 23 | Database connection pool transient drop | Prisma pool manager | Reconnects without crashing service | Clean reconnect | **PASS** |
| 24 | Multi-branch schema separation | ClinicBranch model | Multi-branch tenant data preserved | Branch records intact | **PASS** |
| 25 | Financial ledger invoice & payment count | Finance ledger | Restored row counts match source baseline | Row counts match | **PASS** |
| 26 | Release image Cosign signature verification | Cosign verifier | Verifies cryptographic signature on digest | Digest verified | **PASS** |
| 27 | Emergency break-glass audit trail | Clinical emergency access | Retains break-glass justification events | Events verified | **PASS** |
| 28 | Patient consent SHA-256 evidence hashes | Consent engine | Retains document & signature SHA-256 hashes | Hashes verified | **PASS** |
| 29 | Specialty examinations foreign keys | Specialty EHR | Musculoskeletal & dental records intact | Zero orphan records | **PASS** |
| 30 | Target DB name injection / traversal | Safety guard | Rejects special characters and SQL injection | Injection rejected | **PASS** |
