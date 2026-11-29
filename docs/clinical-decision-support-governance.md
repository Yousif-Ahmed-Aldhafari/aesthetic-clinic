# Clinical Decision Support (CDS) Rule Governance & Lifecycle Management

## 1. Scope & Architectural Principles
The Lamssa Clinical Decision Support (CDS) Governance framework enforces strict clinical oversight, separation of concerns, and versioned immutability across all clinical calculators, alert triggers, and order safety rules.

Administrative users, system administrators, and general software engineers **do not possess authority** to approve, activate, or alter clinical decision logic. All rules must originate from and be approved by credentialed clinicians under rigorous two-person governance.

---

## 2. Rule Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Practitioner drafts rule
    DRAFT --> PENDING_REVIEW : Practitioner submits for governance review
    PENDING_REVIEW --> APPROVED : Medical Director / Specialty Lead approves (Two-person verification)
    PENDING_REVIEW --> DRAFT : Returned for revision / clinical critique
    APPROVED --> SUSPENDED : Emergency suspension triggered (Recall / Safety defect)
    SUSPENDED --> APPROVED : Re-validated and reinstated by Medical Director
    APPROVED --> RETIRED : Superseded by newer rule version
    SUSPENDED --> RETIRED : Permanently withdrawn
```

### Lifecycle States:
1. **DRAFT:** Rule is being authored; parameters and clinical rationale are uncommitted. Inactive in runtime preflight.
2. **PENDING_REVIEW:** Rule is locked for review. Cannot be approved by the author (strict anti-self-approval).
3. **APPROVED:** Formally verified by an authenticated, verified Medical Director (`isMedicalDirector: true`). Active in runtime preflight order checking.
4. **SUSPENDED:** Emergency state triggered when a clinical safety concern, recall, or algorithmic defect is identified. Immediately bypassed in production with fail-closed behavior on pending exceptions.
5. **RETIRED:** Historical version retained for permanent medical-legal auditability.

---

## 3. Anti-Self-Approval & Governance Guardrails

1. **Role Verification:**
   - Proposing rules requires `DOCTOR` role.
   - Approving rules requires `DOCTOR` role with verified `isMedicalDirector: true` in their active `PractitionerProfile`.
2. **Anti-Self-Approval Enforcement:**
   - If the authenticated approver's membership ID matches the author's membership ID, the transaction is rejected with HTTP 403 Forbidden: `Anti-self-approval violation: Proposer cannot approve their own clinical rule`.
3. **Tenant Isolation:**
   - Multi-tenant RLS guarantees that clinic rules cannot be viewed, approved, or executed across clinic boundaries.
4. **Emergency Rule Suspension:**
   - Medical Directors can immediately suspend any active rule without waiting for software releases.
   - Any order exception override tied to a suspended rule fails closed and is rejected with HTTP 400.
