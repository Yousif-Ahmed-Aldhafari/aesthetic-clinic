# Security Telemetry, PHI Protection & Privacy Safeguards

## 1. Zero-PHI Telemetry Principles
In compliance with the Saudi **Personal Data Protection Law (PDPL)**, National Data Management Office (NDMO) standards, and ISO 27799:
1. **No PHI in Metrics:** Prometheus counters and gauges are strictly forbidden from containing patient identifiers, national IDs, patient names, phone numbers, or free-text clinical notes.
2. **Cardinality Bounds:** Labels are validated and sanitized via `TelemetryService.recordCounter`. Any high-cardinality string (such as UUIDs, tokens, or email addresses) is converted to `redacted_cardinality`.
3. **OpenTelemetry Span Sanitization:** Spans captured via `TelemetryService.startSpan` sanitize SQL queries (scrubbing literal numbers and strings to `?`) and recursively redact sensitive keys using `redactSensitiveData`.

---

## 2. Monitored Security Telemetry Signals

The security telemetry subsystem continuously monitors and flags anomalous operations:
- **Cross-tenant access rejection:** HTTP 403 / PostgreSQL RLS violations (`Code: 42501`).
- **Forged Medical Director approval:** Rejection of CDS rule or privilege approval when `isMedicalDirector` is false or profile is unverified.
- **Unauthorized break-glass access:** Abnormal burst or off-hours emergency access.
- **Tampered override detection:** Invalidation of cryptographic HMAC-SHA256 seal upon verification.
- **Session invalidation anomalies:** Cache degradation or Redis invalidation dropouts.
