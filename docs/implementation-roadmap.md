# Lamssa implementation roadmap

## Phase 6 — Specialty-Neutral Outpatient Medical Platform

1. **6.1 — Specialty-Neutral Architecture Contracts & Migration Blueprint (completed design milestone):** Comprehensive three-layer modular architecture blueprint (Operational Core, Clinical Foundation, Specialty Workspaces); dual-track migration strategy (**Approach B**) preserving all existing aesthetic models (`AestheticProcedureCatalog`, `TreatmentPlan`, `ProcedureExecution`, `ConsentTemplate`, `PatientConsent`, `TreatmentPackage`, `InventoryClinicalConsumption`, `PractitionerCommissionRule`) without in-place renames or database locks; formal specialty registry schema designs (`MedicalSpecialty`, `ClinicSpecialty`, `BranchSpecialty`, `PractitionerProfile`, `PractitionerSpecialty`, `PractitionerClinicalPrivilege`); shared clinical foundation domain models (`ClinicalObservation`, `EncounterDiagnosis`, `PatientAllergy`, `MedicationRecord`, `MedicationPrescription`, `ClinicalOrder`, `ClinicalOrderResult`, `ClinicalDocument`, `ClinicalFormDefinition`, `ClinicalFormResponse`); dynamic JSON Schema form engine; least privilege administrative isolation protecting clinical charts; terminology localization engine; and multi-phase roadmap. Zero code, schema, or test modifications executed. See [docs/general-medical-platform-architecture.md](general-medical-platform-architecture.md), [docs/general-medical-migration-blueprint.md](general-medical-migration-blueprint.md), [docs/medical-specialty-roadmap.md](medical-specialty-roadmap.md), and [docs/phase-6-step-6-1-assessment.md](phase-6-step-6-1-assessment.md).
2. **6.2 — Specialty Registry, Practitioner Qualifications & Clinical Privilege Engine (implemented):** Additive migration `20261113000100_medical_specialty_registry_privileges` introducing global reference catalog (`MedicalSpecialty`), tenant-scoped facility enablement (`ClinicSpecialty`, `BranchSpecialty`), practitioner profiles (`PractitionerProfile`), verified medical qualifications (`PractitionerSpecialty`), and granular clinical privileges (`PractitionerClinicalPrivilege`); idempotent seed for 10 reference specialties (`AESTHETICS`, `GENERAL_MEDICINE`, `DERMATOLOGY`, `DENTISTRY`, `PEDIATRICS`, `OB_GYN`, `OPHTHALMOLOGY`, `ORTHOPEDICS`, `ENT`, `PHYSIOTHERAPY`); non-destructive backward compatibility backfill linking existing clinics and branches to `AESTHETICS`; multi-tier clinical privilege authorization engine evaluating facility specialty, verified qualifications, active privileges, and treating team scope; Medical Director credentialing governance and anti-self-approval enforcement; `@RequireSpecialty` and `@RequireClinicalPrivilege` authorization guards; least privilege administrative isolation; PostgreSQL `FORCE ROW LEVEL SECURITY` across all tenant tables with composite foreign keys and database immutability triggers; and authentic Arabic-first RTL specialty settings and credentialing workspace. See [docs/medical-specialty-authorization.md](medical-specialty-authorization.md).
3. **6.3 — Shared Clinical Data Foundation: Observations, Diagnoses, Allergies & Prescriptions (implemented):** Additive migration `20261113000200_shared_clinical_foundation` introducing structured observations and vital signs (`ClinicalObservation`) with decimal precision, unit validation, physiological safety bounds, and deterministic BMI calculation; encounter diagnoses (`EncounterDiagnosis`) with ICD-10 coding, strict primary vs. secondary designation, and chronic problem list tracking; patient allergy register (`PatientAllergy`) with allergen categorization, severity scoring, clinician verification, and NKA declarations; pre-flight prescription safety warnings cross-checking active allergies; decoupled medication reconciliation (`MedicationRecord`) without automated inventory consumption; controlled outpatient prescriptions (`MedicationPrescription`, `MedicationPrescriptionItem`, `ClinicPrescriptionCounter`) with sequential numbering (`RX-000001`), state machine lifecycle (`DRAFT`, `PENDING_REVIEW`, `SIGNED`, `CANCELLED`, `SUPERSEDED`), mandatory `MEDICATION_PRESCRIBE` privilege check, cryptographic SHA-256 tamper-evident digest sealing, and database immutability triggers (`prescription_immutability_guard()`, `prescription_item_guard()`, `clinical_observation_guard()`); 105 FORCE RLS tables and 90 locked `lamssa_security` functions (`search_path = pg_catalog, pg_temp`); and authentic Arabic-first RTL clinical encounter workspace tabs. See [docs/shared-clinical-foundation.md](shared-clinical-foundation.md).
4. **6.4 — General Clinical Services, Clinical Orders & Diagnostic Results (implemented):** Additive migration `20261113000300_general_clinical_services_orders` introducing `GeneralClinicalService`, sequential diagnostic orders (`ClinicalOrder`, `ORD-XXXXXX`), structured lab/imaging results with critical values acknowledgment (`ClinicalOrderResult`), AES-256-GCM encrypted document repository (`ClinicalDocument`) with AAD binding, and shared draft invoicing without aesthetic `TreatmentPlan` or `ProcedureExecution` dependencies. See [docs/general-clinical-services-orders.md](general-clinical-services-orders.md).
5. **6.5 — Structured Clinical Forms, Dynamic Templates & Specialty Workspaces (implemented):** Additive migration `20261113000400_structured_clinical_forms` introducing versioned dynamic forms (`ClinicalFormDefinition`) validated exclusively with a bounded JSON Schema 2020-12 subset, immutable form responses (`ClinicalFormResponse`) with cryptographic sealing; specialty workspace switching (General Medicine, Aesthetics, Dermatology); dynamic Arabic terminology tokenization (`useTerminology()`); and responsive RTL dynamic form renderer. See [docs/structured-clinical-forms.md](structured-clinical-forms.md).
6. **6.6 — Comprehensive Medical Security, Multi-Specialty Compatibility & Acceptance (implemented):** Independent audit of all 36 migrations, 114 core tenant tables under FORCE RLS (143 total tables in public schema), and 96 `lamssa_security` functions; verification of 233 unit tests, 336 database integration tests, and 47 browser checks; negative authorization test matrix proving administrative lockout from confidential clinical records; backward-compatibility verification for all aesthetic workflows; disaster recovery drill evaluation; and final acceptance report establishing code integration readiness. See [docs/phase-6-final-acceptance.md](phase-6-final-acceptance.md).

## Phase 7 — Production Security, Operational Readiness & Disaster Recovery

