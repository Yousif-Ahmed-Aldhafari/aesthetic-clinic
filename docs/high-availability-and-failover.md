# High Availability, Database Failover & Multi-Zone Resilience

## 1. Overview & High Availability SLA

Lamssa's production infrastructure in Google Cloud region `me-central2` (Dammam, Saudi Arabia) is architected for zero data loss and automated multi-zone fault recovery.

### 1.1 Availability Objectives
- **Target Uptime:** 99.95% monthly availability for clinical and operational APIs.
- **Recovery Point Objective (RPO):** **0 seconds** for committed database transactions. Synchronous block-level replication guarantees no data loss upon primary zone failure.
- **Recovery Time Objective (RTO):** **< 60 seconds** for automated database failover, and **< 15 seconds** for application pod rescheduling.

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
1. **Health Detection (< 15s):** Cloud SQL regional control plane detects loss of primary heartbeat.
2. **Standby Promotion (< 30s):** Control plane mounts the synchronized persistent disk to the standby instance in `me-central2-b` and starts PostgreSQL crash recovery.
3. **DNS Switchover (< 15s):** The internal Cloud SQL DNS name (`cloudsql.internal`) is updated to point to the new primary instance IP in `me-central2-b`.
4. **Total Failover Time:** Completed within **45 to 60 seconds** without human intervention.

---

## 3. Application Reconnection & Error Recovery

During a Cloud SQL failover, the database will temporarily close active sockets and reject new connections for ~30–45 seconds. The Lamssa application platform is engineered to handle this transition cleanly:

### 3.1 SQLSTATE Transient Codes Encountered
- `57P01` (`admin_shutdown`): Emitted when the failing primary instance begins termination.
- `08006` / `08001` (`connection_failure`): Emitted as network sockets to the old primary are severed.
- `57P03` (`cannot_connect_now`): Emitted while the standby instance is replaying WAL logs and finalizing promotion.

### 3.2 Recovery Protocol (`ConnectionManagementService`)
1. **Socket Cleanup:** Connections that encounter socket errors are evicted from the pool immediately.
2. **Idempotency Gate:** Mutating transactions fail closed without blind retries, protecting financial ledgers and medical records from duplicate execution.
3. **Backoff Re-Acquisition:** Read operations and idempotent queries initiate exponential backoff (20ms, 40ms, 80ms) with jitter, waiting for DNS resolution and standby readiness.
4. **Pool Reconstitution:** Once the standby instance accepts connections (`57P03` clears), the pool dynamically reconstitutes healthy connections.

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
