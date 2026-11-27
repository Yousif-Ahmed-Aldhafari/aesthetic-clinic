# Distributed Event Bus & Reliability Architecture

## 1. Overview & Mission

Operating Lamssa across multiple physical clinic branches and horizontally scaled application replicas requires low-latency, real-time message dispatch for clinic queue management, calling displays, and operational state changes, coupled with distributed session management.

The distributed platform components must guarantee:
1. **Tenant & Branch Isolation:** Zero message leakage across distinct clinics or physical branches.
2. **Healthcare Privacy (Zero PHI):** Total exclusion of protected health information (PHI) from message payloads and channel names.
3. **High Availability & Graceful Degradation:** Resilient operation during Redis outages with automatic fallback to local in-memory broadcast and authoritative PostgreSQL session verification.
4. **Deduplication:** Automatic suppression of duplicate event deliveries within a 60-second window.

---

## 2. Distributed Event Bus Architecture (`DistributedEventBusService`)

### 2.1 Multi-Transport Inversion
`DistributedEventBusService` implements a decoupled event bus that supports both distributed and local transports:
- **Redis Pub/Sub:** In multi-replica staging and production environments, events published on one pod are broadcast across Redis channels to all listening pods.
- **In-Memory Fallback:** In single-node development, testing, or during a Redis connection outage, the service seamlessly degrades to Node.js `EventEmitter` without throwing unhandled exceptions or disrupting clinic operations.

```
+-------------------------------------------------------+
|                NestJS API Pod Replicas                |
|                                                       |
|  [Pod 1]                   [Pod 2]                    |
|  Publish Event             Subscribe Listener         |
|      |                          ^                     |
|      v                          |                     |
|  +----------------------------------+                 |
|  |   DistributedEventBusService     |                 |
|  +----------------------------------+                 |
|      |                          ^                     |
+------|--------------------------|---------------------+
       |                          |
       v                          |
+-------------------------------------------------------+
|             Google Cloud Memorystore (Redis)           |
|  Channel: clinic:<clinicId>:branch:<branchId>:queue   |
+-------------------------------------------------------+
```

### 2.2 Channel Scoping Model
Channels are generated deterministically to enforce strict boundaries:
```
clinic:<clinicId>:branch:<branchId>:<topic>
```
- `<clinicId>`: UUID of the tenant clinic.
- `<branchId>`: UUID of the physical branch, or `main` for clinic-wide notifications.
- `<topic>`: Operational category (e.g., `queue`, `inventory`, `system`).

Subscribers register listeners for specific channels. Cross-branch and cross-tenant subscriptions are rejected at the controller tier.

### 2.3 Event Deduplication
High-frequency message publishing (e.g., multiple pods broadcasting ticket updates) can cause duplicate deliveries. The service maintains an in-memory sliding deduplication cache:
- Events include a globally unique `eventId` UUID.
- When an event arrives, the service checks whether `eventId` has been seen within the preceding 60 seconds.
- Duplicate events are discarded immediately before listener invocation.
- A background timer purges stale cache entries every 60 seconds.

### 2.4 Strict Healthcare Privacy (Zero PHI)
In compliance with healthcare data protection standards (HIPAA, Saudi NDMO/PDPL):
- Channel names MUST NOT contain patient identifiers, patient file numbers, or names.
- Event payloads contain only non-sensitive operational identifiers:
  - `eventId`: UUID
  - `clinicId`: UUID
  - `branchId`: UUID or null
  - `topic`: String (`queue`)
  - `ticketNumber`: Alphanumeric token (e.g., `A-102`)
  - `counterNumber`: Integer (e.g., `3`)
  - `revision`: Monotonic counter
  - `timestamp`: Epoch milliseconds
- All patient details (patient name, age, diagnoses, treatment notes) must be fetched by authenticated client requests via authorized, audited REST endpoints.

---

## 3. Distributed Session Cache (`DistributedSessionCacheService`)

### 3.1 Session Offloading & Cryptographic Keys
In a horizontally scaled deployment, authenticating every HTTP request against the PostgreSQL database creates substantial read amplification. `DistributedSessionCacheService` provides an in-memory session cache:
- **Hashed Cache Keys:** Raw session tokens are never stored in plaintext as Redis keys. Instead, keys are derived via SHA-256:
  ```
  sess:v1:<sha256(token)>
  ```
- **Bounded TTL (60s):** Cached sessions expire automatically after 60 seconds. This short TTL ensures that session revocations or permission demotions propagate across all replicas within one minute even if explicit invalidation messages are delayed.

### 3.2 Instant Revocation Invalidation
When a user logs out, their session is explicitly revoked, or their account status is changed:
1. The session record in the PostgreSQL `Session` table is marked revoked.
2. `DistributedSessionCacheService.invalidate(token)` immediately deletes the hashed key from Redis.
3. If an entire user account is suspended or role modified, `DistributedSessionCacheService.invalidateUser(userId)` purges all cached sessions associated with that user ID across all branches.

### 3.3 Authoritative Database Fallback
The distributed cache is strictly an acceleration layer. If Redis is down, unreachable, or times out:
1. The service logs a structured warning (`Redis session cache get failed; falling back to authoritative database`).
2. The authentication guard falls back seamlessly to query the authoritative PostgreSQL `Session` table.
3. Client requests continue processing without interruption.

---

## 4. Health Checks & Observability

Both distributed services provide built-in health probes:
- `DistributedEventBusService.healthCheck()`: Returns provider type (`redis` or `in-memory`), active subscription counts, and Redis connectivity status.
- `DistributedSessionCacheService.healthCheck()`: Returns operational status and underlying transport health.

These probes are wired into the Kubernetes readiness and liveness endpoints (`/healthz` and `/livez`) to ensure traffic is only routed to healthy pods.