1. **7.1 — Sensitive Data Isolation, KMS Architecture & Cryptographic Key Lifecycle (implemented):** Comprehensive security audit across all 10 patient identity tables; additive migration 037 enforcing `FORCE ROW LEVEL SECURITY` on `PatientAccount`, `PatientSession`, `PatientVerificationToken`, and `PatientPortalAuditEvent`; 8 locked `SECURITY DEFINER` procedures in `lamssa_security` for unauthenticated portal authentication bootstrap flows; two-tier KMS envelope encryption architecture (`KmsKeyRegistry`) with ephemeral 256-bit DEKs (AES-256-GCM + AAD) zeroed out immediately in memory; fail-closed KMS provider architecture (`local`, `external`, `synthetic`); key lifecycle state machine (`ACTIVE`, `RETIRED`, `DISABLED`, `REVOKED`); audited re-encryption service (`KmsMigrationAudit`); and Arabic RTL security health panel under Clinic Settings. See [docs/key-management-and-rotation.md](key-management-and-rotation.md) and [docs/phase-7-step-7-1-security-audit.md](phase-7-step-7-1-security-audit.md).
2. **7.2 — Production Database Isolation, Secret Vaulting & Runtime Security Hardening (implemented):** Segregated database role tiers (`lamssa_migrator` owner vs `lamssa_runtime` / `lamssa_app`); locked down schema creation and zero `TRUNCATE` grants; additive migration 038 hardening verification tokens and session minting; provider-neutral `SecretVaultService` with fail-closed semantics, irreversible SHA-256 fingerprint masking, and deep log sanitization; startup configuration validator (`validateProductionSecurity`) enforcing database TLS, forbidding synthetic KMS, validating master key entropy, and enforcing reverse proxy single-hop rules; and negative security integration test matrix. See [docs/production-runtime-security.md](production-runtime-security.md) and [docs/phase-7-step-7-2-acceptance.md](phase-7-step-7-2-acceptance.md).
3. **7.3 — Disaster Recovery, Backup Restoration & Infrastructure Resilience (implemented):** Pre-requisite remediation of caller-controlled GUC session variables via migration 039 (`20261116000200_trusted_session_authorization`) replacing GUC variables with trusted session verification against `Session` and `ClinicMembership`, direct table grant denial on tokens/sessions, and attributable `portal_create_invitation_token` procedure; unified disaster recovery tooling (`dr-backup.mjs`, `dr-restore.mjs`, `dr-status.mjs`, `verify-asset-consistency.mjs`) binding encrypted PostgreSQL dumps, clinic assets/documents, and sanitized KMS Key Registry metadata into HMAC-SHA256 signed manifests; non-destructive verification drills (`--drill`) inspecting database TOC (157 tables, 735 RLS policies, 39 migrations) in memory; asset-to-database consistency validation; measured RTO benchmark of 0.22s (SLA < 15 min) and RPO of 0 min (SLA < 60 min); Patroni/etcd 3-node HA specification, continuous WAL PITR, and 100% in-kingdom Saudi data sovereignty compliance across Riyadh and Jeddah. See [docs/disaster-recovery-and-resilience.md](disaster-recovery-and-resilience.md) and [docs/phase-7-step-7-3-acceptance.md](phase-7-step-7-3-acceptance.md).
4. **7.4 — Clinical Governance, Patient Safety & Healthcare Integration Readiness (implemented):** Administrative isolation (owners/admins denied clinical docs/policies); anti-tamper database triggers enforcing anti-self-approval on policies, anti-self-audit on break-glass, and anti-self-review on credentials; versioned clinical safety policies with deterministic SHA-256 rules hashing and non-destructive rollback; clinical incident reporting (`INC-CLIN-XXXXXX`) with 6 severity tiers and root cause analysis workflows; time-bounded ($\le 120$ min), clinically justified ($\ge 20$ char), patient-scoped emergency break-glass access; 12 HL7® FHIR® R4 clinical concept mappings with provider adapters (Lab, Imaging/PACS, Pharmacy/Wasfaty, HIE) disabled by default, regex allowlisted, running in sandbox mode; standard terminology licensing disclosures (ICD-10, LOINC, WHO-ATC, SNOMED CT affiliate requirement); jurisdiction compliance matrices for KSA and UAE; and 6-tab Arabic-first RTL clinical governance workspace. See [docs/clinical-governance-and-safety.md](clinical-governance-and-safety.md), [docs/healthcare-interoperability-readiness.md](healthcare-interoperability-readiness.md), and [docs/phase-7-step-7-4-acceptance.md](phase-7-step-7-4-acceptance.md).
5. **7.5 — Performance, Scalability, Reliability & Operational Validation (implemented):** Comprehensive multi-tenant performance benchmark suite (`scripts/benchmark-runner.mjs`) evaluating 5 clinical and administrative workloads (A–E) under full PostgreSQL FORCE RLS, monotonic sequence numbering, and SHA-256 financial audit hash chaining, achieving 55–168 QPS with sub-20ms p50 latency on low-power 2-core bare-metal hardware; Step 7.4 security audit closure (verified practitioner break-glass requirement, duration/justification bounds, early revocation endpoint, Medical Director safety policy approval authority, anti-self-approval, and strict adapter SSRF defense blocking IPv4/v6 literals, metadata, non-443 ports, and unallowlisted domains); serialized monotonic counter concurrency verification (`PatientCounter` and `ClinicInvoiceCounter` under 10 concurrent threads); idempotency deduplication (PostgreSQL error 23505); fault-injection resilience (immediate session revocation propagation, connection pool exhaustion timeout handling, fail-closed mid-transaction rollback); and production sizing guidelines. See [docs/performance-and-scalability.md](performance-and-scalability.md), [docs/operational-observability.md](operational-observability.md), and [docs/phase-7-step-7-5-acceptance.md](phase-7-step-7-5-acceptance.md).
6. **7.6 — Final Security, Performance, Reliability & Release Acceptance (implemented):** Comprehensive independent audit across all Phase 7 milestones (7.1–7.6); remediation and integration testing of emergency break-glass clinical read endpoints (`ClinicalRepository.get()` and `list()`) enforcing verified practitioner authority, patient scoping, emergency duration, and immediate fail-closed revocation across an 19-test suite; in-depth root cause profiling of Workload D financial performance (1.46 TPS) establishing benchmark lifecycle compression artifacts vs production API behavior and proving mathematical SHA-256 audit chaining / sequential numbering integrity; independent catalog audit of 40 applied migrations, 154 tenant tables under `FORCE ROW LEVEL SECURITY` and 2 reference tables under `ENABLE ROW LEVEL SECURITY` (156 RLS-protected tables total out of 163 regular tables), and 108 `lamssa_security` functions (37 `SECURITY DEFINER` with locked `search_path`); full regression verification (284 unit tests [258 api, 26 web], 398 passed DB integration tests, 1 intentional unprivileged CREATEDB skip documented as a DR blocker, and 46 browser smoke checks); Disaster Recovery Release Gate evaluation (`FULL RESTORE: NOT VERIFIED` due to test runner environment privileges; non-destructive TOC and manifest drills verified); production blocker classification matrix (Code-level: NONE; Infrastructure, Clinical Governance, and Regulatory gates defined); delivery of formal acceptance report (`docs/phase-7-final-acceptance.md`) providing dual evidence-based verdicts: **Verdict A: READY FOR CODE MERGE** and **Verdict B: NOT READY FOR PRODUCTION**. See [docs/phase-7-final-acceptance.md](phase-7-final-acceptance.md).

## Phase 9 — Enterprise Infrastructure & Production Readiness

1. **9.1 — Enterprise Infrastructure Architecture & Production Deployment Blueprint (implemented design milestone):** Comprehensive production infrastructure blueprint defining zero-trust network topology (Zones 0–4), public edge WAF/DDoS filtering, stateless auto-scaling NestJS and Web React compute tiers, PostgreSQL 16 primary/synchronous standby streaming replication with automatic failover (RPO=0, RTO<15m), PgBouncer connection poolers in transaction mode, hardware-protected Cloud KMS / HSM key custody (FIPS 140-2 Level 3), S3/GCS object storage adapter replacing local disk assets, durable external alert routing (Alertmanager/PagerDuty), and continuous WAL archiving; independent baseline audit cataloging implemented code versus design specifications; STRIDE threat model across 14 critical vectors; production blocker register detailing 11 pre-production release gates; complete multi-step implementation roadmap (Steps 9.2–9.7); and baseline regression verification (938 tests accounted for: 937 passed, 1 intentional CREATEDB skip, 0 failed). Zero live cloud resources provisioned. See [docs/phase-9-enterprise-infrastructure-architecture.md](phase-9-enterprise-infrastructure-architecture.md), [docs/phase-9-production-deployment-blueprint.md](phase-9-production-deployment-blueprint.md), [docs/phase-9-threat-model.md](phase-9-threat-model.md), [docs/phase-9-production-blocker-register.md](phase-9-production-blocker-register.md), [docs/phase-9-implementation-roadmap.md](phase-9-implementation-roadmap.md), and [docs/phase-9-step-9-1-assessment.md](phase-9-step-9-1-assessment.md).
2. **9.2 — Enterprise Infrastructure as Code, Environment Isolation & Secure Deployment Foundation (implemented):** Modular OpenTofu IaC (8 modules, 3 environments), 12 Restricted Pod Security Standard Kubernetes manifests (`deploy/kubernetes/`), zero-trust Caddy reverse proxy ingress, verified PgBouncer/direct connection pooling tenant isolation (`test-connection-pooling.mjs`), and 10 infrastructure policy checks (`check-infrastructure.mjs`). See [docs/phase-9-step-9-2-acceptance.md](phase-9-step-9-2-acceptance.md).
3. **9.3 — Production Cryptographic Custody, Secret Vault Integration & Stateless Clinical Asset Storage (implemented):** Part A GCP `me-central2` (Dammam) IaC alignment and direct pooling default verification; production-capable `GoogleCloudKmsProvider` with FIPS 140-3 Level 3 Cloud HSM custody; `GoogleSecretManagerVaultProvider` with Workload Identity and 300s TTL cache; `GoogleCloudStorageAssetStore` with CMEK encryption and authorized reverse-proxy streaming endpoint `/stream`; clinical asset migration CLI (`scripts/migrate-clinical-assets.mjs`); 28 automated security scenarios in `phase-9-step-9-3-crypto-storage.test.ts`; dual verdicts (Ready for Step 9.4; Not Ready for Production). See [docs/phase-9-step-9-3-acceptance.md](phase-9-step-9-3-acceptance.md).
4. **9.4 — Multi-Branch Scalability, Connection Management & High Availability (implemented):** Part A Step 9.3 Security Gate remediation (KMS CRC32C Castagnoli verification, error status mapping, historical ciphertext compatibility, clinical asset streaming authorization, GCS Bucket Lock approval gate, IAM least privilege, PDB maxUnavailable=1, committed as `18df4d0`); bounded PostgreSQL connection management via `ConnectionManagementService` with pool limits, real-time stats, transient error classification (`40001`, `40P01`, `57P01`, `57P03`, `08006`, `08001`), transaction retry engine with jittered backoff and strict non-idempotent mutation safety (`isRetrySafe = true`), and graceful pool draining on shutdown; Cloud SQL Regional High Availability modeling in `infra/modules/postgres/` spanning primary `me-central2-a` and standby `me-central2-b` with `max_connections = 200`; distributed event bus (`DistributedEventBusService`) with Redis Pub/Sub transport, local fallback, branch channel scoping (`clinic:<clinicId>:branch:<branchId>:queue`), 60s deduplication, and zero PHI; distributed session cache (`DistributedSessionCacheService`) with SHA-256 hashed keys, bounded 60s TTL, instant revocation, and authoritative PostgreSQL `Session` table fallback; 20 automated tests passing in `phase-9-step-9-4-scaling-ha.test.ts`; dual verdicts (Ready for Step 9.5; Not Ready for Production). See [docs/phase-9-step-9-4-acceptance.md](phase-9-step-9-4-acceptance.md), [docs/multi-branch-scalability.md](multi-branch-scalability.md), [docs/postgresql-connection-management.md](postgresql-connection-management.md), [docs/distributed-events-and-reliability.md](distributed-events-and-reliability.md), and [docs/high-availability-and-failover.md](high-availability-and-failover.md).
5. **9.5 — Durable Observability, Alert Routing & Clinical Audit Retention (implemented):** Additive migration 046 introducing `OperationalAlert`, `AlertOutboxMessage`, `OperationalIncident`, `AuditArchiveCheckpoint`, and `AuditLegalHold` under PostgreSQL `FORCE ROW LEVEL SECURITY`; architectural database boundaries (`ObservabilityRepository` and `AuditRetentionRepository`); multi-instance alert deduplication; transactional outbox dispatcher (`AlertOutboxDispatcher`) with distributed lease acquisition (`SKIP LOCKED`), exponential backoff with jitter, dead-letter routing, and graceful lease recovery; external notification adapters (`WebhookNotificationAdapter` with HMAC-SHA256 signature verification, `PagerDutyNotificationAdapter`, `OpsGenieNotificationAdapter`); OpenTelemetry tracing with SQL literal sanitization; Prometheus metrics with strict cardinality bounds; structured JSON logging with deep PII/PHI redaction; statutory clinical audit retention rules (Adult 10y, Pediatric 28y, Obstetric 25y, Financial 10y, Security 3y) and active legal hold enforcement; immutable WORM archive sealing with rolling SHA-256 hash chains; continuous audit integrity verification (`AuditIntegrityVerifier`) with emergency `P1_CRITICAL` alert escalation; operational incident response workflow (`INC-OPS-YYYYMMDD-XXX`) segregated from clinical adverse events; and 28 automated multi-instance concurrency tests passing (100% pass rate in `phase-9-step-9-5-observability-retention.test.ts`). Dual verdicts (Ready for Step 9.6; Not Ready for Production). See [docs/phase-9-step-9-5-acceptance.md](phase-9-step-9-5-acceptance.md), [docs/durable-alerting-and-escalation.md](durable-alerting-and-escalation.md), [docs/centralized-logging-and-tracing.md](centralized-logging-and-tracing.md), [docs/clinical-audit-retention-and-worm.md](clinical-audit-retention-and-worm.md), and [docs/operational-incident-response.md](operational-incident-response.md).

