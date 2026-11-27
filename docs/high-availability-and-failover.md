# High Availability, Database Failover & Multi-Zone Resilience

## 1. Overview & High Availability Objectives

Lamssa's production infrastructure in Google Cloud region `me-central2` (Dammam, Saudi Arabia) is architected for high resilience, multi-zone fault recovery, and zero data loss on committed transactions.

### 1.1 Service Level Objectives (SLOs) & Measured Targets
- **Target Uptime:** 99.95% monthly availability for clinical and operational APIs.
- **Recovery Point Objective (RPO):** Target RPO is **0 seconds** for committed transactions. Synchronous block-level replication across regional persistent disks targets zero data loss upon primary zone failure. Note: RPO remains an architectural target until empirically measured and verified in staging disaster recovery drills (Step 9.6).
- **Recovery Time Objective (RTO):** Target RTO is typically **60 to 120 seconds** for automated Cloud SQL failover and PostgreSQL crash recovery, and **< 15 seconds** for application pod rescheduling. Sub-60-second recovery is not guaranteed under all circumstances, as failover duration depends on database write load, active uncommitted transactions, and WAL replay length during crash recovery.

---

## 2. Cloud SQL Regional High Availability Architecture

### 2.1 Regional High Availability Topology
Google Cloud SQL Regional instances deploy two synchronized PostgreSQL nodes across distinct physical availability zones:
- **Primary Node:** Located in `me-central2-a`. Serves all read and write database connections.
- **Standby Node:** Located in `me-central2-b`. Maintained in continuous synchronous replication with the primary via regional persistent disks.
- **Location Preference Configuration (`infra/modules/postgres/main.tf`):**
  ```hcl
  location_preference {
    zone           = var.primary_zone   # me-central2-a
    secondary_zone = var.secondary_zone # me-central2-b
  }
  ```

```
+-----------------------------------------------------------------------------------+
|                        Google Cloud Region: me-central2                           |
|                                                                                   |
|  +-------------------------------------+   +------------------------------------+ |
|  |        Zone: me-central2-a          |   |        Zone: me-central2-b         | |
|  |                                     |   |                                    | |
|  |  +-------------------------------+  |   |  +-------------------------------+ | |
|  |  |      Cloud SQL Primary        |  |   |  |       Cloud SQL Standby       | | |
|  |  |  (Serving Reads & Writes)     |  |   |  |   (Synchronous Replication)   | | |
|  |  +---------------+---------------+  |   |  +---------------+---------------+ | |
|  |                  |                  |   |                  ^                 | |
|  |                  +======== Regional Persistent Disk =======+                 | |
|  |                                     |   |                                    | |
|  |  +-------------------------------+  |   |  +-------------------------------+ | |
|  |  |     GKE Worker Nodes (Zone A) |  |   |  |    GKE Worker Nodes (Zone B)  | | |
|  |  |   - API Pod Replica 1         |  |   |  |  - API Pod Replica 2          | | |
|  |  |   - Redis Master              |  |   |  |  - Redis Replica              | | |
|  |  +-------------------------------+  |   |  +-------------------------------+ | |
|  +-------------------------------------+   +------------------------------------+ |
+-----------------------------------------------------------------------------------+
```

### 2.2 Automated Failover Sequence
When the primary zone `me-central2-a` experiences hardware, network, or data center failure:
1. **Health Detection (typically ~10–15s):** Cloud SQL regional control plane detects loss of primary heartbeat or zone partition.
2. **Standby Disk Attachment & Crash Recovery (typically ~30–60s):** The Google Cloud control plane reattaches the regional persistent disk to the standby virtual machine in `me-central2-b` and initiates PostgreSQL crash recovery, replaying committed WAL records.
3. **Internal Routing Switchover (typically ~10–15s):** The internal Cloud SQL connection endpoint (Private Service Access IP / internal DNS name) is updated to route client traffic to the newly promoted primary instance in `me-central2-b`.
4. **Total Expected Failover Time:** Typically **60 to 120 seconds**, subject to database crash recovery duration.

