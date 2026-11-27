# PostgreSQL Bounded Connection Management & Retry Safety Architecture

## 1. Overview & Operational Principles

PostgreSQL connection management in Lamssa is engineered to provide bounded resource consumption, resilient failover handling, and strict clinical/financial transaction safety across horizontally scaled application replicas.

The platform uses direct PostgreSQL connection pooling via `@prisma/adapter-pg` and the underlying `pg.Pool` driver, orchestrated by the `ConnectionManagementService`. This design eliminates external single points of failure (such as self-managed PgBouncer daemons) while guaranteeing deterministic connection budgeting across Kubernetes pods.

---

## 2. Connection Budget & Capacity Allocation

### 2.1 Instance-Level Sizing
In production, Cloud SQL Regional instances are configured with `max_connections = 200`. This instance budget is partitioned across workloads as follows:

| Consumer | Sizing Formula | Total Reserved |
| :--- | :--- | :---: |
| **API Replica Pods (HPA max 10)** | 10 pods $\times$ 15 connections/pod | 150 |
| **Background Job Runners** | 2 workers $\times$ 5 connections/worker | 10 |
| **Database Migrator Job** | 1 runner $\times$ 5 connections | 5 |
| **Administrative & Backup Tools** | Cloud SQL Viewer / Backup operator | 10 |
| **Superuser Emergency Headroom** | Reserved for DB administration | 25 |
| **Total Allocation** | — | **200** |

### 2.2 Pool Configuration Parameters
Each NestJS API replica configures its PostgreSQL client pool with bounded limits:
- `DATABASE_POOL_MAX` (default: 15): Maximum concurrent connections per container pod.
- `DATABASE_POOL_CONNECTION_TIMEOUT_MS` (default: 5000): Maximum wait time (5s) for a client to acquire an available connection before failing closed with a timeout error.
- `DATABASE_POOL_IDLE_TIMEOUT_MS` (default: 10000): Time (10s) before an unused connection is terminated to release database memory.
- `DATABASE_POOL_MAX_LIFETIME_MS` (default: 1800000): Maximum connection age (30 minutes) before retirement, preventing TCP socket staleness and memory fragmentation.

---

## 3. Real-Time Observability & Pool Metrics

The `ConnectionManagementService` exposes real-time telemetry via `getPoolStats()`:
- `total`: Total allocated connections in the pool (`active + idle`).
- `active`: Connections currently executing database queries.
- `idle`: Connections waiting in the pool ready for immediate checkout.
- `waiting`: Queued requests waiting for a free connection slot.
- `timeoutsCount`: Cumulative count of connection acquisition timeouts.
- `retriesCount`: Cumulative count of successful or attempted query retries.
- `reconnectsCount`: Cumulative count of connection re-establishments following network blips.

All metrics are published with low-cardinality Prometheus labels (`clinic_id` is excluded or hashed) and strictly zero patient PHI.

---

## 4. Transient Error Classification

PostgreSQL produces distinct SQLSTATE error codes during transient infrastructure events (such as primary-to-secondary failover or high concurrency lock contention). The `ConnectionManagementService` classifies errors into transient and permanent categories:

```typescript
const TRANSIENT_PG_ERROR_CODES = new Set([
  '40001', // serialization_failure (concurrency conflict)
  '40P01', // deadlock_detected (deadlock cycle broken by server)
  '57P01', // admin_shutdown (Cloud SQL failover initiation)
  '57P03', // cannot_connect_now (Cloud SQL replica promotion recovery)
  '08006', // connection_failure (broken socket / TCP reset)
  '08001', // sqlclient_unable_to_establish_sqlconnection
]);
```

### 4.1 Transient vs. Permanent Errors
- **Transient Errors:** Lock contention, deadlocks, and network connection resets caused by Cloud SQL failover. These are candidates for retry if and only if the operation is marked safe.
- **Permanent Errors:** Syntax errors (`42601`), foreign key violations (`23503`), unique constraint violations (`23505`), and check constraint failures (`23514`). These fail immediately without retry.

---

## 5. Intelligent Transaction Retry Engine & Non-Idempotent Mutation Safety

### 5.1 The Blind Retry Threat
In healthcare and financial software, blindly retrying failed mutations is catastrophic:
- If a payment posting transaction encounters a connection drop after committing but before acknowledging to the client, an automatic retry would double-charge the patient or create duplicate accounting ledger entries.
- If a medication dispensing transaction retries blindly, inventory would be deducted twice and duplicate prescription dispense records would be generated.

### 5.2 Retry Safety Verification
The `ConnectionManagementService.withTransactionRetry` method enforces a strict safety check:
```typescript
if (!options.isRetrySafe) {
  this.logger.warn(`Transient database error on non-retry-safe operation [${operationName}]; failing closed without retry`);
  throw err;
}
```
Retries are permitted ONLY when:
1. The operation is a read-only query (e.g., retrieving patient history or fetching clinic settings).
2. The mutation includes an atomic idempotency token that guarantees duplicate requests are harmlessly deduplicated in the database.

### 5.3 Exponential Backoff with Jitter
When a retry-safe operation encounters a transient error, the engine applies truncated exponential backoff with full jitter to avoid thundering-herd synchrony against a recovering database:
$$t_{\text{backoff}} = \text{base} \times 2^{\text{attempt}} \pm \text{jitter}$$
- Base delay: 20 ms
- Maximum attempts: 3
- Maximum delay cap: 500 ms

---

## 6. Graceful Pool Draining on Pod Eviction & Maintenance

When Kubernetes initiates pod termination (rolling deployment, horizontal scaling down, or node draining):
1. Pod receives `SIGTERM`.
2. NestJS invokes `onApplicationShutdown()` on `ConnectionManagementService`.
3. The service marks `isShuttingDown = true` and rejects any new connection requests with an immediate 503 Service Unavailable error.
4. The service polls active transactions every 100 ms, waiting up to 10 seconds for in-flight operations to commit.
5. Once active transactions reach zero (or the 10s deadline expires), all pooled connections are terminated cleanly, ensuring no orphaned transactions remain on PostgreSQL.