## Phase 8 — Advanced Medical Specialty Modules

1. **8.1 — Advanced Specialty Architecture & Clinical Data Contracts (implemented design milestone):** Comprehensive three-layer modular architecture blueprint (Operational Core, Clinical Foundation, Specialty Workspaces); detailed domain data contracts, relational Prisma models, and REST API specifications for 7 outpatient specialties: Dentistry (`DENTISTRY`), Pediatrics (`PEDIATRICS`), Obstetrics & Gynecology (`OB_GYN`), Ophthalmology (`OPHTHALMOLOGY`), Otolaryngology (`ENT`), Orthopedics (`ORTHOPEDICS`), and Physiotherapy (`PHYSIOTHERAPY`); granular clinical privilege matrix with administrative and allied health negative boundaries; additive migration strategy (preserving migrations 001–040, planned migrations 041–045); authentic Arabic-first RTL clinical UX architecture with accessible anatomical diagrams (interactive SVG Odontograms, growth curves, goniometer charts); clinical safety, pediatric dosing boundary rules, and Saudi PDPL confidentiality governance; multi-step implementation roadmap (Steps 8.2–8.7); and complete baseline regression verification (100% pass across all 730 automated tests). Zero speculative migrations generated. See [docs/phase-8-specialty-architecture.md](phase-8-specialty-architecture.md), [docs/phase-8-specialty-data-contracts.md](phase-8-specialty-data-contracts.md), [docs/phase-8-specialty-implementation-roadmap.md](phase-8-specialty-implementation-roadmap.md), and [docs/phase-8-step-8-1-assessment.md](phase-8-step-8-1-assessment.md).
2. **8.2 — Dentistry & Oral Health Module (implemented):** Versioned dental odontogram with anatomical notation (FDI ISO 3950, Universal, Palmer) and cryptographic SHA-256 digest sealing; surface-level findings with morphology rules; 6-site circumferential periodontal probing matrix with real-time CAL calculation ($\text{CAL} = \text{PD} + \text{GM}$); multidisciplinary dental treatment staging (`DentalTreatmentStage`) with informed-consent safeguards, optimistic concurrency, and 15% VAT billing integration; practitioner clinical privilege authorization; and accessible Arabic-first RTL dental workspace with WCAG 2.1 AA tabular view. See [docs/dentistry-and-oral-health.md](dentistry-and-oral-health.md) and [docs/phase-8-step-8-2-acceptance.md](phase-8-step-8-2-acceptance.md).
3. **8.3 — Pediatrics & Growth Analytics Module (implemented):** Structured neonatal birth histories (`PediatricBirthHistory`) with APGAR scoring, gestational age classification, and versioned attributable amendments; caregiver legal authorization registry (`PatientCaregiverRelationship`) separating custody, medical consent, emergency priority, and portal proxy access; longitudinal pediatric growth tracking (`PediatricGrowthRecord`) implementing WHO 2006 LMS standards (WFA, LHFA, HCFA, BMIFA), prematurity corrected age calculation, stature method recommendations, and entered-in-error auditability; pediatric medication safety preflight engine enforcing weight recency staleness limits, severe age contraindications (Aspirin/Reye, Tetracyclines, Quinolones, Codeine, Promethazine, Ceftriaxone), and allergy cross-reactivity without unvalidated dosing; additive migration 042; and authentic Arabic-first RTL clinical workspace with interactive SVG charts and accessible WCAG 2.1 AA tabular view. See [docs/pediatrics-and-child-health.md](pediatrics-and-child-health.md) and [docs/phase-8-step-8-3-acceptance.md](phase-8-step-8-3-acceptance.md).
4. **8.4 — Obstetrics & Gynecology Module (implemented):** Longitudinal pregnancy episodes (`PregnancyEpisode`) with GPA / TPAL parity, LMP and Robinson-Fleming first-trimester CRL biometric reconciliation, ACOG/SOGC discrepancy management thresholds, and clinician-reviewed EDD sign-off; structured antenatal flowsheet visits (`AntenatalVisitRecord`) tracking vital signs, fundal height, FHR, presentation, dipstick urinalysis, and automated maternal pre-eclampsia screening alerts; prior obstetric delivery history (`ObstetricHistoryRecord`) with prior C-section and uterine surgery flags; confidential intimate gynecological examinations (`GynecologicalExamination`) with server-side data segregation and mandatory chaperone governance; 5 granular clinical privileges; additive Migration 043 under PostgreSQL FORCE RLS; and authentic Arabic-first RTL clinical workspace (`apps/web/src/features/obgyn/`). See [docs/obstetrics-and-gynecology.md](obstetrics-and-gynecology.md) and [docs/phase-8-step-8-4-acceptance.md](phase-8-step-8-4-acceptance.md).
5. **8.5 — Ophthalmology & Otolaryngology (ENT) Module (implemented):** Dual-specialty clinical module introduced via additive Migration 044 (`20261118000400_ophthalmology_ent`) under PostgreSQL `FORCE ROW LEVEL SECURITY`. Ophthalmic refraction records (`OphthalmicRefractionRecord`) tracking OD/OS/OU Sphere, Cylinder, Axis, Add, and PD across Snellen/LogMAR/Decimal scales with real-time spherical equivalent calculation ($\text{SE} = \text{Sphere} + \text{Cylinder}/2$); intraocular pressure tonometry and glaucoma screening (`OphthalmicExaminationRecord`) evaluating Goldmann, air-puff, Tono-pen, Icare, and Perkins tonometry against clinical alert thresholds (>21 mmHg elevated, <6 mmHg hypotony, $\Delta \ge 4\text{ mmHg}$ asymmetry) and Cup-to-Disc Ratio (CDR) asymmetry; clinical ENT examination (`EntExaminationRecord`) covering otoscopy, anterior rhinoscopy, and Friedman tonsil size grading (Grade 0–4); diagnostic pure-tone audiometry (`AudiometryAssessmentRecord`) adhering to ISO 8253-1 with Pure Tone Average (PTA-4) calculation, WHO 2021 hearing impairment classification, and Air-Bone Gap (ABG) conductive/sensorineural typing; 6 granular clinical privileges; PostgreSQL immutability triggers; and an authentic Arabic-first RTL clinical workspace with interactive SVG audiogram chart and accessible WCAG 2.1 AA tabular view. See [docs/ophthalmology-and-ent.md](ophthalmology-and-ent.md) and [docs/phase-8-step-8-5-acceptance.md](phase-8-step-8-5-acceptance.md).
6. **8.6 — Orthopedics & Physiotherapy Rehabilitation Module (implemented):** Part A Clinical Safety Gate remediation resolving obstetric dating discrepancy thresholds across all gestational tiers, conservative preeclampsia screening, pure-tone audiometry PTA-4 calculation under ISO 8253-1 and WHO 2021 classification, and explicit ophthalmology screening vs diagnostic provenance disclaimers (committed in `07904da`); additive Migration 045 (`20261118000500_orthopedics_physiotherapy`) introducing `MusculoskeletalExamination`, `JointRangeOfMotionRecord`, `PhysiotherapyRehabilitationEpisode`, and `PhysiotherapySessionRecord` under PostgreSQL `FORCE ROW LEVEL SECURITY`; AAOS normative reference goniometry engine with normal/contralateral deficit derivation and severity classification (`NORMAL`, `MILD`, `MODERATE`, `SEVERE`); Medical Research Council (MRC) 0–5 power scale validation; VAS pain delta tracking ($\Delta = \text{VAS}_{\text{pre}} - \text{VAS}_{\text{post}}$); validated clinical score calculators (Oswestry ODI 2.0, QuickDASH, Lysholm Knee Scale); 6 granular clinical privileges; database anti-tampering triggers; and an authentic Arabic-first RTL clinical workspace with interactive SVG goniometer visualizer and accessible WCAG 2.1 AA tabular fallback. See [docs/orthopedics-and-physiotherapy.md](orthopedics-and-physiotherapy.md) and [docs/phase-8-step-8-6-acceptance.md](phase-8-step-8-6-acceptance.md).
7. **8.7 — Multi-Specialty Integration, Security Audit & Final Acceptance (implemented):** Comprehensive independent acceptance audit across all Phase 8 specialty modules (Steps 8.1–8.7); outcome questionnaire intellectual property audit and remediation (verbatim proprietary survey text for ODI 2.0 and QuickDASH removed; international copyright disclosure banners and direct score entry calculators deployed for licensed healthcare organizations); full PostgreSQL system catalog audit across all 45 migrations (183 regular tables, 173 tables under `FORCE ROW LEVEL SECURITY`, 2 reference tables under `ENABLE ROW LEVEL SECURITY`, 8 exempt auth/infrastructure tables, 860 active RLS policies, 114 `lamssa_security` functions with 37 safe `SECURITY DEFINER` functions, zero runtime `DELETE`/`TRUNCATE` privileges); full regression verification across all 937 passing automated tests (400 unit tests, 486 database integration tests with 1 intentional CREATEDB skip, 51 browser smoke journeys); static boundary checks (`check:boundaries`, `check:deployment`) passing cleanly; delivery of formal acceptance documentation (`docs/phase-8-final-acceptance.md`, `docs/phase-8-clinical-safety-validation-matrix.md`, `docs/phase-8-specialty-licensing-inventory.md`); dual evidence-based verdicts issued: **Verdict A: READY FOR CODE MERGE** and **Verdict B: NOT READY FOR PRODUCTION**. See [docs/phase-8-final-acceptance.md](phase-8-final-acceptance.md).

