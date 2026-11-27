# Multi-Branch Scalability & Distributed Platform Architecture

## 1. Overview & Architectural Goals

Lamssa is designed as a multi-tenant, multi-branch clinical management platform for healthcare networks, specialized medical centers, and polyclinics. A healthcare organization (tenant clinic) may operate multiple physical clinic locations (branches), each with its own physical rooms, counters, practitioner schedules, and local inventory, while sharing a unified patient medical record (with appropriate consent and role authorization) and centralized enterprise governance.

The platform achieves multi-branch scalability through:
1. **Stateless API Replicas:** The NestJS application tier maintains zero in-memory session or transaction state, allowing arbitrary horizontal pod scaling (HPA) behind a cloud load balancer.
2. **Branch-Scoped Real-Time Messaging:** Event channels are strictly partitioned by tenant and branch (`clinic:<clinicId>:branch:<branchId>:queue`), ensuring branch staff only receive updates for their active location.
3. **Distributed Session Offloading:** Distributed caching of hashed session credentials reduces database read amplification across replicas while maintaining authoritative PostgreSQL validation.
4. **Strict PostgreSQL Multitenancy & Row-Level Security:** Every database table partitions records by `clinicId` and associates branch-specific entities through explicit `branchId` foreign keys and `BranchMembership` junction records.

---

## 2. Multi-Branch Logical & Data Architecture

### 2.1 Branch Isolation Model
- **Tenant Clinic (`Clinic`):** Represents the legal healthcare entity and billing root.
- **Physical Branch (`Branch`):** Represents a physical location belonging to a clinic, identified by `branchId`.
- **Branch Membership (`BranchMembership`):** Associates staff members (`Membership`) with specific branches and assigns branch-scoped operational permissions.
- **Branch-Specific Resources:**
  - Queue management (tickets, counters, call-screens)
  - Appointment slots, physical rooms, and practitioner schedules
  - Physical pharmacy / consumable inventory locations
  - Branch cash drawers, POS terminals, and daily financial reconciliation

### 2.2 Shared Clinical Foundation
While operational queues and physical inventory are strictly branch-scoped, longitudinal patient clinical records (encounters, diagnoses, allergies, vitals, growth analytics, dental charts) belong to the tenant clinic. Access across branches is governed by:
- Active clinical privileges within the clinic tenant.
- Explicit clinical encounter assignment or treating practitioner relationship.
- Emergency break-glass access protocols (`EmergencyBreakGlassAccess`) with mandatory audit logging.

---

## 3. Horizontal Scaling & Replica Management

### 3.1 Statelessness Principles
Each NestJS API replica container runs as a stateless worker:
- **No In-Memory User Sessions:** Session lookups check the distributed Redis cache (60s TTL) or the PostgreSQL `Session` table directly.
- **No Local File Storage:** All uploaded clinical media, photo comparisons, and documents are stored statelessly in Google Cloud Storage using customer-managed encryption keys (CMEK).
- **Stateless Background Jobs:** Tasks and event emissions rely on database state and distributed message passing.

### 3.2 Autoscaling Budget (HPA)
In production, the Kubernetes Horizontal Pod Autoscaler (HPA) scales the API deployment between 2 and 10 replicas based on CPU (70%) and memory (80%) utilization.
- Maximum pods: 10 replicas
- Database connection pool per pod: `max = 15`
- Total database connection consumption: $10 \times 15 = 150$ connections
- Cloud SQL instance connection limit: `max_connections = 200`
- Headroom: 50 connections reserved for migrations, administrative tasks, and emergency maintenance.

---

## 4. Branch-Scoped Event Routing

### 4.1 Channel Partitioning Convention
Real-time Server-Sent Events (SSE) and WebSocket queue updates are partitioned using a deterministic, tenant-isolated naming convention:
```
clinic:<clinicId>:branch:<branchId>:queue
```
For clinic-wide administrative broadcasts, the channel defaults to `main`:
```
clinic:<clinicId>:branch:main:queue
```

### 4.2 Security & Privacy Guarantees
- **Tenant Cross-Talk Prevention:** Channel names strictly incorporate the `clinicId` UUID, preventing any subscription to another tenant's real-time events.
- **Branch Context Verification:** API gateways and event controllers verify that the subscribing user possesses active `BranchMembership` for the specified `branchId`.
- **Zero Patient PHI:** Event payloads omit patient names, civil IDs, diagnoses, and medical details. Payloads transmit only operational tokens:
  ```json
  {
    "eventId": "e6f490ad-0c31-4c31-893d-d477e382d6b3",
    "clinicId": "e3199585-1bb7-4cf2-b341-0d3261081981",
    "branchId": "48f029cb-986c-4b57-a923-a1fb9f8e5b4b",
    "topic": "queue",
    "ticketNumber": "A-104",
    "counterNumber": 2,
    "revision": 12,
    "timestamp": 1763690400000
  }
  ```

---

## 5. High-Concurrency Mutexes & Monotonic Sequencing

### 5.1 Branch Queue Numbering
Queue ticket numbers must be strictly monotonic and unique per branch day. Concurrency conflicts during simultaneous ticket generation are resolved via PostgreSQL transaction isolation:
```sql
SELECT nextval('queue_ticket_seq_' || :branchId);
```
Or row-level locking on the branch daily queue counter:
```sql
SELECT current_ticket_number 
FROM branch_queue_sequences 
WHERE branch_id = :branchId AND service_date = CURRENT_DATE 
FOR UPDATE;
```

### 5.2 Branch Inventory Consumption
Dispensing medications or consuming consumable supplies during a clinical encounter draws from branch-specific stock. Multi-practitioner concurrency is protected against overselling by row-level locking (`SELECT ... FOR UPDATE`) and non-negative database check constraints:
```sql
UPDATE inventory_items 
SET stock_level = stock_level - :quantity 
WHERE id = :itemId AND branch_id = :branchId AND stock_level >= :quantity;
```
If available stock is insufficient, the transaction fails closed, preventing negative inventory or unrecorded discrepancies.

### 5.3 Idempotency Replay Protection
All mutating operations (such as payment allocation, ticket issuance, or clinical sign-off) require an `Idempotency-Key` header. In a distributed multi-replica deployment, idempotency tokens are evaluated atomically in PostgreSQL to ensure that duplicate or retried HTTP requests return the original result without executing duplicate mutations.
