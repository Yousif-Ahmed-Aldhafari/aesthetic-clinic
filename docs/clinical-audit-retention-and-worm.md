# Clinical Audit Retention, Immutable WORM Archival & Verification

## 1. Overview
Healthcare regulatory frameworks mandate that medical records and access audit logs be preserved securely for extensive periods without alteration or unauthorized deletion. Lamssa implements automated statutory audit retention policies, legal hold enforcement, and write-once-read-many (WORM) cryptographic archive sealing with rolling SHA-256 hash chains.

---

## 2. Statutory Retention Policies

### 2.1 Retention Periods by Record Category
The `AuditRetentionService` enforces statutory retention rules based on clinical record classification:

| Retention Category | Statutory Period | Regulatory Justification |
|---|---|---|
| **`ADULT`** | **10 Years** | Standard adult healthcare statute of limitations. |
| **`PEDIATRIC`** | **28 Years** | 10 years past the age of majority (18 years + 10 years). |
| **`OBSTETRIC`** | **25 Years** | Maternal and neonatal long-term developmental tracking. |
| **`FINANCIAL`** | **10 Years** | Commercial tax, VAT, and financial accounting laws. |
| **`SECURITY`** | **3 Years** | Identity, authentication, and access authorization logs. |

### 2.2 Purge Eligibility Calculation
Records are evaluated against their creation date and record category:
- A record is eligible for archival/purging if and only if `Date.now() - recordDate >= retentionPeriodMs`.
- Any record created more recently than the statutory window is strictly protected against purge operations.

---

## 3. Legal Hold Enforcement

### 3.1 Unconditional Retention Override
In the event of litigation, government inquiry, or clinical safety investigations, an authorized administrator may place an `AuditLegalHold`:
- **Model:** `AuditLegalHold` tracks `holdNumber` (e.g., `LH-2026-0001`), `category`, `reason`, `placedByUserId`, and `status` (`ACTIVE` or `RELEASED`).
- **Safety Invariant:** If an active legal hold exists matching the tenant or record category, **all purge operations are unconditionally blocked**, regardless of whether the statutory retention period has expired.
- Attempts to delete records under active legal hold fail closed with `ForbiddenException`.

---

## 4. Immutable WORM Archival & Rolling Hash Chains

### 4.1 Checkpoint Sealing
Periodic audit checkpoints are sealed into tamper-evident archive files:
1. Audit records within the target date range are exported in canonical order (`createdAt ASC, id ASC`).
2. A continuous SHA-256 rolling hash chain is calculated across all records:
   $$\text{runningHash}_i = \text{SHA-256}(\text{runningHash}_{i-1} \parallel \text{canonicalJSON}(E_i))$$
3. The final `runningHash` becomes the `rootHash` of the checkpoint.
4. A cryptographic HMAC-SHA256 manifest signature is generated using `AUDIT_ARCHIVE_HMAC_SECRET`.
5. The checkpoint is recorded in `AuditArchiveCheckpoint` with `WORM_SEALED` status.

### 4.2 Data Tamper Resistance
Because each event's hash incorporates the preceding event's hash, any modification to an existing audit record—such as modifying timestamps, changing clinical notes, altering user attribution, or omitting an event—invalidates the entire subsequent chain and causes the root hash and HMAC signature to mismatch.

---

## 5. Continuous Audit Integrity Verifier Worker

### 5.1 Verification Algorithm
The `AuditIntegrityVerifier` runs on a scheduled cadence:
1. Retrieves the sealed checkpoint and associated archive payload.
2. Validates the HMAC-SHA256 manifest signature against the shared secret.
3. Re-computes the rolling hash chain sequentially from record 0 through $N$.
4. Asserts that the computed root hash matches `checkpoint.rootHash`.
5. Checks for monotonic sequence gaps or missing intermediate events.

### 5.2 Tamper Escalation
If any verification step fails:
- The verifier logs an emergency critical error (`CRITICAL: Audit integrity violation detected`).
- Dispatches an immediate **`P1_CRITICAL`** operational alert (`انتهاك سلامة سجلات التدقيق المشفرة`).
- Escalates directly to the security incident response team via high-priority notification channels.