## Phase 5 — Patient Experience, Multi-Location & Enterprise Capabilities

1. **5.1 — Patient Portal Foundation, Secure Patient Authentication, Profile Access & Self-Service Booking (implemented):** Clinic-scoped patient authentication (`PatientAccount`, `PatientSession`, `PatientVerificationToken`, `PatientPortalAuditEvent`), argon2id hashing, secure activation and password recovery workflows, CSRF protection, brute-force / account lockout limits, dedicated `PatientAuthGuard` and `@PortalRoute()` access control, dual-session FORCE RLS under `lamssa_security.context_allows` with zero exposure of staff notes/billing internals, branded Arabic-first RTL patient web portal (`/portal` and `/portal/:slug`), self-service slot locking and appointment booking using existing Temporal scheduling engine, GiST exclusion conflict handling (`23P01`), idempotency replay (`bookingKey`), cancellation/rescheduling within clinic rules, and complete audit trail. See [docs/patient-portal.md](patient-portal.md).
2. **5.2 — Patient Consent Review, Secure Recovery Check-ins, Follow-up Self-Service & Patient-Reported Outcomes (implemented):** Patient consent review and self-signing under strict `signerCapacity: 'PATIENT'`, SHA-256 cryptographic evidence digest calculation, `PENDING_VERIFICATION` status transition with clinician verification requirement (`ConsentEligibilityService` fail-closed), refusal/withdrawal workflows, VAS pain scoring (0–10) with automatic clinical escalation on high pain ($\ge 8$) or red-flag symptoms (fever, continuous bleeding), immediate Arabic emergency guidance banner, clinician recovery review queue (`clinical.follow-ups.read`/`update`) with guidance timeline, PROMs submission across standard aesthetic scales, and database-enforced intra-clinic patient isolation via `lamssa_security.patient_row_allows(target_clinic, target_patient)`. See [docs/patient-recovery-self-service.md](patient-recovery-self-service.md).
3. **5.3 — Multi-Branch Clinic Management, Staff Assignments, Scheduling Integration & Controlled Branch Operations (implemented):** Multi-branch organization hierarchy with `ClinicBranch` (physical operating unit per clinic), automated default branch provisioning (`'MAIN'`) and migration backfill, staff branch assignments via `BranchMembership` with primary branch designation, role-based multi-branch authorization (clinic owners/admins manage all branches, operational staff scoped to assigned branches), active operating branch switching (`selectedBranchId`), PostgreSQL GiST exclusion constraints preventing cross-branch practitioner double-booking (`23P01`), two-step controlled inter-branch inventory transfers (`InterBranchTransfer`: `DISPATCHED` ➔ `RECEIVED` with discrepancy audit notes), FORCE RLS across all branch models, and authentic Arabic-first RTL branch management workspace and branch switcher. See [docs/multi-branch-management.md](multi-branch-management.md).
4. **5.4 — Advanced Inventory Costing, Landed Cost Allocation, FIFO Valuation & Accounting Reconciliation (implemented):** Enterprise-grade clinic inventory costing domain models (`InventoryCostLayer`, `InventoryLandedCost`, `InventoryLandedCostAllocationLine`, `InventoryCostMovement`, `InventoryValuationSnapshot`, `InventoryCostAdjustment`, and sequential counters); separation of concerns between physical clinical lot dispensing (`InventoryBatch`, FEFO) and financial inventory valuation (`InventoryCostLayer`, FIFO); deterministic landed cost allocation engine (`BY_VALUE` and `BY_QUANTITY`) with exact integer minor-unit math and remainder attribution; inter-branch stock transfer costing preserving valuation in-transit and receiving at historical unit landed cost with cancelation restitution; clinical consumption and waste cost tracking; opening balance backfill with `UNVERIFIED_COST` and segregated approval (`VERIFIED`); cost revaluation adjustment workflows with dual-control approval; real-time valuation reports and immutable periodic snapshots (`FIFO_ACTUAL_LANDED_COST`); PostgreSQL `FORCE ROW LEVEL SECURITY` across all 10 costing tables with composite foreign keys and database immutability triggers; and comprehensive Arabic-first RTL inventory costing workspace. See [docs/inventory-cost-accounting.md](inventory-cost-accounting.md).
5. **5.5 — Payment Gateway, Banking & Regulatory Integration Foundations (implemented):** Provider-neutral payment orchestration (`PaymentProviderConfiguration`, `PaymentIntent`, `PaymentProviderEvent`, `PaymentSettlement`, `ExternalRefund`, `ExternalPayout`, `ExternalReconciliationRun`, `ExternalReconciliationFinding`) with deterministic `SANDBOX_MOCK` execution and disabled-by-default live stubs (`MOYASAR`, `CHECKOUT_COM`, `STRIPE`, `REGIONAL_BANK_GATEWAY`); AES-256-GCM + HKDF-SHA256 credential encryption at rest; HMAC-SHA256 webhook signature verification with 300-second replay window, `lamssa_security.resolve_payment_webhook_target` (`SECURITY DEFINER`), `FOR UPDATE` concurrency locking, and transactional posting into `Payment` / `Invoice.netPaidMinor` / `FinancialAuditEvent`; segregated external refunds and commission payouts; read-only external reconciliation engine; jurisdiction-aware regulatory e-invoicing foundation (`ClinicRegulatoryProfile`, `RegulatoryDocument`, `RegulatorySubmission`, `RegulatorySubmissionEvent`) supporting `SA_ZATCA` / `AE_FTA` / `GENERIC_TAX_INVOICE` with explicit `MOCK_SUBMITTED` / `NOT_CONFIGURED` boundaries; PostgreSQL `FORCE ROW LEVEL SECURITY` across all 15 new tables (93 total); and Arabic-first RTL integrations workspace. See [docs/payment-regulatory-integrations.md](payment-regulatory-integrations.md).
6. **5.6 — Final Security, Privacy, Financial Integrity & Acceptance (implemented):** Comprehensive independent security and privacy audit across all Phase 5 modules; complete elimination of custom GUC privilege flags (`lamssa.internal_security_lookup`) in PostgreSQL RLS policies replaced with standard `maintenance_owner` policy (`FOR ALL TO owner_name USING (true) WITH CHECK (true)`); authenticated caller hardening for `post_webhook_payment` requiring matching session context, active payable intent, and fresh authoritative `PaymentProviderEvent` (<5 min); negative SQL regression tests verifying runtime isolation; expanded browser smoke tests (43 checks passing) verifying multi-branch workspace, FIFO costing valuation workspace, and patient portal RTL landing; full regression suites passed (186 unit tests, 306 database tests, 1 intentional CREATEDB skip, 43 browser smoke checks, 31 migrations, 93 tables with FORCE RLS); comprehensive technical documentation and acceptance report (`docs/phase-5-final-acceptance.md`). Fully ready for code merge into `main` (production deployment gated on production operational prerequisites).

## Phase 4 — Inventory Operations, Consumables & Point of Sale

