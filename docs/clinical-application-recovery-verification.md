# Clinical Application Recovery Verification

## 1. Overview
Restoring database tables and asset blobs is insufficient to declare a disaster recovery operation successful. The application tier must be able to reconnect, authenticate, establish tenant contexts, enforce least privilege, and resume clinical operations without data corruption or unauthorized elevation of privilege.

---

## 2. Health & Readiness Semantics

Lamssa defines strict operational semantics for its health endpoints:

### 2.1 Liveness (`GET /health`)
- **Purpose:** Indicates whether the NestJS HTTP process is responsive.
- **Header:** `Cache-Control: no-store`
- **Response:** `200 OK` with `{ status: "ok" }`.
- **Failure Mode:** If the process is deadlocked or unhandled promise rejection occurs, container orchestrators (e.g. Kubernetes) will restart the container.

### 2.2 Readiness (`GET /health/ready`)
- **Purpose:** Confirms that the database connection pool is active, migrations are applied, and query execution succeeds (`SELECT 1`).
- **Header:** `Cache-Control: no-store`
- **Response:** `200 OK` with `{ status: "ready" }`.
- **Failure Mode:** If database connectivity is severed or the restored schema is inaccessible, returns `503 Service Unavailable`, preventing the ingress load balancer from routing clinical traffic to an unready pod.

---

## 3. Post-Restore Security & Least Privilege Verification

Following a database restoration:
1. **Application Role Separation:** The runtime role (`lamssa_app` / `lamssa_test_app`) must NOT inherit the migration owner role and must NOT possess `SUPERUSER`, `BYPASSRLS`, or `CREATEDB` attributes. `assertRuntimeRole` rejects connection if the role possesses unsafe superuser or table ownership privileges.
2. **Immutability of Legal Holds:** Unprivileged runtime roles must be verifiably barred from executing `DELETE` or `TRUNCATE` operations on `AuditLegalHold` and `AuditRetentionPolicy`.
3. **Session Cache Invalidation:** Redis cache invalidation must trigger authoritative database lookups, ensuring that stale pre-disaster sessions cannot bypass revoked privileges or suspended credentials.

---

## 4. Automated Full-Stack Recovery Test Harness (`scripts/verify-full-app-recovery.mjs`)

Integrated into Stage 4 of `npm run dr:qualify-fullstack`, the test harness executes the full clinician recovery journey:
1. Seeds/verifies synthetic doctor and clinical records on the restored isolated PostgreSQL 16 cluster.
2. Spawns the NestJS application container (`node apps/api/dist/main.js`) on an ephemeral port.
3. Polls `/api/v1/health/ready` until `200 OK` (measured container boot latency).
4. Obtains CSRF token via `GET /api/v1/auth/csrf`.
5. Authenticates synthetic clinician via `POST /api/v1/auth/login`.
6. Selects clinic context via `POST /api/v1/auth/clinic`.
7. Retrieves clinical patient and encounter records (`200 OK`).
8. Adversarially attempts foreign clinic patient access, asserting tenant boundary isolation (`HTTP 404 / 403`).
9. Asserts unauthenticated access rejection (`HTTP 401 Unauthorized`).
10. Tears down test API process gracefully via `SIGTERM`.

---

## 5. Measured Recovery Objectives

| Metric Component | Measured Duration | SLA Target | Verdict |
| :--- | :--- | :--- | :--- |
| **Database Restore (`pg_restore`)** | 11.90s | N/A (sub-step) | OPTIMAL |
| **Application Process Cold Boot** | 2.63s | N/A (sub-step) | OPTIMAL |
| **Clinician Auth & Query Readback** | 0.93s | N/A (sub-step) | OPTIMAL |
| **Full Application RTO** | **15.56s** | **< 900s (15m)** | **COMPLIANT** |
| **PITR WAL Replay Resolution** | **0.20s** | **< 5.0s** | **COMPLIANT** |
| **Operational Production RPO** | **< 300s** | **< 300s (5m)** | **COMPLIANT** |
