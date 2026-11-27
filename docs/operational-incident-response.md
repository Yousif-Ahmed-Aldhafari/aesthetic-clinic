# Operational Incident Response Workflow

## 1. Overview
The operational incident response framework provides a structured lifecycle for managing infrastructure outages, security breaches, database pool exhaustion, and cryptographic degradation. It is strictly segregated from clinical adverse event reporting to ensure operational transparency and clear lines of responsibility.

---

## 2. Distinction: Operational Incidents vs. Clinical Adverse Events

| Attribute | Operational Incident (`OperationalIncident`) | Clinical Adverse Event (`AdverseIncident`) |
|---|---|---|
| **Scope** | Cloud infrastructure, database connectivity, KMS, network, disk, security breaches. | Patient care, medication errors, procedural complications, clinical diagnostic discrepancies. |
| **Identifier** | `INC-OPS-YYYYMMDD-XXX` | `INC-MED-YYYYMMDD-XXX` |
| **Governing Team**| Site Reliability Engineering, Cloud Infrastructure, Security Operations. | Medical Director, Clinical Governance Committee, Quality Assurance Lead. |
| **Access Control** | Restricted to `observability.incidents.manage` permission. | Restricted to licensed clinical practitioners and medical auditors. |

---

## 3. Operational Incident Lifecycle

```
[DETECTION] ──> [INVESTIGATION] ──> [CONTAINMENT] ──> [RECOVERY] ──> [POST_INCIDENT_REVIEW] ──> [CLOSED]
```

### 3.1 Phases & Status Progression
1. **`DETECTION`**: Incident declared automatically via `P1_CRITICAL` alert escalation or manually by an on-call engineer. Assigned a unique ID: `INC-OPS-YYYYMMDD-XXX`.
2. **`INVESTIGATION`**: Incident commander designated (`leadResponderId`). Blast radius, affected subsystems, and affected clinics assessed.
3. **`CONTAINMENT`**: Immediate containment actions executed (e.g., failover to read replica, IP blocking, session cache fallback, pod recycling).
4. **`RECOVERY`**: Primary services restored to normal operations; metrics and health checks confirmed healthy.
5. **`POST_INCIDENT_REVIEW`**: Post-incident analysis documented (`postIncidentReview`), identifying root causes, timeline, and corrective preventive actions.
6. **`CLOSED`**: Incident officially closed by operational leadership after review approval.

---

## 4. API Endpoints & Access Control
All operational incident endpoints require authenticated sessions and the `observability.incidents.manage` permission:

- `POST /api/v1/observability/incidents`: Declare a new operational incident.
- `GET /api/v1/observability/incidents`: List incidents with optional status and severity filters.
- `GET /api/v1/observability/incidents/:id`: Retrieve detailed incident record, timeline, and linked alerts.
- `PATCH /api/v1/observability/incidents/:id/status`: Transition lifecycle phase (`status`, notes).
- `POST /api/v1/observability/incidents/:id/review`: Record post-incident review notes and closure sign-off.