1. **4.1 — Inventory Foundation, Product Catalog, Stock Locations & Auditable Movements (implemented):** clinic-scoped product catalog, multi-location hierarchy, append-only immutable stock ledger (`InventoryStockMovement`) with database trigger enforcement, transactional balances (`InventoryBalance`) with row-level locking, opening balance, receipts, issues, transfers, discrepancy adjustments, regulatory clinical consumption gate for injectables, ledger-to-balance mathematical reconciliation (`/stock/reconcile`), 11 granular permissions, FORCE RLS, and authentic Arabic-first RTL inventory workspace.
2. **4.2 — Batch & Lot Tracking, Expiry Management, Product Traceability & Clinical Procedure Consumption (implemented):** physical lot tracking (`InventoryBatch`), multi-location lot balances (`InventoryBatchBalance`), pure calendar date expiry semantics with clinic-local timezone evaluation, quarantine and recall workflows with immutable database trigger guards, First-Expired First-Out (FEFO) recommendation engine, direct clinical procedure consumption (`InventoryClinicalConsumption`) with clinician match validation, verified consent gate via `ConsentEligibilityService`, atomic stock deduction, partial dose & waste tracking, non-destructive voiding with compensating return movement, confidentiality projection for inventory-only roles, 6 granular RBAC permissions, FORCE RLS, and Arabic RTL lots/consumption workspaces.
3. **4.3 — Suppliers, Purchase Orders, Goods Receiving, Stock Corrections & Inventory Alerts (implemented):** clinic-scoped supplier directory with unique codes, commercial registers and tax IDs; multi-line purchase orders (`PO-000001`) with exact `numeric(12, 4)` Decimal financial math and lifecycle approval workflows (`DRAFT` ➔ `SUBMITTED` ➔ `APPROVED` ➔ `PARTIALLY_RECEIVED` ➔ `RECEIVED` / `CANCELLED` / `REJECTED`); delivery note goods receiving (`GR-000001`) with over-receipt prevention, quality disposition (`ACCEPTED`, `QUARANTINED`, `REJECTED`), and automatic batch/expiry registration; systematic physical stocktaking sessions (`SC-000001`) snapshotting balances, real-time variance calculation, and single-transaction compensating stock adjustments upon reconciliation approval; operational alert derivation (low-stock, stock-out, expiry horizons, recalled batches) with configurable snoozing and audit trail; 10 granular permissions, FORCE RLS across all 11 tables, and Arabic RTL procurement workspace.
4. **4.4 — Treatment Packages, Prepaid Session Redemptions, Installment Payment Plans, Refunds & Financial Integrity (implemented):** aesthetic treatment package catalog with published immutable versions (`TreatmentPackage`, `TreatmentPackageVersion`, `TreatmentPackageItem`), patient package purchases and session entitlement tracking (`PatientPackage`, `PatientPackageEntitlement`), append-only session redemptions (`PackageRedemption`) with procedure execution binding, non-destructive redemption reversals (`PackageRedemptionReversal`) restoring available balances, structured installment payment plans (`InstallmentPlan`, `InstallmentSchedule`, `InstallmentAllocation`) with due-date tracking and automated payment allocation, audited refund request governance (`RefundRequest`) with role-segregated approval/rejection and settlement linked directly to `PaymentReversal`, 11 granular permissions, database triggers with `SECURITY INVOKER`, FORCE RLS across all 11 tables, and authentic Arabic-first RTL billing workspace tabs.
5. **4.5 — Practitioner Commissions, Financial Reconciliation & Operational Reporting (implemented):** versioned practitioner commission plans and rule calculation engine (percentage bps with integer half-up rounding, flat amount, gross vs net collected basis), direct practitioner assignments, accrual generation, doctor own statement access, audited adjustments with segregation of duties blocking self-decision, batch settlement creation with monotonic numbering (`COMM-SETTLE-000001`), continuous financial integrity reconciliation across 6 critical domains (invoices, payments, installments, packages, commissions, inventory), 6 executive operational reports (revenue/collections, installment aging buckets, package liabilities, practitioner productivity, inventory valuation, appointment utilization), 11 granular permissions, FORCE RLS across all 7 tables, MFA Step-Up security, and authentic Arabic-first RTL billing workspace tabs.
6. **4.6 — Final Security, Financial Integrity & Acceptance (implemented):** comprehensive security audit across all 36 Phase 4 tables, clinical consumption stock restoration safety audit and fix (disallowing restocking when waste is present, batch quarantine/expiry checks), inventory valuation accounting limitations and audit disclosure banners, dual-custody settlement and refund external evidence distinction in UI, synthetic financial reconciliation discrepancy verification (test 9), regression testing across 149 unit tests, 262 database tests, and 39 browser checks, disaster recovery least-privilege analysis, and final acceptance report (`docs/phase-4-final-acceptance.md`). Ready for code merge into `main`.

## Phase 3 — Clinical Management (Completed & Merged into Main)

1. **3.1 — Clinical consultations and EMR foundation (implemented):** doctor-assigned encounters, structured history, signed-note immutability, append-only amendments, RLS, audit/privacy controls, and Arabic RTL workflow.
2. **3.2 — Treatment plans and aesthetic procedures (implemented):** persistent clinic-owned treatment plans, immutable approved revisions, clinic-defined aesthetic procedure catalog, procedure execution drafting with metadata snapshotting, fail-closed consent gate (`VERIFIED_CONSENT_REQUIRED`), doctor-only RBAC, FORCE RLS, optimistic concurrency, and Arabic RTL treatment planning UI.
3. **3.3 — Informed Consent Forms, Signature Evidence & Procedure Consent Eligibility (implemented):** legal consent templates with immutable published versions, deterministic SHA-256 content digests, digital patient/guardian signature evidence (`DRAWN_BASE64` and `TYPED_CONFIRMATION`) with evidence hash binding, doctor verification workflow, mandatory-reason withdrawal with instant revocation, strict purpose separation (procedure vs clinical photo vs marketing), fail-closed procedure execution gate (`VERIFIED_CONSENT_REQUIRED`), doctor-only RBAC, FORCE RLS, and Arabic RTL UI with printable branded snapshot view.
4. **3.4 — Clinical Photography & Before/After Media Governance (implemented):** private encrypted-at-rest media storage (`AES-256-GCM`), strict `CLINICAL_PHOTOGRAPHY` consent enforcement and purpose separation, Sharp image processing with decompression bomb limits and EXIF stripping, canonical WebP masters and thumbnails, database trigger guards (`clinical_photo_guard`), doctor-only RBAC, FORCE RLS, non-destructive annotations, interactive split-slider comparisons, optimistic concurrency archival, and Arabic RTL UI.
5. **3.5 — Clinical Follow-ups, Recovery Monitoring & Treatment Outcomes (implemented):** structured follow-up assessments with digital doctor signatures, attributable amendments, standardized measurement scales (VAS, 5-point satisfaction, CGI, structured observation), adverse event tracking, terminal status immutability, and Arabic RTL care management.
6. **3.6 — Comprehensive Clinical Security Audit & Final Acceptance (implemented):** full regression verification across 130 unit tests, 226 DB integration tests, 36 browser checks, and clean merge into `main`.

Updated after Step 1.9, 2026-10-26. The user's current scope
supersedes the original separation of workspace/API/database foundation. All
production use remains gated on authentication, isolation and operational controls.

1. **1.1 — Inspect and establish architecture (completed).**
   Recorded the actual frontend state and risks, extracted existing definitions,
   preserved Arabic RTL behavior and demo storage. Committed as `dbb529c`.

2. **1.2 — Workspace, backend, PostgreSQL and clinic identity (completed).**
   Move the frontend intact to `apps/web`; add `apps/api` using NestJS and a single
   npm workspace lockfile. Validate environment/input, constrain CORS, sanitize API
   errors and expose versioned liveness/readiness plus public branding by slug.
   Add development PostgreSQL Compose, Prisma 7 with its pg adapter, initial
   identity migration, optional idempotent fictional clinic seed and tests.
   Entities: Clinic, ClinicBranding, ClinicDomain, User and ClinicMembership.
   Global platform authority is separate from per-clinic roles. No frontend/API
   data integration, authentication, private clinic routes or medical models yet.
   Acceptance: unchanged frontend/storage, build and HTTP checks, Prisma validation
   and migration artifact. Report live migration/test status separately when the
   environment lacks PostgreSQL/Docker. See [development.md](development.md).

   **1.2.1 — Native PostgreSQL verification (completed).** PostgreSQL 16.15 is
   online locally. Development/test migrations are applied; restricted runtime
   permissions, seed idempotency, independent clinic branding, live constraints,
   API readiness and unchanged Arabic frontend flows were verified. Separate
   environment credentials remain private. See the verification record in
   [development.md](development.md). Authentication/RBAC is the next implementation
   step; current public endpoints do not grant private clinic access.

3. **1.3 — Authentication and role-based access control (implemented).**
   Argon2id, explicit local account provisioning, database-backed hashed session
   verifiers, idle/absolute expiry, revocation/rotation, signed/session-bound CSRF,
   exact origins and persistent login limits. Default-deny global guard checks
   active user/clinic/membership and centralized granular permissions on each
   clinic request. Platform authority has no bypass. Arabic RTL login/selection,
   active branding, expired/denied states and labeled unchanged local demos exist.
   Two-clinic HTTP/database tests cover forged context, lifecycle and CSRF. See
   architecture/development for the matrix, commands and executed evidence.
   Recovery/invitations, production identity administration, MFA, scheduled session
   retention and audited support access remain separately scoped follow-up work.

