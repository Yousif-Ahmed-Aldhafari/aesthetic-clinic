# Durable Alerting, Outbox Dispatching & Escalation Architecture

## 1. Overview
The Lamssa alerting system provides durable, highly available operational alerting and external notification routing for multi-pod Kubernetes deployments. It guarantees that critical infrastructure and security events are recorded reliably in PostgreSQL before dispatch, deduplicated across application instances, and safely delivered to external escalation channels without message loss during network partitions or pod restarts.

---

## 2. Architecture & Data Flow

```
[Application / Subsystems]
       │
       ▼
[OperationalAlertService] ───────────┐
       │                             │ Atomic Transaction
       ▼                             ▼
[OperationalAlert Table]   [AlertOutboxMessage Table]
  (Deduplication & State)    (Transactional Outbox)
                                     │
                                     ▼
                          [AlertOutboxDispatcher]
                           (Distributed Leases)
                                     │
           ┌─────────────────────────┼─────────────────────────┐
           ▼                         ▼                         ▼
   [Webhook Adapter]       [PagerDuty Adapter]       [OpsGenie Adapter]
   (HMAC-SHA256 Signed)     (Fails Safe Local)        (Fails Safe Local)
```

---

## 3. Durable Alert Lifecycle

### 3.1 Severity Levels
- **`P1_CRITICAL`**: Service outage, cryptographic custody failure, audit log integrity violation, or database pool exhaustion. Immediate escalation to on-call engineers.
- **`P2_MAJOR`**: Subsystem degradation, clinical asset storage latency, or payment gateway failures. PagerDuty / OpsGenie escalation within 15 minutes.
- **`P3_WARNING`**: Elevated error rates, high resource utilization, or transient retry spikes. Webhook notifications to operational dashboard.
- **`P4_INFO`**: Informational operational notifications and scheduled maintenance notices.

### 3.2 Deduplication Engine
Alerts are identified by a deterministic `deduplicationKey` (e.g., `db-exhaustion-clinic-a`, `kms-unreachable`).
- When a recurring alert fires with the same key, `OperationalAlertService` increments `eventCount` and updates `lastObservedAt` on the existing row.
- If the alert was in `RESOLVED` state, it is transitioned back to `OPEN`, resetting `resolvedAt` and enqueueing a new outbox notification.
- This prevents notification storms while preserving visibility of recurring issues.

### 3.3 State Progression
- **`OPEN`**: Alert newly triggered or reopened.
- **`ACKNOWLEDGED`**: Responder has acknowledged receipt (`acknowledgedAt`, `acknowledgedByUserId`).
- **`RESOLVED`**: Root cause mitigated or healed (`resolvedAt`, `resolvedByUserId`).

---

## 4. Transactional Outbox & Distributed Lease Dispatcher

### 4.1 At-Least-Once Delivery Guarantee
Notifications are inserted into the `AlertOutboxMessage` table within the same PostgreSQL transaction that creates or updates the `OperationalAlert`. If the application pod crashes or is terminated immediately after inserting the alert, the outbox message remains safely persisted in PostgreSQL.

### 4.2 Distributed Lease Management
Multiple `AlertOutboxDispatcher` workers running across distinct Kubernetes pods query eligible messages using transaction-safe row locking:
```sql
SELECT * FROM "AlertOutboxMessage"
WHERE "status" IN ('PENDING', 'FAILED', 'PROCESSING')
  AND ("leasedUntil" IS NULL OR "leasedUntil" < NOW())
  AND "nextAttemptAt" <= NOW()
ORDER BY "createdAt" ASC
LIMIT 10
FOR UPDATE SKIP LOCKED;
```
- Each acquired message is stamped with `leasedBy = <pod-id>` and `leasedUntil = NOW() + INTERVAL '30 seconds'`.
- If a pod crashes during network dispatch, its lease expires, allowing standby pods to reclaim the message automatically.
- On graceful shutdown (`SIGTERM`), workers immediately release active leases back to `PENDING` status.

### 4.3 Exponential Backoff with Jitter
When an external notification endpoint fails with a transient error (e.g., HTTP 500, network timeout, or HTTP 429 rate limit):
1. `attempts` count is incremented.
2. Backoff interval is computed: `interval = min(baseInterval * 2^(attempts-1) + jitter, maxInterval)`.
3. `nextAttemptAt` is updated, and status reverts to `FAILED`.
4. If `attempts >= maxAttempts` (default: 5) or the error is non-retryable (e.g., HTTP 400 Bad Request), the message transitions to `DEAD_LETTER`.

---

## 5. Notification Adapters

### 5.1 Webhook Notification Adapter
- Emits POST requests containing the standardized JSON alert payload.
- Computes an HMAC-SHA256 signature across the request body using `ALERT_WEBHOOK_SECRET` and attaches it in the `X-Lamssa-Signature` header.
- Enforces a 5000ms HTTP timeout.

### 5.2 PagerDuty & OpsGenie Adapters
- Implement the neutral `NotificationAdapter` interface.
- Fail safe in local and test environments when production API keys are absent, logging debug traces without blocking the outbox loop or causing runtime exceptions.