---

## 3. Application Reconnection & Error Recovery

During a Cloud SQL failover, existing client sockets are abruptly terminated and new connection attempts are rejected while the standby instance is completing promotion and WAL replay:

### 3.1 SQLSTATE Transient Codes Encountered
- `57P01` (`admin_shutdown`): Emitted when the failing primary instance terminates.
- `08006` / `08001` (`connection_failure`): Emitted as TCP sockets to the failed primary are severed.
- `57P03` (`cannot_connect_now`): Emitted while the promoted standby is in recovery mode replaying WAL logs.

### 3.2 Recovery Protocol (`ConnectionManagementService`)
1. **Socket Eviction & Pool Invalidation:** Connections that encounter socket errors (`08006`, `57P01`) are immediately discarded from the pool to avoid serving stale or dead TCP sockets.
2. **Idempotency Gate on Mutations:** Mutating operations without an idempotency key (`isReadOnly = false`) fail closed immediately without retry, preventing duplicate financial payments, inventory stock deductions, or prescription records.
3. **Jittered Exponential Backoff:** Retry-safe read queries and verified idempotent operations apply exponential backoff (20ms, 40ms, 80ms) with full random jitter, polling until the standby completes recovery and begins accepting connections (`57P03` clears).
4. **Dynamic Pool Reconstitution:** Once database connectivity is re-established, the connection pool reconstitutes healthy connections on demand up to the configured `maxConnections` budget.

---

## 4. Multi-Zone Kubernetes Pod Resiliency

### 4.1 Pod Anti-Affinity & Topology Spread
Application replicas are distributed evenly across zones `me-central2-a`, `me-central2-b`, and `me-central2-c` using Kubernetes `topologySpreadConstraints`:
```yaml
topologySpreadConstraints:
  - maxSkew: 1
    topologyKey: topology.kubernetes.io/zone
    whenUnsatisfiable: DoNotSchedule
    labelSelector:
      matchLabels:
        app: lamssa-api
```
If a complete cloud zone is lost, at least 50% of application pods remain online in surviving zones, continuing to serve requests while Kubernetes schedules replacement pods.

### 4.2 Pod Disruption Budget (`deploy/kubernetes/10-pdb.yaml`)
Configured with `maxUnavailable: 1` to ensure that cluster upgrades or node drains evict only one pod at a time, preserving active quorum across multiple zones during routine maintenance.

---

## 5. Maintenance Windows & Zero-Downtime Patching

- **Database Maintenance:** Cloud SQL maintenance windows are configured for Sunday mornings 03:00–04:00 UTC (06:00–07:00 KSA local time). Minor version upgrades and OS patches trigger an automated controlled failover, resulting in <30 seconds of transient connection resets.
- **Application Rolling Updates:** Kubernetes rolling updates use `maxSurge: 1` and `maxUnavailable: 0` during deployments, spinning up new pods and verifying `/healthz` readiness before terminating older replicas.

---

## 6. Distributed Worker High Availability & Outbox Lease Recovery

Added in Step 9.5:
- **Transactional Alert Outbox Dispatcher (`AlertOutboxDispatcher`)**: Operates across multiple concurrent application worker pods.
- **Distributed Lease Concurrency**: Workers acquire message batches using row-level locking (`FOR UPDATE SKIP LOCKED`) and stamp records with `leasedBy = <podId>` and `leasedUntil = NOW() + INTERVAL '30s'`.
- **Crashed Worker Recovery**: If a worker pod crashes or is killed by the OOM-killer while holding active message leases, its lease expires automatically. Surviving worker pods immediately reclaim expired messages (`leasedUntil < NOW()`) and complete delivery without message loss or administrative intervention.
- **Graceful Shutdown Cleanup**: During pod termination (`SIGTERM`), workers automatically release active in-flight leases back to `PENDING` state, enabling instant handoff to surviving pods.