4. **1.4 — Mandatory tenant access and RLS (implemented).**
   Added verified process-local principals, selected-clinic/permission checks in
   interactive tenant transactions, local context settings, FORCE RLS on Clinic,
   ClinicBranding, ClinicDomain and ClinicMembership, immutable ownership and
   restricted runtime grants. Identity/public bootstrap functions have fixed
   projections and hardened ownership/search paths. Maintenance credentials are
   explicit for seed/provisioning; runtime owner misconfiguration fails closed.
   UTC connection configuration fixes the observed adapter expiry mismatch.
   Runtime-role isolation, concurrency, rollback/reuse, auth/public/browser and
   record-preservation checks are recorded in development.md. No patient API yet.

5. **1.5 — Administrative Patient Management (implemented).**
   Added tenant-owned Patient/PatientCounter, clinic-local transactional numbers,
   FORCE RLS, immutable identifiers, restricted runtime grants and explicit status
   changes. Administrative-only DTOs, literal Arabic-normalized prefix search,
   bounded cursor pagination, optimistic versions and safe projections use the
   existing verified tenant boundary. Arabic RTL directory/register/profile/edit
   now persist through the authenticated API; old demos remain separate and intact.
   Runtime database tests and isolated browser journeys cover permissions, CSRF,
   two clinics, concurrency/rollback, stale-response switching and legacy flows.
   No clinical/free-text notes/photos, hard deletion or automatic demo import.
   Change/access audit, durable create idempotency, retention and production
   operational/privacy review remain separate gates before real patient data.

6. **1.6 — Appointments and clinic resources (implemented).**
   Implemented ClinicService, BookableResource, ResourceAvailability, ResourceTimeOff,
   SchedulingState, and Appointment using compound `(clinicId, id)` keys referencing persisted
   active Patients and ClinicMemberships. Enforced doctor and room conflict prevention with
   native PostgreSQL GiST exclusion constraints (`btree_gist` extension), serialized clinic
   transaction locking, and optimistic concurrency versioning. Preserved idempotency keys and
   request hashes. Handled clinic-local time and DST gaps/disambiguation via Temporal. Terminal
   cancellations and no-shows release reservations, while completed and arrived records remain
   immutable. Added full Arabic RTL appointment calendar (day/week/list views), doctor lanes,
   resource settings, and advisory availability. Enforced FORCE RLS across all six tables with
   restricted runtime permissions. Verified through 81 live database tests, 32 unit tests, and
   browser regression. Zero regressions on existing patient management or authentication.

7. **1.7 — Persistent visits and live queues (implemented).**
   Five RLS-protected models, clinic/day transactional numbering and same-clinic FKs.
   Atomic scheduled check-in and idempotent explicit reconciliation of old ARRIVED
   appointments; active walk-ins, duplicate-visit prevention, FIFO call-next with durable
   replay keys and doctor/room partial unique claim indexes across date boundaries.
   Versioned recall/start/complete/absence/cancel/transfer actions synchronize linked
   appointments. Doctor access is limited to the membership-linked resource; receptionist
   service completion and accountant queue access are denied. Arabic reception/doctor
   screens, retained history and opt-in anonymous number-only board use reauthorized SSE
   invalidations plus REST resynchronization. Original local demo remains separate.
   Verification details and current constraints: [development](development.md), [queue](queue.md).

8. **1.8 — Billing and payments — implemented.**
   Seven tenant-owned RLS tables, same-patient visit linkage, clinic-unique transactional
   numbers, exact minor-unit/quantity/discount/tax arithmetic and frozen issued identity
   and line snapshots. Versioned, idempotent manual payments/partial settlement/refunds
   and full erroneous-payment reversals retain an append-only hash-chained audit trail.
   Safe void policy forbids any payment history. Finance RBAC separates owner/accountant,
   reception and clinical/operational roles; SQL policies reinforce those boundaries.
   Arabic directory/editor/payment history, business identity settings, currency-separated
   totals and branded RTL A4 invoice/receipt printing use protected APIs. Legacy invoices
   stay separate. See [billing](billing.md) and actual [verification](development.md).
   Real-market statutory tax/e-invoice rules, credit notes, external gateways/webhooks,
   archival, reconciliation and privileged audit checkpoints remain separate work.

9. **1.9 — Clinic identity administration and white-label delivery — implemented.**
   Versioned private business profile, safe acknowledged/locked currency/timezone
   policy, validated/re-encoded private image drafts and explicit immutable public
   publication. Approved color/font preview, branded app/login/public board and
   preserved issued invoice/receipt snapshots. Four new RLS tables include retained
   subdomain reservations against takeover and trigger-owned configuration audit.
   Custom domain TXT challenges establish ownership only; routing/TLS are deferred.
   Scoped staff listing/role/status changes protect the last owner, prevent admin
   escalation (including receptionist finance grants) and revoke affected sessions without deleting other memberships.
   Platform administration is a distinct authorized read-only foundation. Invitation
   delivery/acceptance and lifecycle commands require additional secure architecture.
   See [identity contracts](clinic-identity.md) and [verification](development.md).

10. **1.10 — Testing, security and release gates.**
    Add tests throughout the steps above, not only here: domain unit tests, real
    PostgreSQL constraints, API contracts, role/tenant negative cases, concurrency
    and full Arabic RTL desktop/mobile browser journeys. Add lint/CI and privacy-
    aware observability. Before real data, demonstrate backup restore, restricted
    deployment roles, audit/redaction, retention, incident response and session/CSRF
    controls. Resolve jurisdiction/hosting/consent requirements with stakeholders.
    Prioritize backup/restore drills for both database and managed assets, audited
    operator provisioning/MFA, invitations/recovery, deployment/TLS/domain activation,
    safe retention/incident response and financial/clinical compliance review.
    Clinical records, consent and protected media need their own reviewed scope;
    they must not reuse the intentionally public clinic-asset channel.

11. **2.1 — Centralized Audit Logging, Secure Backups & Disaster Recovery (implemented).**
    Append-only immutable audit trail with `FORCE ROW LEVEL SECURITY`, tenant isolation,
    and PostgreSQL triggers rejecting mutation/deletion. Covers authentication (login/logout/failures),
    clinic identity/branding, staff administration and role assignments, patient records, appointments,
    queue/visits, and billing/invoicing. Automatic metadata redaction sanitizes PHI, credentials, tokens,
    and payment card numbers. Out-of-band security failure recording via hardened `SECURITY DEFINER`
    function. Dual-mode Arabic RTL audit management interface in clinic settings. Automated AES-256-GCM
    encrypted database backups (`pg_dump -Fc --enable-row-security`) with scrypt KDF, SHA-256 checksums,
    0600 file permissions, and systemd units (`deploy/systemd/`). Automated disaster recovery verification drills
    (`npm run db:backup:drill`) measure RTO and RPO in isolated temporary schemas, with fail-closed tamper
    detection and guards preventing accidental overwrite of active databases.
    See [audit logging](audit-logging.md), [backup and recovery](backup-recovery.md), and [verification](development.md).

12. **2.2 — Security Hardening, Multi-Factor Authentication (MFA) & Step-Up Authorization (implemented).**
    RFC 6238 TOTP engine, encrypted secrets at rest with AES-256-GCM, high-entropy single-use recovery
    codes hashed with salted PBKDF2 (10,000 iterations), 15-minute server-enforced step-up authorization
    (`@RequireStepUp`), active session device management, IP masking, and Arabic RTL security settings interface.
    See [development.md](development.md).

13. **2.3 — Privacy, Data Retention & Data Governance (implemented).**
    Formal 6-tier data inventory (`AUTH_SECRET`, `FINANCIAL`, `SENSITIVE_PERSONAL`, `PERSONAL`, `INTERNAL`, `PUBLIC`),
    data minimization, formula injection sanitization, versioned retention policies with dry-run simulation engine,
    privacy rights requests lifecycle (Access, Rectification, Restriction, Export, Erasure), bounded single-use patient
    data exports, and statutory precedence for immutable audit/financial chains.
    See [privacy-data-governance.md](privacy-data-governance.md).

14. **2.4 — Monitoring, Error Tracking & Reliability (implemented).**
    Zero-dependency, zero-cost observability: structured JSON logging with CIDR network IP masking (IPv4 `/24`, IPv6 `/48`)
    and automated PII/PHI redaction, in-memory rolling metrics buffer (status codes, latency percentiles $p50$, $p95$, $p99$,
    $max$, in-flight requests, failed logins), Prometheus text exposition (`GET /api/v1/metrics`), decoupled error tracking
    and SHA-256 fingerprinting (`ErrorTrackerService`), actionable alerting engine with 15-minute deduplication cooldown
    (`AlertingService`), protected health diagnostics (`GET /api/v1/health/diagnostics`), and native Arabic RTL frontend error
    boundary (`<ErrorBoundary>`) with support correlation IDs (`ERR-XXXXXX`).
    See [monitoring-reliability.md](monitoring-reliability.md).

15. **2.5 — Deployment Infrastructure & Production Verification (implemented locally; launch gated).**
    Multi-stage non-root API/web images, isolated staging Compose topology, PostgreSQL
    private networking, controlled one-shot migration identity, Caddy TLS/host/header/
    upload policy, production fail-closed configuration, private machine-only metrics,
    platform-operator-only diagnostics, encrypted clinic-asset backup/restore and CI
    validation workflow. Local production-mode smoke and security regressions are
    automated. Isolated Docker/TLS journeys and paired DB/assets recovery have been
    exercised locally; the read-only deployment verifier checks actual runtime secret
    boundaries and proxy controls. Recovery checks fail closed on missing evidence.
    Public deployment, DNS/certificate activation, cloud resources, off-site
    immutable copies and jurisdictional approval require explicit owner action.
    See [deployment.md](deployment.md) and
    [production-readiness-checklist.md](production-readiness-checklist.md).

