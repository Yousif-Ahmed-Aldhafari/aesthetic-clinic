# Software Safety Vigilance & Post-Market Surveillance Architecture

## 1. Regulatory Context & Framework
Lamssa's post-market software safety vigilance reporting system is architected to satisfy:
- **SFDA MDS-G027** (Requirements for Medical Device Post-Market Surveillance and Vigilance).
- **ISO 13485:2016** (Clause 8.2.1 Feedback and 8.5.2 Corrective Action).
- **SFDA Incident Notification Timelines:**
  - *Public Health Threat / Serious Death / Serious Deterioration:* Notification within 2 calendar days.
  - *Malfunction / Near Miss:* Notification within 10–30 calendar days depending on recurrence risk.

---

## 2. Integration with Phase 7 Clinical Incident Architecture
Rather than duplicating clinical incident infrastructure, Step 10.3 extends the existing Phase 7 tables (`ClinicalIncident`, `ClinicalSafetyPolicy`, `EmergencyBreakGlassAccess`) with specialized software vigilance capabilities:
- Table `SoftwareVigilanceReport` links optionally to a root `incidentId` (`ClinicalIncident`), establishing seamless cross-referencing between a patient-facing clinical incident and an underlying software algorithmic defect or near miss.
- Automatic assignment of sequential, human-readable, regulatory reference numbers formatted as:
  `VIG-SFDA-{YEAR}-{RANDOM_HEX}`

---

## 3. Vigilance Triage & CAPA Workflow

```mermaid
flowchart TD
    A["Clinician Logs Software Defect / Near Miss"] --> B["Status: DETECTED<br>Report: VIG-SFDA-YYYY-XXXX"]
    B --> C["Medical Director Triage"]
    C --> D{"Harm / Device Reportability"}
    D -->|Near Miss / Malfunction| E["Internal CAPA Investigation"]
    D -->|Serious Deterioration / Death| F["Immediate SFDA Notification (Within 48h)"]
    E --> G["Root Cause Analysis (RCA)"]
    F --> G
    G --> H["Corrective & Preventive Action Plan (CAPA)"]
    H --> I["Release Verification & Automated Adversarial Tests"]
    I --> J["Report Closure"]
```

### Required Fields for Vigilance Review:
1. `investigationSummary`: Triage findings detailing whether any patient harm occurred or was averted.
2. `rootCauseAnalysis`: Deep technical root-cause determination (e.g. data schema mismatch, boundary value truncation, race condition).
3. `correctiveActionPlan`: Immediate remediation taken to isolate or patch the defect.
4. `preventiveActionPlan`: Long-term engineering safeguards (e.g., automated regression tests, architectural boundary linting).
5. `approvedForSubmissionByMembershipId`: Medical Director sign-off required prior to external submission.
