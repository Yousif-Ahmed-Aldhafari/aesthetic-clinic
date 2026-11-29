# Clinical Terminology Governance & Licensing Activation Policy
**Standards:** WHO ICD-10 / ICD-10-AM, Regenstrief LOINC, WHO-ATC, SFDA-SDC, SNOMED CT, WHO Child Growth Standards  
**Service Location:** `apps/api/src/interoperability/terminology.service.ts`  
**Test Suite:** `apps/api/test/phase-10-step-10-6-compliance.test.ts` (Scenarios 24–27)

---

## 1. Governance Objectives
Clinical software must ensure that terminology codes used in clinical notes, diagnostic orders, prescriptions, and health insurance claims comply with official standards, respect intellectual property licensing terms, and prevent unauthorized distribution of proprietary clinical scoring instruments.

---

## 2. Standard Terminology Catalog

| Vocabulary System | Standard Authority | Intended Medical Use | Licensing & Accreditation Status |
| :--- | :--- | :--- | :--- |
| **ICD-10 / ICD-10-AM** | World Health Organization / Saudi Center for Health Information (CHI) | Medical and specialty diagnoses | Open international standard. National modifications follow Ministry of Health coding guidelines. |
| **LOINC** | Regenstrief Institute | Laboratory tests, vital signs, physical exam observations | Free under Regenstrief license; distribution in national HIEs requires statutory attribution. |
| **WHO-ATC** | WHO Collaborating Centre for Drug Statistics | Anatomical Therapeutic Chemical drug classification | Open WHO standard for pharmacological class indexing. |
| **SFDA-SDC** | Saudi Food and Drug Authority | National drug barcodes and pharmaceutical packaging | National regulatory identifier for in-kingdom medication dispensing. |
| **SNOMED CT** | SNOMED International | Granular clinical terminology & surgical anatomy | **Proprietary.** Requires national release center affiliate license (Seha / MOHAP). Free-text entry does not constitute certified mapping. |
| **WHO Child Growth** | World Health Organization | Pediatric height, weight, and BMI percentiles (0–60 months) | Open clinical reference curves validated for global pediatric populations. |

---

## 3. Proprietary Clinical Instruments & Feature Gating
Certain specialized clinical outcome questionnaires are protected by third-party intellectual property rights and require formal software distribution licenses. Lamssa implements automated, fail-closed software feature gates:

| Clinical Instrument | Intellectual Property Holder | Clinical Intended Purpose | Default Platform Gating |
| :--- | :--- | :--- | :--- |
| **Oswestry Disability Index (ODI 2.0)** | MAPI Research Trust / Dr. Jeremy Fairbank | Lumbar spine functional disability evaluation | **DISABLED BY DEFAULT**<br>(Requires verified MAPI software license key) |
| **QuickDASH** | Institute for Work & Health (IWH) | Upper extremity functional impairment score | **DISABLED BY DEFAULT**<br>(Electronic integration requires formal IWH license) |
| **Lysholm Knee Scale** | American Journal of Sports Medicine / Tegner & Lysholm | Knee cruciate ligament and meniscal functional scoring | **DISABLED BY DEFAULT**<br>(Requires attribution and validated implementation verification) |

### Gating Implementation:
- `TerminologyService.checkInstrumentLicense(clinicId, instrument)` queries the clinic's verified license registry.
- `TerminologyService.assertInstrumentAuthorized(clinicId, instrument)` throws `ForbiddenException('PROPRIETARY_INSTRUMENT_UNLICENSED')` if the instrument is accessed without an active license.
- Prevents clinic legal liability for unlicensed commercial psychometric tool deployment.

---

## 4. Verification Status
Verified by automated test suite `apps/api/test/phase-10-step-10-6-compliance.test.ts` (Scenarios 24 through 27):
- Rejection of unlicensed ODI 2.0 questionnaire access: **PASS**
- Activation of ODI 2.0 calculation upon verified license registration: **PASS**
- Validation of standard ICD-10, LOINC, and WHO-ATC syntaxes: **PASS**
- Boundary checking for WHO child growth lookup (0–60 months): **PASS**