16. **3.1 — Clinical Records, Consultations & Medical History (implemented).**
    Consultation encounters, signed clinical notes, attributable amendments, medical history,
    doctor-only RBAC, composite foreign keys `(clinicId, id)`, `FORCE ROW LEVEL SECURITY`, and database immutability triggers.
    See [clinical-records.md](clinical-records.md).

17. **3.2 — Treatment Plans & Aesthetic Procedures (implemented).**
    Clinic-specific procedure catalogs, versioned treatment plans, immutable approved revisions,
    procedure executions, and fail-closed consent eligibility gates.
    See [treatment-plans.md](treatment-plans.md).

18. **3.3 — Informed Consent Forms, Signature Evidence & Consent Eligibility (implemented).**
    Versioned consent templates with SHA-256 digests, cryptographic signature evidence capture,
    strict purpose separation (`PROCEDURE`, `CLINICAL_PHOTOGRAPHY`, `MARKETING_PHOTOGRAPHY`),
    and live transactional eligibility checks blocking unconsented procedure executions.
    See [informed-consent.md](informed-consent.md).

19. **3.4 — Secure Before-and-After Clinical Photography (implemented).**
    Private media vault with AES-256-GCM encryption at rest, Sharp normalization to WebP,
    EXIF metadata stripping, photo comparison groups, and doctor-only delivery under active consent.
    See [clinical-photography.md](clinical-photography.md).

