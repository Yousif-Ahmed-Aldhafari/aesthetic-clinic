# Clinical Software Safety Vigilance & Post-Market Surveillance

## 1. Regulatory Context
Aligned with **SFDA MDS-G027** (Post-Market Surveillance and Medical Device Vigilance System) and **IEC 62304**:
- All software malfunctions, algorithmic near-misses, and safety anomalies must be logged, triaged, and retained.
- Serious threats to public health or life require regulatory reporting within 2 to 10 calendar days.
- Internal near-misses undergo formal Corrective & Preventive Action (CAPA) with Root Cause Analysis (RCA).

---

## 2. Integrated Vigilance & CAPA Workflow
1. **Incident Detection:** Clinicians log observed software calculation errors or near misses directly through the Arabic-first clinical governance interface.
2. **Sequential Regulatory Identifier:** The system assigns a unique reference number formatted as `VIG-SFDA-{YEAR}-{UUID}`.
3. **Medical Director Triage:** Only verified Medical Directors or designated vigilance officers have authorization to complete reportability assessments.
4. **CAPA Documentation:** Required root cause analysis (`rootCauseAnalysis`), immediate corrective actions (`correctiveActionPlan`), and architectural preventive measures (`preventiveActionPlan`).
5. **Closed-Loop Auditing:** All triage actions emit clinical safety telemetry and are linked to Phase 7 root clinical incident records where applicable.
