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
1. **Application Role Separation:** The runtime role (`lamssa_app` / `lamssa_test_app`) must NOT inherit the migration owner role and must NOT possess `SUPERUSER`, `BYPASSRLS`, or `CREATEDB` attributes.
2. **Immutability of Legal Holds:** Unprivileged runtime roles must be verifiably barred from executing `DELETE` or `TRUNCATE` operations on `AuditLegalHold` and `AuditRetentionPolicy`.
3. **Session Cache Invalidation:** Redis cache invalidation must trigger authoritative database lookups, ensuring that stale pre-disaster sessions cannot bypass revoked privileges or suspended credentials.
