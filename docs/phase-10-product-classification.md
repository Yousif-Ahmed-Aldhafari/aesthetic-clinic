# Lamssa Phase 10: Product Classification & Software as a Medical Device (SaMD) Assessment

**Document Version:** 1.0.0
**Phase:** Phase 10 — Regulatory Applicability, Quality Systems & Production Clinical Launch Readiness
**Step:** 10.1 — Regulatory & Quality System Assessment
**Author:** Senior Medical Software Quality Lead & Clinical Informatics Architect
**Regulatory Standards:** SFDA MDS-G023 (SaMD), SFDA MDS-G027 (Digital Health Products), SFDA MDS-G008 (Classification), IMDRF/SaMD WG/N10 & N12, EU MDR 2017/745 Rule 11, IEC 62304:2006+AMD1:2015

---

## 1. Classification Philosophy & Regulatory Framework

A common and hazardous error in healthcare software architecture is assuming that an entire enterprise healthcare platform shares a single monolithic regulatory classification (e.g., claiming "the whole platform is SFDA Class II" or "the platform is purely administrative and exempt").

> [!WARNING] Regulatory Source Correction (Step 10.2)
> Step 10.1 previously referenced SFDA MDS-G023 / MDS-G027. In authoritative SFDA regulations, MDS-G019 is the 'Policy for Engagement with Patients'. The governing SFDA software instruments are MDS-G023 (Software as a Medical Device) and MDS-G027 (Digital Health Products, August 2025). Classifications herein reflect these authoritative instruments.

Under **SFDA MDS-G023**, **SFDA MDS-G027**, **IMDRF N12**, and **EU MDR 2017/745 Rule 11**:
1. Software functionality must be evaluated **module by module, feature by feature**, based upon its **Intended Purpose (الغرض المقصود)**.
2. Software that purely stores, indexes, archives, or formats clinical data without automated interpretation is **Non-Medical Device (EHR / Administrative)**.
3. Software that calculates, interpolates, scores, or flags clinical data to **assist, guide, or alert a clinician** constitutes **Clinical Decision Support (CDS)**.
4. If a CDS feature provides information used to take decisions with diagnosis or therapeutic purposes, its risk classification depends on the **severity of the healthcare situation** (non-serious vs serious vs critical) and the **degree of clinical influence** (inform clinical management vs drive clinical management vs treat/diagnose).

---

## 2. Complete Functional Inventory & SaMD Risk Matrix

The following table provides the comprehensive functional inventory of all features implemented in Lamssa:

| Feature / Module | Intended User | Clinical Purpose & Intended Use | Decision Influence? | Pure Storage vs Calculation | Automation Degree | Clinical Risk Profile | Provisional Classification (SFDA / IMDRF) | IEC 62304 Safety Class |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **1. Clinic Admin & Scheduling** | Receptionist, Clinic Admin | Booking, practitioner timetables, SMS reminders, queue management | No | Storage & Workflow | Deterministic scheduling | Negligible (Operational only) | **Exempt (Administrative)** | **Class A** |
| **2. Patient Demographics & EHR Core** | Receptionist, Nurse, Doctor | Patient registration, National ID validation, medical encounter timelines | No | Storage & Display | Zero automated interpretation | Low (Data entry error) | **Exempt (EHR Foundation)** | **Class A** |
| **3. Informed Consent Management** | Doctor, Patient | Electronic signature capture, capacity declaration, procedure consent verification | No | Storage & State Machine | Enforces consent gate before procedures | Low (Premature procedure block) | **Exempt (Governance Tool)** | **Class A** |
| **4. General Clinical Orders & Lab Results** | Doctor, Lab Tech | Order entry, specimen tracking, critical lab value verification-acknowledgment | Indirect | Storage & Workflow Gate | Enforces critical ack workflow | Moderate (Delayed critical ack) | **Exempt (Order Entry / CPOE)** | **Class A** |
| **5. Prescription & Medication Safety** | Doctor, Pharmacist | Medication order entry, dose frequency recording, Wasfaty sandbox dispatch | Indirect | Storage & Form formatting | Advisory input boundaries | Moderate (Prescribing error) | **Class I SaMD / Exempt CPOE** | **Class B** |
| **6. Clinical Photography & Comparison** | Doctor, Aesthetician | Pre/post procedure image capture, metadata tagging, side-by-side comparison | Indirect | Storage, Decryption & Rendering | Visual inspection aid only | Low (Misleading image display) | **Class I SaMD** | **Class A** |
| **7. Structured Clinical Forms Engine** | Doctor, Nurse | Version-controlled clinical form templates, response capture, signature seals | Indirect | Storage & Validation | Validates physiological input ranges | Low (Omission of clinical field) | **Exempt (EHR Forms Tool)** | **Class A** |
| **8. Multi-Branch Scalability & Inventory** | Clinic Manager, Pharmacist | Central warehouse, branch stock distribution, lot tracking, expiry alerts, FIFO | No | Storage & Accounting | Deterministic FIFO lot consumption | Negligible (Supply stockout) | **Exempt (ERP / Inventory)** | **Class A** |
| **9. Patient Self-Service Portal** | Patient | Appointment booking, invoice viewing, profile review, access to signed documents | No | Read-only Display & Auth | Multi-factor authenticated access | Low (Unauthorized profile view) | **Exempt (Patient Portal)** | **Class A** |
| **10. Dentistry & Periodontal Engine** | Dentist, Dental Hygienist | FDI ISO 3950 tooth charting, 6-site periodontal grid, CAL calculation ($CAL = PD + GM$) | Direct Calculation | **Active Mathematical Formula** | Automated CAL calculation | Moderate (Incorrect CAL calculation leading to misdiagnosed periodontitis) | **Class I / IIa SaMD** | **Class B** |
| **11. Pediatrics Growth Analytics** | Pediatrician | WHO 2006 Child Growth Standards LMS z-score & percentile calculation (weight, height, BMI) | Direct Guidance | **Active Mathematical Algorithm** | Automated z-score interpolation against WHO tables | Moderate (Misclassified failure to thrive or stunting) | **Class IIa SaMD** (MDS-G019 Rule 11) | **Class B** |
| **12. Pediatric Weight-Based Dosing Preflight** | Pediatrician | Calculation of mg/kg dosage verification against published formulary limits | Direct Safety Gate | **Active Range Evaluation** | Automated dose range verification & warning | Moderate-High (Incorrect dosage warning or missed overdose) | **Class IIa SaMD** (MDS-G019 Rule 11) | **Class B** |
| **13. Obstetric Dating & EDD Reconciliation** | Obstetrician | Naegele EDD formula, ACOG 700 / NICE LMP vs US CRL discrepancy reconciliation | Direct Guidance | **Active Clinical Algorithm** | Automated GA determination and discrepancy alert | Moderate (Miscalculated gestational age affecting induction/prematurity) | **Class IIa SaMD** (MDS-G019 Rule 11) | **Class B** |
| **14. Preeclampsia Screening Alert** | Obstetrician, Midwife | ISSHP / NICE clinical risk criteria, MAP thresholds ($\ge 140/90$), proteinuria alert | High Guidance | **Active Risk Stratification** | Advisory risk flag for preeclampsia workup | Moderate-High (Missed high-risk hypertensive disorder of pregnancy) | **Class IIa SaMD** (MDS-G019 Rule 11) | **Class B** |
| **15. Ophthalmology Refraction & IOP Screening** | Ophthalmologist, Optometrist | Spherical Equivalent calculation ($SE = SPH + 0.5 \times CYL$); IOP alert ($> 21$ mmHg, asymmetry $> 3$ mmHg) | Direct Calculation & Guidance | **Active Derivation & Threshold** | Automated SE derivation and glaucoma risk screening alert | Moderate (Unrecognized ocular hypertension or refractive error) | **Class I / IIa SaMD** | **Class B** |
| **16. ENT Audiometry PTA Classification** | ENT Specialist, Audiologist | Pure Tone Average (500, 1000, 2000, 4000 Hz) & WHO 2021 hearing loss grading | Direct Calculation & Guidance | **Active Classification** | Automated hearing impairment grading | Moderate (Misclassified hearing disability) | **Class I / IIa SaMD** | **Class B** |
| **17. Orthopedics Joint ROM Deficit Engine** | Orthopedic Surgeon, Physiotherapist | AAOS normal range of motion deficit percentage calculation against normative degrees | Direct Calculation | **Active Mathematical Derivation** | Automated deficit percentage calculation | Moderate (Inaccurate assessment of joint impairment) | **Class I SaMD** | **Class B** |
| **18. Physiotherapy Functional Scores (ODI / QuickDASH / Lysholm)** | Physiotherapist | Psychometric disability scoring algorithms (Oswestry 2.0, QuickDASH, Lysholm Knee) | Direct Guidance | **Active Psychometric Scoring** | Automated disability category stratification | Moderate (Inaccurate rehabilitation progress measurement) | **Class I SaMD** | **Class B** |
| **19. Financial Billing & Invoicing (ZATCA)** | Finance Officer | Invoice generation, installment plans, commission reconciliation, VAT calculation | No | Financial Accounting | Deterministic minor-unit arithmetic | Negligible (Billing discrepancy) | **Exempt (ERP / Financial)** | **Class A** |
| **20. Telehealth Consultation Engine** | None | Real-time video/audio consultation | N/A | **NOT IMPLEMENTED** | N/A | N/A | **NOT APPLICABLE** | N/A |

