# Lamssa Phase 10: Clinical Governance Gap Analysis & Decision Support Verification

**Document Version:** 1.0.0  
**Phase:** Phase 10 — Regulatory Applicability, Quality Systems & Production Clinical Launch Readiness  
**Step:** 10.1 — Regulatory & Quality System Assessment  
**Author:** Clinical Informatics Architect & Medical Director Liaison  
**Clinical Standards:** ACOG, NICE, WHO, AAOS, AAP/EFP, AAO PPP  

---

## 1. Executive Summary

> [!NOTE] Clinical Governance Architecture & Existing Systems (Step 10.2 Audit)
> Inspection confirms that Phase 7 Step 7.4 already implemented a complete clinical incident registry (`ClinicalIncident` and `ClinicalIncidentCounter` in `lamssa_security`), clinical safety policy versioning (`ClinicalSafetyPolicy`), emergency break-glass controls, and practitioner privilege reviews. Step 10.1 incorrectly described incident reporting as absent. The existing models provide facility-level clinical governance; Step 10.3 will integrate these with SFDA post-market vigilance workflows.
 & Governance Mandate

Clinical Decision Support (CDS) algorithms embedded within healthcare software cannot be authorized for live patient care solely on the basis of passing software unit tests, automated integration suites, or mathematical precision.

Under international and Saudi clinical governance standards:
1. Every algorithm that computes, classifies, or flags patient clinical risk must possess an **evidence base grounded in validated clinical guidelines**.
2. Every CDS output must be subjected to formal **specialty peer review** and signed clearance by an authorized **Medical Director**.
3. All CDS features must operate as **advisory decision aids (مساعد استشاري)** that preserve ultimate clinical discretion and responsibility with the licensed treating practitioner.
4. An institutional protocol must govern **adverse clinical events**, algorithm exceptions, and version change control.

---

## 2. Clinical Decision Support Rule Registry & Guideline Mapping

The following matrix documents the 8 core clinical calculation and decision-support engines implemented across Phase 8:

| CDS Rule ID | Specialty Module | Clinical Algorithm & Calculation | Authoritative Clinical Guideline Source | Intended Patient Population | Exclusion Criteria & Contraindications | Safety Warnings & UI Disclaimers | Human In-The-Loop Approval Required? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **CDS-OBG-01** | Obstetrics | Gestational Age & EDD Reconciliation (LMP vs US CRL) | ACOG Committee Opinion No. 700 / NICE Antenatal Care (NG201) | Pregnant women with confirmed IUP $\le 13^{+6}$ weeks | Irregular cycle $> 35\text{d}$, uncertain LMP, IVF (uses embryo transfer date) | "Advisory GA reconciliation only. Discrepancy $> 7\text{d}$ in 1st tri warrants ultrasound-based redating by specialist." | **YES** (Doctor confirms dating) |
| **CDS-OBG-02** | Obstetrics | Preeclampsia Clinical Risk Stratification Alert | ISSHP 2021 Classification / NICE Hypertension in Pregnancy (NG133) | Pregnant women $\ge 20$ weeks gestation | Pre-existing chronic renal disease, pheochromocytoma | "Advisory screening indicator only: Repeat manual blood pressure, urine protein:creatinine ratio, and specialist assessment required." | **YES** (Doctor reviews alert) |
| **CDS-PED-01** | Pediatrics | WHO Child Growth z-score & Percentile Engine | WHO 2006 Multicentre Growth Reference Study (MGRS) | Infants and children aged 0–60 months | Extreme prematurity ($< 32$ weeks, requires Fenton preterm charts) | "Advisory anthropometric z-score based on WHO standards. Clinical assessment of nutritional and developmental status required." | **YES** (Doctor interprets curve) |
| **CDS-PED-02** | Pediatrics | Weight-Based Medication Dosing Preflight Check | British National Formulary for Children (BNFC) / Saudi MOH Pediatric Formulary | Pediatric patients aged 1 month to 18 years | Renal or hepatic impairment requiring individualized dosage adjustments | "Advisory safety range check. Clinician must verify renal function, hydration status, and total daily maximum dose." | **YES** (Doctor confirms dose) |
| **CDS-OPH-01** | Ophthalmology | Refraction Spherical Equivalent ($SE = SPH + 0.5 \times CYL$) | American Academy of Ophthalmology (AAO) Preferred Practice Pattern (PPP) | Patients undergoing optical refraction assessment | Post-keratorefractive surgery, irregular corneal astigmatism, keratoconus | "Mathematical SE derivation only. Subjective refraction and visual acuity trial required before spectacle prescription." | **YES** (Optometrist/Doctor signs) |
| **CDS-OPH-02** | Ophthalmology | Intraocular Pressure (IOP) Glaucoma Risk Screening Alert | AAO PPP Primary Open-Angle Glaucoma (2020) | Adult patients undergoing tonometry examination | Corneal edema, severe corneal scarring, post-refractive surgery (requires CCT adjustment) | "Advisory glaucoma screening alert: IOP $> 21\text{ mmHg}$ or asymmetry $> 3\text{ mmHg}$ warrants gonioscopy, pachymetry, and visual field testing." | **YES** (Doctor confirms referral) |
| **CDS-ENT-01** | ENT & Audiology | Pure Tone Average (PTA) & Hearing Loss Grading | World Health Organization (WHO 2021) World Report on Hearing | Pediatric and adult patients undergoing pure-tone audiometry | Active acute otitis media, conductive wax impaction (requires otoscopy) | "Advisory hearing impairment classification based on 4-frequency PTA. Audiologist must correlate with speech audiometry." | **YES** (Audiologist/Doctor verifies) |
| **CDS-ORT-01** | Orthopedics & Physio | Joint Range of Motion (ROM) Deficit % Engine | American Academy of Orthopaedic Surgeons (AAOS) Joint Motion (1965/2020) | Musculoskeletal rehabilitation patients | Acute unreduced joint dislocation, acute unhealed intra-articular fracture | "Advisory ROM deficit comparison against AAOS normative values. Goniometric measurement must account for contralateral comparison." | **YES** (Physiotherapist confirms) |