20. **3.5 — Clinical Follow-ups, Recovery Monitoring & Treatment Outcomes (implemented).**
    Post-procedure follow-up lifecycle (`SCHEDULED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `MISSED`) with
    terminal status immutability, digitally signed clinical assessments (deterministic SHA-256 signatures),
    attributable amendments preserving original records, objective outcome measurement scales
    (`VISUAL_ANALOG_SCALE_10`, `PATIENT_SATISFACTION_5_POINT`, `CLINICAL_GLOBAL_IMPRESSION`, `STRUCTURED_OBSERVATION`),
    adverse events tracking with severity and resolution lifecycles, doctor-only RBAC, composite FKs,
    and database guard triggers blocking deletions and modifications.
    See [clinical-follow-ups.md](clinical-follow-ups.md).

21. **6.1 — Multi-Specialty Architectural Blueprint & Migration Strategy (implemented).**
    Comprehensive three-layer architectural contract (Operational Core, Clinical Foundation, Specialty Workspaces)
    enabling transition from pure aesthetic SaaS to multi-specialty medical platform.
    See [general-medical-platform-architecture.md](general-medical-platform-architecture.md).

22. **6.2 — Medical Specialty Registry, Qualifications & Clinical Privilege Engine (implemented).**
    Registry catalog, specialty enablement per clinic/branch, practitioner profiles, qualification verification,
    and granular multi-tier clinical privileges (`MEDICATION_PRESCRIBE`, etc.).

23. **6.3 — Shared Clinical Data Foundation (implemented).**
    Specialty-neutral vital signs with unit validation and BMI auto-calculation, encounter diagnoses (ICD-10 primary/secondary),
    longitudinal problem lists, allergy register with pre-flight prescription conflict detection, medication reconciliation,
    and tamper-evident SHA-256 outpatient prescriptions.
    See [shared-clinical-foundation.md](shared-clinical-foundation.md).

24. **6.4 — General Clinical Services, Diagnostic Orders, Results & Secure Documents (implemented).**
    General outpatient medical service catalog (`GeneralClinicalService`), sequential diagnostic orders (`ORD-XXXXXX`),
    structured results with critical values acknowledgment protocols, client-side AES-256-GCM encrypted document repository
    with HKDF key derivation, magic byte validation, SHA-256 integrity checks, and legal hold immutability. Conclusive proof
    of zero aesthetic record generation during general medical consultations.
    See [general-clinical-services-orders.md](general-clinical-services-orders.md).

25. **6.5 — Structured Clinical Forms, Dynamic Templates & Specialty Workspaces (implemented).**
    Dynamic clinical forms (`ClinicalFormDefinition`), JSON Schema 2020-12 validation, version immutability
    (`ClinicalFormDefinitionVersion`), finalized responses (`ClinicalFormResponse`), attributable amendments
    (`ClinicalFormResponseAmendment`), Arabic RTL dynamic form renderer, and context-aware medical terminology.
    See [structured-clinical-forms.md](structured-clinical-forms.md).

26. **6.6 — Comprehensive Medical Security, Multi-Specialty Compatibility & Acceptance (implemented).**
    Final acceptance audit verifying 114 core tenant tables under `FORCE RLS` (143 public tables), 96 security functions,
    233 unit tests, 336 database tests, 47 browser checks, 36 migrations, synthetic clinical journeys, and financial integrity.
    See [phase-6-final-acceptance.md](phase-6-final-acceptance.md).

27. **7.1 — Sensitive Data Isolation, KMS Architecture & Cryptographic Key Lifecycle (implemented).**
    Independent audit of 10 identity tables, enforcement of `FORCE RLS` on patient accounts/tokens/sessions, deployment
    of additive Migration 037, introduction of `KmsKeyRegistry` and two-tier envelope encryption (`v2` envelope format
    with AAD tenant context binding), rotation migration service, and comprehensive key lifecycle tests.
    See [phase-7-step-7-1-security-audit.md](phase-7-step-7-1-security-audit.md) and [key-management-and-rotation.md](key-management-and-rotation.md).

28. **7.2 — Production Database Isolation, Secret Vaulting & Runtime Security Hardening (implemented).**
    PostgreSQL role separation (`lamssa_migrator` vs `lamssa_runtime`), additive Migration 038, `PatientVerificationToken`
    and `PatientSession` RLS policies requiring session IDs, `SECURITY DEFINER` anti-tamper procedure hardening,
    `SecretVaultService` with irreversible masking and log sanitization, centralized `validateProductionSecurity`, and
    30 adversarial negative security attack vector test validations.
    See [production-runtime-security.md](production-runtime-security.md) and [phase-7-step-7-2-acceptance.md](phase-7-step-7-2-acceptance.md).

29. **7.3 — Disaster Recovery, Backup Restoration & Infrastructure Resilience (implemented).**
    Remediation of caller-controlled GUC session variables via Migration 039 (`20261116000200_trusted_session_authorization`),
    direct table grant denial on tokens/sessions, and attributable `portal_create_invitation_token` procedure; unified disaster
    recovery tooling (`dr-backup.mjs`, `dr-restore.mjs`, `dr-status.mjs`) binding encrypted dumps, assets, and KMS metadata into
    HMAC-SHA256 signed manifests; non-destructive TOC verification drills (0.22s) and database restores (12.4s).
    See [disaster-recovery-and-resilience.md](disaster-recovery-and-resilience.md) and [phase-7-step-7-3-acceptance.md](phase-7-step-7-3-acceptance.md).

30. **7.4 — Clinical Governance, Patient Safety & Healthcare Integration Readiness (implemented).**
    Administrative isolation (owners/admins denied clinical access); anti-tamper database triggers enforcing anti-self-approval
    on policies, anti-self-audit on break-glass, and anti-self-review on credentials; time-bounded ($\le 120$ min) emergency
    break-glass access; 12 HL7 FHIR R4 clinical concept mappings with sandbox adapters; standard terminology licensing; and
    Arabic-first RTL clinical governance workspace.
    See [clinical-governance-and-safety.md](clinical-governance-and-safety.md) and [phase-7-step-7-4-acceptance.md](phase-7-step-7-4-acceptance.md).

31. **7.5 — Performance, Scalability, Reliability & Operational Validation (implemented).**
    Comprehensive multi-tenant performance benchmark suite (`scripts/benchmark-runner.mjs`) across 5 workloads (A–E) under full
    FORCE RLS and SHA-256 financial chaining; serialized monotonic counter concurrency verification; idempotency deduplication;
    and fault-injection resilience.
    See [performance-and-scalability.md](performance-and-scalability.md) and [phase-7-step-7-5-acceptance.md](phase-7-step-7-5-acceptance.md).

32. **7.6 — Final Security, Performance, Reliability & Release Acceptance (implemented).**
    Comprehensive independent audit across all Phase 7 milestones; remediation of break-glass authorization matrix across all clinical
    endpoints; catalog audit of 40 migrations, 154 FORCE RLS tables, 2 ENABLE RLS tables, and 108 security functions; full regression
    verification (729 automated tests passed); and dual verdict: READY FOR CODE MERGE, NOT READY FOR PRODUCTION (due to DR/KMS/TLS/Gov blockers).
    See [phase-7-final-acceptance.md](phase-7-final-acceptance.md).

33. **8.1 — Advanced Specialty Architecture & Clinical Data Contracts (implemented design milestone).**
    Comprehensive three-layer modular architecture blueprint (Operational Core, Clinical Foundation, Specialty Workspaces); detailed domain
    data contracts, relational Prisma models, and REST API specifications for 7 outpatient specialties: Dentistry (`DENTISTRY`), Pediatrics (`PEDIATRICS`),
    Obstetrics & Gynecology (`OB_GYN`), Ophthalmology (`OPHTHALMOLOGY`), Otolaryngology (`ENT`), Orthopedics (`ORTHOPEDICS`), and Physiotherapy (`PHYSIOTHERAPY`);
    granular clinical privilege matrix; additive migration strategy (preserving migrations 001–040, planned migrations 041–045); authentic Arabic-first
    RTL clinical UX architecture with accessible anatomical diagrams (interactive SVG Odontograms, growth curves, goniometer charts); clinical safety,
    pediatric dosing boundary rules, and Saudi PDPL confidentiality governance; multi-step implementation roadmap (Steps 8.2–8.7); and complete
    baseline regression verification (100% pass across all 730 automated tests). Zero speculative migrations generated.
    See [phase-8-specialty-architecture.md](phase-8-specialty-architecture.md), [phase-8-specialty-data-contracts.md](phase-8-specialty-data-contracts.md),
    [phase-8-specialty-implementation-roadmap.md](phase-8-specialty-implementation-roadmap.md), and [phase-8-step-8-1-assessment.md](phase-8-step-8-1-assessment.md).

34. **8.2 — Dentistry & Oral Health — Odontograms, Periodontal Charting, Dental Treatment Staging & RTL Clinical Workspace (implemented).**
    First advanced specialty module; additive Migration 041 (`20261118000100_dentistry_odontogram_staging`) introducing `DentalOdontogram`,
    `DentalToothFinding`, `DentalPeriodontalRecord`, and `DentalTreatmentStage` under `FORCE RLS` with PostgreSQL immutability triggers;
    FDI ISO 3950 two-digit canonical tooth numbering (11–48 permanent, 51–85 primary, supernumerary notation) with Universal and Palmer
    mappings; anterior incisal vs posterior occlusal surface validation; 6-site circumferential periodontal examination with real-time
    $\text{CAL} = \text{PD} + \text{GM}$ calculation; staged dental treatment planning with verified informed consent gates, shared 15% VAT
    billing, and inventory batch consumption; four clinical privilege controls (`DENTAL_EXAMINATION_RECORD`, `DENTAL_PROCEDURE_PLAN`,
    `DENTAL_PROCEDURE_APPROVE`, `DENTAL_PROCEDURE_PERFORM`); cryptographic SHA-256 digest sealing; and authentic Arabic RTL interactive
    workspace with SVG anatomical chart, patient orientation, and WCAG 2.1 AA accessible table alternative.
    See [dentistry-and-oral-health.md](dentistry-and-oral-health.md) and [phase-8-step-8-2-acceptance.md](phase-8-step-8-2-acceptance.md).

35. **8.3 — Pediatrics & Child Health — Neonatal Records, Caregiver Authorization, Growth Analytics & Medication Safety (implemented).**
    Additive Migration 042 (`20261118000200_pediatrics_growth_caregiver`) adding `PediatricBirthHistory`, `PatientCaregiverRelationship`,
    and `PediatricGrowthRecord` under `FORCE RLS` with `lamssa_security.pediatric_growth_immutability_guard()`; WHO 2006 LMS growth reference
    analytics (0–60m), prematurity corrected age calculation, $\pm 0.7\text{ cm}$ recumbent/standing correction; pediatric medication safety preflight
    checks; and Arabic-first RTL clinical workspace with SVG percentiles chart and WCAG 2.1 AA accessible table.
    See [pediatrics-and-child-health.md](pediatrics-and-child-health.md) and [phase-8-step-8-3-acceptance.md](phase-8-step-8-3-acceptance.md).

36. **8.4 — Obstetrics & Gynecology (OB_GYN) — Pregnancy Episodes, Antenatal Care, Sensitive Examinations & RTL Clinical Workspace (implemented).**
    Additive Migration 043 (`20261118000300_obgyn_antenatal_care`) adding `PregnancyEpisode`, `AntenatalVisitRecord`, `ObstetricHistoryRecord`,
    and `GynecologicalExamination` under `FORCE RLS`; clinician-controlled pregnancy dating engine (Naegele's rule, Robinson-Fleming CRL biometrics);
    antenatal flowsheet with automated pre-eclampsia safety screening; chaperone documentation and intimate exam redaction; and native RTL workspace.
    See [obstetrics-and-gynecology.md](obstetrics-and-gynecology.md) and [phase-8-step-8-4-acceptance.md](phase-8-step-8-4-acceptance.md).

37. **8.5 — Ophthalmology & ENT — Refraction, Tonometry, Audiometry & Clinical Workspaces (implemented).**
    Additive Migration 044 (`20261118000400_ophthalmology_ent`) adding `OphthalmicRefractionRecord`, `OphthalmicExaminationRecord`, `EntExaminationRecord`,
    and `AudiometryAssessmentRecord` under `FORCE RLS`; optical refraction and spherical equivalent engine; tonometry and CDR glaucoma screening;
    ISO 8253-1 pure-tone audiometry with PTA-4 derivation and Jerger tympanometry; and authentic Arabic-first RTL clinical workspaces.
    See [ophthalmology-and-ent.md](ophthalmology-and-ent.md) and [phase-8-step-8-5-acceptance.md](phase-8-step-8-5-acceptance.md).

38. **8.6 — Orthopedics & Physiotherapy — Musculoskeletal Exams, Goniometry, Rehab Episodes & Functional Instruments (implemented).**
    Remediation of clinical safety gates; additive Migration 045 (`20261118000500_orthopedics_physiotherapy`) adding `MusculoskeletalExamination`,
    `JointRangeOfMotionRecord`, `PhysiotherapyRehabilitationEpisode`, and `PhysiotherapySessionRecord` under `FORCE RLS`; AAOS normative range-of-motion
    analytics; VAS pain trajectory tracking; client-side validated ODI 2.0, QuickDASH, and Lysholm functional outcome scoring; and RTL goniometer workspace.
    See [orthopedics-and-physiotherapy.md](orthopedics-and-physiotherapy.md) and [phase-8-step-8-6-acceptance.md](phase-8-step-8-6-acceptance.md).

39. **8.7 — Final Multi-Specialty Clinical Integrity, Security & Release Acceptance (implemented).**
    Outcome questionnaire IP audit and verbatim text removal; catalog audit of all 45 migrations, 183 regular tables (173 FORCE RLS, 2 ENABLE RLS, 8 exempt),
    860 RLS policies, 114 security functions; 400 unit tests, 486 database integration tests, 51 browser smoke tests passing; and dual verdict:
    READY FOR CODE MERGE, NOT READY FOR PRODUCTION (pending cloud HSM, isolated DR restore, Medical Director policy ratification, and regulatory compliance).
    See [phase-8-final-acceptance.md](phase-8-final-acceptance.md).

40. **9.1 — Enterprise Infrastructure Architecture & Production Deployment Blueprint (implemented design milestone).**
    Multi-tier zero-trust cloud topology spanning Zones 0–4; PostgreSQL HA streaming physical replication and PgBouncer connection pooling architecture;
    Cloud KMS/HSM envelope encryption; S3/GCS object storage architecture with presigned URLs and reverse-proxy streaming; enterprise observability with
    cardinality protection; and 11 documented production blockers.
    See [phase-9-enterprise-infrastructure-architecture.md](phase-9-enterprise-infrastructure-architecture.md), [phase-9-production-deployment-blueprint.md](phase-9-production-deployment-blueprint.md),
    [phase-9-threat-model.md](phase-9-threat-model.md), [phase-9-production-blocker-register.md](phase-9-production-blocker-register.md), and [phase-9-step-9-1-assessment.md](phase-9-step-9-1-assessment.md).

41. **9.2 — Enterprise Infrastructure as Code, Environment Isolation & Secure Deployment Foundation (implemented).**
    Modular OpenTofu/Terraform IaC (8 modules under `infra/modules/`, 3 environments under `infra/environments/`); 12 Kubernetes production manifests
    under `deploy/kubernetes/` strictly enforcing Kubernetes Restricted Pod Security Standard (`pod-security.kubernetes.io/enforce: restricted`), non-root UIDs,
    read-only root filesystems, dropped capabilities `ALL`, requests/limits, HPA, PDB, and default-deny-all network policies; Caddy TLS 1.3 ingress with metrics
    endpoint route blocking; PostgreSQL PgBouncer transaction pooling tenant isolation verification (`scripts/test-connection-pooling.mjs`); out-of-band schema
    migration Job (`11-migration-job.yaml`) with `lamssa_migrator`; and automated policy-as-code validator (`scripts/check-infrastructure.mjs`).
    See [infrastructure-as-code.md](infrastructure-as-code.md), [environment-isolation.md](environment-isolation.md), [kubernetes-deployment.md](kubernetes-deployment.md),
    [postgresql-pooling-security.md](postgresql-pooling-security.md), and [phase-9-step-9-2-acceptance.md](phase-9-step-9-2-acceptance.md).



## Migration discipline

- Preserve root development commands and the browser origin used for demo storage.
- Use explicit demo/API modes and never merge local arrays into server records.
- Never reset, clear or auto-import localStorage as part of infrastructure work.
- Apply reviewed migrations; do not reset or force-push an existing database.
- Test with fictional records. Imports later require clinic authorization, validated
  mapping, provenance and rollback planning.
- Document what was actually run, including skipped database tests and deployment
  gates; a successful build does not establish production tenant security.
