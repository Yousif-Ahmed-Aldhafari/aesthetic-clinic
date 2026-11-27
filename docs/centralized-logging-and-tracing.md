# Centralized Logging, Tracing & Metrics Architecture

## 1. Overview
Lamssa implements an enterprise-grade observability pipeline designed specifically for high-security healthcare environments. It adheres to strict privacy and data sovereignty requirements by sanitizing all operational logs, distributed traces, and Prometheus metrics prior to emission, ensuring that Protected Health Information (PHI) and Personally Identifiable Information (PII) never leak into monitoring backends.

---

## 2. Structured JSON Logging

### 2.1 Format & Schema
All application logs are formatted as single-line JSON objects conforming to the following structure:
```json
{
  "timestamp": "2026-11-27T10:45:00.123Z",
  "level": "info",
  "message": "Clinical consultation completed",
  "requestId": "req-9b8e-4a11",
  "correlationId": "corr-c72f-110a",
  "method": "POST",
  "path": "/api/v1/clinics/:clinicId/consultations",
  "statusCode": 200,
  "durationMs": 42.5,
  "clinicId": "65723885-09b4-4beb-8cb7-71a442f1ee17",
  "userId": "baa88019-f1e3-442d-9537-b89ff4372db0",
  "ip": "192.168.1.0/24",
  "metadata": {}
}
```

### 2.2 Deep PII/PHI Redaction Engine
Logs undergo recursive scrubbing in `apps/api/src/observability/redact.ts`:
- **Patient Identifiers:** National IDs, patient names, phone numbers, email addresses, and dates of birth are replaced with `[REDACTED]`.
- **Clinical Data:** Diagnostic codes, clinical impression notes, prescription drug names, dosage amounts, and anatomical locations are scrubbed.
- **Security Credentials:** Bearer tokens, passwords, cookies, CSRF tokens, HMAC signatures, and encryption keys are removed or masked.
- **Client IP Masking:** Client IP addresses are truncated to their subnet boundary (`/24` for IPv4, `/64` for IPv6).
- **Error Chains:** Recursive inspection sanitizes error cause chains and stack traces to eliminate embedded SQL parameters or raw HTTP payloads.

---

## 3. Distributed OpenTelemetry Tracing

### 3.1 Trace Context Propagation
Lamssa utilizes the W3C TraceContext standard:
- Headers `traceparent` (e.g., `00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01`) and `tracestate` are propagated across incoming requests, internal services, and background workers.
- Each trace correlates the user's initial browser action with API gateway routing, NestJS controllers, repository calls, and asynchronous background tasks.

### 3.2 SQL Statement Sanitization
Database query spans captured by the tracing instrumentation strip all sensitive query literals:
- String literals (`'...'`) are replaced with `'?'`.
- Numeric literals are replaced with `?`.
- Identifiers and parameterized query skeletons are preserved to allow query performance analysis without capturing confidential patient data.

---

## 4. Prometheus Metrics & Cardinality Protection

### 4.1 Strict Low-Cardinality Enforcement
To prevent memory exhaustion and metric backend degradation caused by metric label explosion:
- Route paths are normalized to parameterized route templates (e.g., `/api/v1/patients/:id` instead of `/api/v1/patients/12345`).
- Status codes are grouped into HTTP families (`2xx`, `3xx`, `4xx`, `5xx`).
- Dynamic user UUIDs, patient UUIDs, and random IDs are strictly forbidden as metric labels.
- Unrecognized or non-whitelisted label values are coalesced into `other` or `unknown`.

### 4.2 Core Operational Metrics
- `lamssa_http_requests_total`: Total HTTP requests counter labeled by `method`, `route`, `status_code_family`.
- `lamssa_http_request_duration_seconds`: Request duration histogram.
- `lamssa_database_active_connections`: Current active database connections.
- `lamssa_database_wait_duration_seconds`: Time spent waiting for a pool connection.
- `lamssa_alerts_total`: Operational alerts triggered labeled by `subsystem`, `severity`.
- `lamssa_outbox_queue_depth`: Count of pending outbox messages awaiting dispatch.

---

## 5. Kubernetes OpenTelemetry Collector Deployment
The OpenTelemetry Collector is deployed as a managed Kubernetes deployment (`deploy/kubernetes/12-otel-collector.yaml`):
- Receives OTLP traces and metrics on port `4317` (gRPC) and `4318` (HTTP).
- Scrapes Prometheus endpoints from application pods over mutual TLS within the cluster.
- Proxies telemetry to regional cloud monitoring endpoints (`me-central2`) while dropping unapproved external traffic.