---

## 3. Clinical Governance Gap Analysis

To transition from locally verified software code to clinically ratified operations, the following clinical governance gaps must be formally resolved:

| Governance Domain | Current Software Baseline | Clinical Governance Gap | Required Remediation & Evidence |
| :--- | :--- | :--- | :--- |
| **Medical Director Sign-Off** | All 8 algorithms implemented and passing software unit tests | Zero signed clinical clearance certificates on file | Convene Clinical Governance Review Panel; execute formal Medical Director Clearance Certificate ([PB-CLIN-01](file:///mnt/samsungSSD/Downloads/aesthetic-clinic/docs/phase-9-production-blocker-register.md)). |
| **Specialty Clinician Verification** | Algorithms pass synthetic corner cases (e.g. 100% test coverage) | Real-world clinical chart review and edge-case validation not signed | Specialty lead signatures required for OB/GYN, Pediatrics, Ophthalmology, ENT, Dentistry, and Orthopedics. |
| **Adverse Event Reporting** | Database model `ClinicalIncident` exists with counter and escalation | Clinical incident review workflow not integrated with MOH National Pharmacovigilance / SFDA Vigilance | Establish Standard Operating Procedure (SOP-CLIN-07) for internal incident reporting and mandatory external escalation to SFDA Vigilance. |
| **Algorithmic Change Control** | Code changes governed by Git commits and CI/CD boundary checks | Clinical change control board (CCB) not formalized for medical logic | Mandate that any change to clinical formulas, formulary limits, or guidelines requires Clinical Governance Board written approval. |
| **Outcome Instrument Licensing** | ODI 2.0 and QuickDASH calculation logic verified in code | Commercial enterprise license not procured from copyright holders | Keep questionnaires disabled in production UI until institutional licenses are obtained from Mapi Research Trust and IWH ([PB-LIC-01](file:///mnt/samsungSSD/Downloads/aesthetic-clinic/docs/phase-9-production-blocker-register.md)). |

---

## 4. Clinical Safety & Adverse Incident Handling Protocol

### 4.1 In-Software Clinical Incident Architecture
Lamssa implements database-level tracking for clinical safety incidents via the `ClinicalIncident` model:
- Unique incident reference code (`INC-XXXXXX`) generated via atomic sequence counter.
- Categorization into clinical severity tiers: `NEAR_MISS`, `NO_HARM`, `MILD_HARM`, `MODERATE_HARM`, `SEVERE_HARM`, `FATAL`.
- Immediate immutable audit trail recording actor, encounter ID, patient ID, and contributing factor classification.

### 4.2 Medical Device Vigilance Escalation Workflow:
```mermaid
flowchart TD
    E["Suspected Software-Related\nClinical Event / Alert Failure"] --> L1["Internal Clinical Incident Logged\n(lamssa_security.ClinicalIncident)"]
    L1 --> L2["Immediate Automated SRE & CMO Notification\n(P1 Alert via AlertOutbox)"]
    L2 --> L3["Emergency Clinical Review Board Convenes\n(< 24 Hours)"]
    L3 -->|Software Defect Identified| L4["Safety Kill-Switch Activated\n(Module Set to Advisory / Disabled)"]
    L3 -->|Serious Adverse Event| L5["Mandatory Statutory Notification\nto SFDA Medical Device Vigilance\n(Within 10 Days)"]
    L4 --> L6["Emergency Hotfix & IEC 62304 Verification"]
    L6 --> L7["Medical Director Clearance & Re-activation"]
```

---

## 5. Formal Clinical Readiness Recommendation

1. All clinical decision-support modules are **technically validated** in code, but remain **CLINICALLY PROVISIONAL**.
2. No CDS feature may be presented to clinicians as an autonomous diagnostic instrument.
3. Every screen displaying calculated clinical data must prominently feature the authenticated clinical disclaimer in authentic Arabic and English.
4. Formal execution of `PB-CLIN-01` (Medical Director Clinical Clearance) is a mandatory prerequisite for clinical production cutover.