---

## 3. In-Depth SaMD Rationale for Regulated Clinical Decision Support Modules

### 3.1 Module: Pediatric Growth Analytics & Weight-Based Dosing (`pediatrics`)
- **Governing Rule:** SFDA MDS-G023 / MDS-G027 / EU MDR Rule 11(a) — Software intended to provide information which is used to take decisions with diagnosis or therapeutic purposes.
- **Analysis:** Pediatric growth assessment interpolates raw patient measurements (age, weight, height) against WHO 2006 Multicentre Growth Reference Study LMS curves ($L, M, S$ parameters) to yield exact standard deviation scores (z-scores). A child falling below $-2.0$ SD is clinically classified as stunted, underweight, or wasted. If software calculation is flawed, a pediatrician could fail to diagnose endocrine pathology, malabsorption, or chronic malnutrition.
- **Provisional Classification:** **Class IIa SaMD**.
- **IEC 62304 Safety Class:** **Class B** (Software failure could lead to non-serious injury or delayed diagnosis).

### 3.2 Module: Obstetric Gestational Age & Preeclampsia Screening (`obgyn`)
- **Governing Rule:** SFDA MDS-G023 / MDS-G027 / IMDRF N12 Category II.i — Informs clinical management for serious healthcare situations (Maternal-fetal medicine).
- **Analysis:**
  1. *Dating Reconciliation:* Gestational age determines the timing of antenatal screening (aneuploidy, anatomy scan) and clinical management of post-term pregnancy or preterm labor. An algorithmic error of $\ge 7$ days in early pregnancy can alter decisions regarding labor induction or viability.
  2. *Preeclampsia Screening:* Preeclampsia is a leading cause of maternal and perinatal mortality. The advisory screening alert aggregates blood pressure thresholds ($\ge 140$ systolic or $\ge 90$ diastolic) and risk factors to recommend maternal-fetal specialist referral.
- **Architectural Safeguard:** The engine embeds non-overridable disclaimers:
  ```typescript
  // obgyn-dating.ts line 263
  'Clinical decision support screening alert only: This is an advisory screening indicator and does not constitute an automated diagnosis or initiate medications. Qualified clinician evaluation and repeat measurement are required.'
  ```
- **Provisional Classification:** **Class IIa SaMD**.
- **IEC 62304 Safety Class:** **Class B**.

### 3.3 Module: Ophthalmology IOP Screening & ENT Audiometry (`ophthalmology-ent`)
- **Governing Rule:** SFDA MDS-G023 / MDS-G027 Rule 11(b) — Informing diagnostic decisions for non-critical/serious sensory impairment.
- **Analysis:** Intraocular pressure screening flags readings $> 21$ mmHg or inter-eye asymmetry $> 3$ mmHg as a primary risk indicator for glaucoma (a major cause of irreversible blindness). Pure tone average audiometry maps hearing thresholds to WHO impairment grades. Both modules inform clinical referral and diagnostic workup.
- **Provisional Classification:** **Class I / IIa SaMD** (Class I if strictly framed as an advisory calculator with source data transparently shown; Class IIa if interpreted as automated diagnostic stratification).
- **IEC 62304 Safety Class:** **Class B**.

### 3.4 Module: Orthopedics Range of Motion & Physiotherapy Scoring (`orthopedics-physiotherapy`)
- **Governing Rule:** SFDA MDS-G023 / MDS-G027 / IMDRF N12 Category I.i — Informs clinical management of non-serious conditions (musculoskeletal rehabilitation).
- **Analysis:** Joint ROM deficit calculations compare measured goniometric degrees to published AAOS normative values. ODI 2.0, QuickDASH, and Lysholm Knee scores quantify functional impairment for spine and limb pathology. These inform rehabilitation therapy intensity and return-to-work clearance.
- **Provisional Classification:** **Class I SaMD**.
- **IEC 62304 Safety Class:** **Class B**.

---

## 4. Activation Restrictions & Clinical Gating Policy

To ensure strict compliance with SFDA and international medical device regulations prior to formal marketing clearance:

1. **Non-Regulated Core:** The administrative core (appointment booking, multi-clinic tenancy, financial billing, patient registration, and pure EHR documentation) is immediately eligible for operational deployment upon facility readiness.
2. **Clinical Decision Support Gating:** All Class IIa SaMD modules (Obstetric Dating Engine, Preeclampsia Risk Alerts, Pediatric Growth Analytics, Pediatric Dosing Checks, Glaucoma IOP Alerts) must remain marked as **ADVISORY ONLY** in the UI with explicit clinical disclaimers.
3. **Formal Medical Director Authorization Gate:** Prior to enabling any CDS module in a clinical facility, the facility Medical Director must sign the clinical validation certificate confirming local institutional clinical protocol alignment.
