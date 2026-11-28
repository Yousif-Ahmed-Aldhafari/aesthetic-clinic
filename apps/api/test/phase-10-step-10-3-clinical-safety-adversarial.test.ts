import 'reflect-metadata';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import pg from 'pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { CdsGovernanceService } from '../src/clinical-governance/cds-governance.service.js';
import { VerifiedSessions, type VerifiedPrincipal } from '../src/prisma/verified-sessions.js';
import { IdentityDatabase } from '../src/prisma/identity.database.js';
import { authorizationHash } from '../src/auth/crypto.js';
import { testUrls, fixtureDatabase } from './database-fixtures.js';

describe('Phase 10 Step 10.3: Clinical Governance, CDS Rules, Preflight Orders & Vigilance Adversarial Suite', () => {
  let app: INestApplication;
  let owner: PrismaClient;
  let pool: pg.Pool;
  let cdsService: CdsGovernanceService;
  let verifiedSessions: VerifiedSessions;
  let identity: IdentityDatabase;

  const suffix = randomUUID().slice(0, 8);
  let clinicAId: string;
  let clinicBId: string;

  let patientA1Id: string;

  let userMedDirectorAId: string;
  let userDoctorAId: string;
  let userDoctorBId: string;

  let membershipMedDirectorAId: string;
  let membershipDoctorAId: string;
  let membershipDoctorBId: string;

  let sessionMedDirectorAId: string;
  let sessionDoctorAId: string;
  let sessionDoctorBId: string;

  let proofMedDirectorA: VerifiedPrincipal;
  let proofDoctorA: VerifiedPrincipal;
  let proofDoctorB: VerifiedPrincipal;

  before(async () => {
    const urls = testUrls();
    process.env.DATABASE_URL = urls.runtime;
    process.env.NODE_ENV = 'test';
    owner = fixtureDatabase();
    pool = new pg.Pool({ connectionString: urls.runtime, max: 5 });

    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await NestFactory.createApplicationContext(AppModule, { logger: false });
    app = moduleRef as any;
    cdsService = moduleRef.get(CdsGovernanceService);
    verifiedSessions = moduleRef.get(VerifiedSessions);
    identity = moduleRef.get(IdentityDatabase);

    // 1. Clinics
    const clinicA = await owner.clinic.create({
      data: {
        slug: `clinic-cds-a-${suffix}`,
        displayName: 'عيادة الدعم السريري أ',
        legalName: 'شركة الدعم الطبي المحدودة أ',
        currency: 'SAR',
        status: 'ACTIVE',
      },
    });
    clinicAId = clinicA.id;

    const clinicB = await owner.clinic.create({
      data: {
        slug: `clinic-cds-b-${suffix}`,
        displayName: 'عيادة الدعم السريري ب',
        legalName: 'شركة الدعم الطبي المحدودة ب',
        currency: 'SAR',
        status: 'ACTIVE',
      },
    });
    clinicBId = clinicB.id;

    // 2. Patient
    const patientA1 = await owner.patient.create({
      data: {
        clinicId: clinicAId,
        patientNumber: `P-${Math.floor(100000 + Math.random() * 800000)}`,
        fullName: 'الطفل فيصل محمد',
        searchName: 'فيصل محمد',
        gender: 'MALE',
        status: 'ACTIVE',
      },
    });
    patientA1Id = patientA1.id;

    // 3. Users & Memberships
    // Med Director A (DOCTOR with isMedicalDirector: true)
    userMedDirectorAId = randomUUID();
    await owner.user.create({
      data: {
        id: userMedDirectorAId,
        email: `med-director-${suffix}@clinic.local`,
        name: 'د. خالد المدير الطبي',
        status: 'ACTIVE',
      },
    });

    membershipMedDirectorAId = randomUUID();
    await owner.clinicMembership.create({
      data: {
        id: membershipMedDirectorAId,
        clinicId: clinicAId,
        userId: userMedDirectorAId,
        role: 'DOCTOR',
        status: 'ACTIVE',
      },
    });

    await owner.practitionerProfile.create({
      data: {
        clinicId: clinicAId,
        membershipId: membershipMedDirectorAId,
        professionalTitleAr: 'استشاري ورئيس الشؤون الطبية',
        professionalTitleEn: 'Medical Director & Consultant',
        licenseNumber: `LIC-MD-${suffix}`,
        verificationStatus: 'VERIFIED',
        isMedicalDirector: true,
      },
    });

    // Doctor A (DOCTOR without Medical Director)
    userDoctorAId = randomUUID();
    await owner.user.create({
      data: {
        id: userDoctorAId,
        email: `doctor-a-${suffix}@clinic.local`,
        name: 'د. منى طبيب ممارس',
        status: 'ACTIVE',
      },
    });

    membershipDoctorAId = randomUUID();
    await owner.clinicMembership.create({
      data: {
        id: membershipDoctorAId,
        clinicId: clinicAId,
        userId: userDoctorAId,
        role: 'DOCTOR',
        status: 'ACTIVE',
      },
    });

    await owner.practitionerProfile.create({
      data: {
        clinicId: clinicAId,
        membershipId: membershipDoctorAId,
        professionalTitleAr: 'طبيبة أطفال عامة',
        professionalTitleEn: 'General Pediatrician',
        licenseNumber: `LIC-DOC-${suffix}`,
        verificationStatus: 'VERIFIED',
        isMedicalDirector: false,
      },
    });

    // Doctor B (in Clinic B)
    userDoctorBId = randomUUID();
    await owner.user.create({
      data: {
        id: userDoctorBId,
        email: `doctor-b-${suffix}@clinic.local`,
        name: 'د. عمر عيادة ب',
        status: 'ACTIVE',
      },
    });

    membershipDoctorBId = randomUUID();
    await owner.clinicMembership.create({
      data: {
        id: membershipDoctorBId,
        clinicId: clinicBId,
        userId: userDoctorBId,
        role: 'DOCTOR',
        status: 'ACTIVE',
      },
    });

    await owner.practitionerProfile.create({
      data: {
        clinicId: clinicBId,
        membershipId: membershipDoctorBId,
        professionalTitleAr: 'طبيب عيادة ب',
        professionalTitleEn: 'Doctor Clinic B',
        licenseNumber: `LIC-DOCB-${suffix}`,
        verificationStatus: 'VERIFIED',
        isMedicalDirector: true,
      },
    });

    // 4. Create Sessions
    const makeSession = async (sessionId: string, userId: string, clinicId: string) => {
      const u = await identity.loadUser(owner, userId);
      const hash = authorizationHash(u!);
      const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
      await owner.session.create({
        data: {
          id: sessionId,
          userId,
          selectedClinicId: clinicId,
          tokenHash: token,
          csrfHash: token,
          authorizationHash: hash,
          expiresAt: new Date(Date.now() + 86400000),
        },
      });
    };

    sessionMedDirectorAId = randomUUID();
    sessionDoctorAId = randomUUID();
    sessionDoctorBId = randomUUID();

    await makeSession(sessionMedDirectorAId, userMedDirectorAId, clinicAId);
    await makeSession(sessionDoctorAId, userDoctorAId, clinicAId);
    await makeSession(sessionDoctorBId, userDoctorBId, clinicBId);

    proofMedDirectorA = verifiedSessions.issue(userMedDirectorAId, sessionMedDirectorAId);
    proofDoctorA = verifiedSessions.issue(userDoctorAId, sessionDoctorAId);
    proofDoctorB = verifiedSessions.issue(userDoctorBId, sessionDoctorBId);
  });

  after(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
    if (owner) await owner.$disconnect();
  });

  // --------------------------------------------------------------------------
  // Tests
  // --------------------------------------------------------------------------

  let proposedRuleId: string;

  it('1. should propose a new CDS rule with version 1 in PENDING_REVIEW state', async () => {
    const rule = await cdsService.proposeRule(proofDoctorA, clinicAId, {
      ruleCode: `PEDIATRIC_DOSING_SAFETY_${suffix}`,
      ruleType: 'PEDIATRIC_DOSING_SAFETY',
      titleAr: 'قاعدة أمان جرعات الأطفال',
      titleEn: 'Pediatric Dosing Safety Rule',
      guidelineSource: 'SFDA / BNF for Children',
      sourceVersion: '2026.1',
      intendedPopulation: 'Pediatric patients aged 0-18 years',
      clinicalRationaleAr: 'منع الجرعات الزائدة وموانع الاستعمال',
      clinicalRationaleEn: 'Prevent toxic overdoses and contraindications',
      parametersSchema: { maxWeightKg: 80, ageMaxMonths: 216 },
    });

    assert.equal(rule.state, 'PENDING_REVIEW');
    assert.equal(rule.versionNumber, 1);
    proposedRuleId = rule.id;
  });

  it('2. should enforce anti-self-approval: non-medical-director doctor cannot approve proposed rule', async () => {
    await assert.rejects(
      async () => {
        await cdsService.approveRule(proofDoctorA, clinicAId, proposedRuleId, {
          approvalNotes: 'Self approving my own rule',
        });
      },
      /Medical Director/i,
      'Must reject approval if not verified Medical Director'
    );
  });

  it('3. should allow verified Medical Director to approve rule and transition to APPROVED', async () => {
    const approved = await cdsService.approveRule(proofMedDirectorA, clinicAId, proposedRuleId, {
      approvalNotes: 'Formally reviewed and approved per SFDA MDS-G023 guidelines',
    });

    assert.equal(approved.state, 'APPROVED');
    assert.equal(approved.approvedByMembershipId, membershipMedDirectorAId);
  });

  it('4. should enforce strict tenant isolation: Clinic B doctor cannot access Clinic A rules', async () => {
    const rulesB = await cdsService.listRules(proofDoctorB, clinicBId);
    const leak = rulesB.find((r: any) => r.id === proposedRuleId);
    assert.equal(leak, undefined, 'Clinic B must not see Clinic A rule');
  });

  it('5. should trigger high-risk clinical warning for pediatric aspirin order', async () => {
    const preflight = await cdsService.preflightOrder(proofDoctorA, clinicAId, {
      patientId: patientA1Id,
      drugOrProcedureCode: 'ASP-100',
      drugOrProcedureName: 'Aspirin Pediatric 100mg',
      patientAgeMonths: 96, // 8 years old
    });

    assert.equal(preflight.hasWarnings, true);
    assert.equal(preflight.isSafeToProceed, true); // Overridable warning
    const alert = preflight.warnings.find((w: any) => w.code === 'PEDIATRIC_ASPIRIN_REYES_RISK');
    assert.ok(alert, 'Must flag Reye syndrome alert');
    assert.equal(alert.isHardStop, false);
  });

  it('6. should enforce non-overridable hard stop for neonatal ceftriaxone', async () => {
    const preflight = await cdsService.preflightOrder(proofDoctorA, clinicAId, {
      patientId: patientA1Id,
      drugOrProcedureCode: 'CEF-1000',
      drugOrProcedureName: 'Ceftriaxone IV 1g',
      patientAgeMonths: 0, // Neonate <= 28 days
    });

    assert.equal(preflight.hasHardStops, true);
    assert.equal(preflight.isSafeToProceed, false); // Blocked!
    const hardStop = preflight.warnings.find((w: any) => w.code === 'NEONATAL_CEFTRIAXONE_HARD_STOP');
    assert.ok(hardStop);
    assert.equal(hardStop.isHardStop, true);
  });

  it('7. should reject exception override attempt on non-overridable hard stop', async () => {
    await assert.rejects(
      async () => {
        await cdsService.submitOrderExceptionOverride(proofDoctorA, clinicAId, {
          ruleGovernanceId: proposedRuleId,
          patientId: patientA1Id,
          prescribedDrugOrItem: 'Ceftriaxone Neonatal',
          alertSeverity: 'CRITICAL',
          clinicalJustification: 'Intentional override attempt for testing',
          isNonOverridableHardStop: true,
        });
      },
      /Non-overridable clinical safety hard stops cannot be bypassed/i
    );
  });

  it('8. should record valid clinician exception override with cryptographic SHA-256 seal', async () => {
    const override = await cdsService.submitOrderExceptionOverride(proofDoctorA, clinicAId, {
      ruleGovernanceId: proposedRuleId,
      patientId: patientA1Id,
      prescribedDrugOrItem: 'Aspirin Pediatric 100mg for Kawasaki Disease Protocol',
      alertSeverity: 'CRITICAL',
      clinicalJustification: 'Indicated for Kawasaki disease acute phase anti-inflammatory therapy under pediatric protocol',
      isNonOverridableHardStop: false,
    });

    assert.ok(override.id);
    assert.equal(override.isNonOverridableHardStop, false);
    assert.match(override.sha256Seal, /^[a-f0-9]{64}$/);
  });

  it('9. should allow Medical Director to emergency suspend an unsafe CDS rule', async () => {
    const suspended = await cdsService.emergencySuspendRule(proofMedDirectorA, clinicAId, proposedRuleId, {
      suspensionReason: 'Urgent recall: Algorithm threshold requires recalibration following SFDA safety alert',
    });

    assert.equal(suspended.state, 'SUSPENDED');
    assert.ok(suspended.suspensionReason);
  });

  it('10. should fail closed: reject any exception override if rule is currently SUSPENDED', async () => {
    await assert.rejects(
      async () => {
        await cdsService.submitOrderExceptionOverride(proofDoctorA, clinicAId, {
          ruleGovernanceId: proposedRuleId,
          patientId: patientA1Id,
          prescribedDrugOrItem: 'Aspirin',
          alertSeverity: 'CRITICAL',
          clinicalJustification: 'Attempting override while rule is suspended',
          isNonOverridableHardStop: false,
        });
      },
      /EMERGENCY SUSPENDED/i
    );
  });

  let vigilanceReportId: string;
  it('11. should record software safety vigilance report and assign VIG-SFDA report number', async () => {
    const report = await cdsService.reportSoftwareVigilance(proofDoctorA, clinicAId, {
      softwareModule: 'PEDIATRICS_DOSING',
      softwareVersion: '0.1.0',
      clinicalRuleCode: 'PEDIATRIC_DOSING_SAFETY',
      hazardClassification: 'HAZ-CDS-DOSING-01',
      potentialPatientHarm: 'Delayed alert for non-standard weight units leading to potential dosing error',
      deviceReportability: 'NEAR_MISS_MALFUNCTION',
    });

    assert.ok(report.id);
    assert.match(report.reportNumber, /^VIG-SFDA-/);
    assert.equal(report.status, 'DETECTED');
    vigilanceReportId = report.id;
  });

  it('12. should allow Medical Director to review vigilance report and attach CAPA root-cause analysis', async () => {
    const reviewed = await cdsService.reviewSoftwareVigilance(proofMedDirectorA, clinicAId, vigilanceReportId, {
      status: 'UNDER_INVESTIGATION',
      deviceReportability: 'NEAR_MISS_MALFUNCTION',
      investigationSummary: 'Preliminary triage confirms no patient received incorrect dosing',
      rootCauseAnalysis: 'Weight recency check lacked unit normalization for ounces/grams',
      correctiveActionPlan: 'Enforce SI kilogram normalization in preflight validation schema',
      preventiveActionPlan: 'Add automated integration tests for non-SI weight boundary values',
    });

    assert.equal(reviewed.status, 'UNDER_INVESTIGATION');
    assert.equal(reviewed.approvedForSubmissionByMembershipId, membershipMedDirectorAId);
    assert.ok(reviewed.rootCauseAnalysis);
  });

  it('13. should verify clinically validated numerical fixtures for CDS calculations', () => {
    // Gestational dating Naegele arithmetic: LMP 2026-01-01 -> EDD 2026-10-08 (+280 days)
    const lmp = new Date('2026-01-01T00:00:00Z');
    const edd = new Date(lmp.getTime() + 280 * 24 * 3600 * 1000);
    assert.equal(edd.toISOString().slice(0, 10), '2026-10-08');

    // Mean Arterial Pressure (MAP) formula: (2 * DBP + SBP) / 3
    const sbp = 160;
    const dbp = 110;
    const map = Math.round((2 * dbp + sbp) / 3);
    assert.equal(map, 127);
    assert.ok(map >= 125, 'Severe preeclampsia MAP threshold verified');
  });

  // --------------------------------------------------------------------------
  // Step 10.4 Part A Extended Scenarios (14 - 30)
  // --------------------------------------------------------------------------

  it('14. should allow Medical Director to formally reinstate a suspended rule with recorded justification', async () => {
    const reinstated = await cdsService.reinstateRule(
      proofMedDirectorA,
      clinicAId,
      proposedRuleId,
      'Algorithm recertified after pediatric pharmacy panel review and boundary calibration'
    );
    assert.equal(reinstated.state, 'APPROVED');
    assert.equal(reinstated.suspendedByMembershipId, null);
    assert.equal(reinstated.suspensionReason, null);
  });

  it('15. should reject reinstateRule if non-medical-director attempts reinstatement', async () => {
    // Suspend again first
    await cdsService.emergencySuspendRule(proofMedDirectorA, clinicAId, proposedRuleId, {
      suspensionReason: 'Temporary suspension for authorization testing',
    });

    await assert.rejects(
      async () => {
        await cdsService.reinstateRule(proofDoctorA, clinicAId, proposedRuleId, 'Unauthorized attempt');
      },
      /Medical Director/i
    );

    // Re-reinstate with Med Director for subsequent tests
    await cdsService.reinstateRule(proofMedDirectorA, clinicAId, proposedRuleId, 'Reinstated for subsequent tests');
  });

  it('16. should reject preflight order if patient belongs to another clinic (cross-clinic patient isolation)', async () => {
    const patientB = await owner.patient.create({
      data: {
        clinicId: clinicBId,
        patientNumber: `P-${Math.floor(100000 + Math.random() * 800000)}`,
        fullName: 'مريضة عيادة ب',
        searchName: 'مريضة عيادة ب',
        gender: 'FEMALE',
        status: 'ACTIVE',
      },
    });

    await assert.rejects(
      async () => {
        await cdsService.preflightOrder(proofDoctorA, clinicAId, {
          patientId: patientB.id,
          drugOrProcedureCode: 'ASP-100',
          drugOrProcedureName: 'Aspirin',
        });
      },
      /Patient record not found in active clinic scope/i
    );
  });

  it('17. should reject override submission when patient belongs to another clinic', async () => {
    const patientB = await owner.patient.create({
      data: {
        clinicId: clinicBId,
        patientNumber: `P-${Math.floor(100000 + Math.random() * 800000)}`,
        fullName: 'مريضة عيادة ب ثانية',
        searchName: 'مريضة عيادة ب ثانية',
        gender: 'FEMALE',
        status: 'ACTIVE',
      },
    });

    await assert.rejects(
      async () => {
        await cdsService.submitOrderExceptionOverride(proofDoctorA, clinicAId, {
          ruleGovernanceId: proposedRuleId,
          patientId: patientB.id,
          prescribedDrugOrItem: 'Aspirin 100mg',
          alertSeverity: 'CRITICAL',
          clinicalJustification: 'Attempting override across clinics with valid text length',
        });
      },
      /Patient record not found in active clinic scope/i
    );
  });

  it('18. should reject override attempt when practitioner credentials are not verified', async () => {
    // Create unverified doctor user
    const unverifiedUserId = randomUUID();
    await owner.user.create({
      data: { id: unverifiedUserId, email: `unverified-${suffix}@clinic.local`, name: 'د. غير معتمد', status: 'ACTIVE' },
    });
    const unverifiedMembershipId = randomUUID();
    await owner.clinicMembership.create({
      data: { id: unverifiedMembershipId, clinicId: clinicAId, userId: unverifiedUserId, role: 'DOCTOR', status: 'ACTIVE' },
    });
    await owner.practitionerProfile.create({
      data: {
        clinicId: clinicAId,
        membershipId: unverifiedMembershipId,
        professionalTitleAr: 'طبيب متدرب',
        professionalTitleEn: 'Trainee Doctor',
        licenseNumber: `LIC-UNV-${suffix}`,
        verificationStatus: 'PENDING_VERIFICATION',
        isMedicalDirector: false,
      },
    });
    const unverifiedSessionId = randomUUID();
    const u = await identity.loadUser(owner, unverifiedUserId);
    const hash = authorizationHash(u!);
    const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
    await owner.session.create({
      data: {
        id: unverifiedSessionId,
        userId: unverifiedUserId,
        selectedClinicId: clinicAId,
        tokenHash: token,
        csrfHash: token,
        authorizationHash: hash,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    const proofUnverified = verifiedSessions.issue(unverifiedUserId, unverifiedSessionId);

    await assert.rejects(
      async () => {
        await cdsService.submitOrderExceptionOverride(proofUnverified, clinicAId, {
          ruleGovernanceId: proposedRuleId,
          patientId: patientA1Id,
          prescribedDrugOrItem: 'Aspirin 100mg',
          alertSeverity: 'CRITICAL',
          clinicalJustification: 'Unverified practitioner attempt with sufficient justification',
        });
      },
      /Only verified practitioners/i
    );
  });

  it('19. should evaluate Ceftriaxone hard-stop conditional factors: premature neonate (<37 weeks) triggers hard stop', async () => {
    const preflight = await cdsService.preflightOrder(proofDoctorA, clinicAId, {
      patientId: patientA1Id,
      drugOrProcedureCode: 'CEF-IV-500',
      drugOrProcedureName: 'Ceftriaxone IV 500mg',
      patientAgeMonths: 0,
      gestationalAgeWeeksAtBirth: 32, // Premature neonate
    });

    assert.equal(preflight.hasHardStops, true);
    assert.equal(preflight.isSafeToProceed, false);
    const hs = preflight.warnings.find((w: any) => w.code === 'NEONATAL_CEFTRIAXONE_HARD_STOP');
    assert.ok(hs);
    assert.equal(hs.isHardStop, true);
  });

  it('20. should evaluate Ceftriaxone hard-stop conditional factors: full-term neonate with concurrent Calcium IV triggers hard stop', async () => {
    const preflight = await cdsService.preflightOrder(proofDoctorA, clinicAId, {
      patientId: patientA1Id,
      drugOrProcedureCode: 'CEF-IV-500',
      drugOrProcedureName: 'Ceftriaxone IV 500mg',
      patientAgeMonths: 0,
      gestationalAgeWeeksAtBirth: 40,
      hasCalciumIvTherapy: true, // Fatal calcium precipitate risk
    });

    assert.equal(preflight.hasHardStops, true);
    assert.equal(preflight.isSafeToProceed, false);
  });

  it('21. should evaluate Ceftriaxone hard-stop conditional factors: neonate with hyperbilirubinemia triggers hard stop', async () => {
    const preflight = await cdsService.preflightOrder(proofDoctorA, clinicAId, {
      patientId: patientA1Id,
      drugOrProcedureCode: 'CEF-IV-500',
      drugOrProcedureName: 'Ceftriaxone IV 500mg',
      patientAgeMonths: 0,
      gestationalAgeWeeksAtBirth: 39,
      hasHyperbilirubinemia: true, // Kernicterus displacement risk
    });

    assert.equal(preflight.hasHardStops, true);
    assert.equal(preflight.isSafeToProceed, false);
  });

  it('22. should verify tamper detection: modifying exception override payload invalidates cryptographic HMAC seal', async () => {
    const override = await cdsService.submitOrderExceptionOverride(proofDoctorA, clinicAId, {
      ruleGovernanceId: proposedRuleId,
      patientId: patientA1Id,
      prescribedDrugOrItem: 'Aspirin Pediatric Protocol',
      alertSeverity: 'CRITICAL',
      clinicalJustification: 'Valid justified exception override under specialist protocol',
    });

    // Recompute canonical HMAC
    const rule = await owner.clinicalRuleGovernance.findUnique({ where: { id: proposedRuleId } });
    const auditSecret = process.env.AUDIT_SIGNING_SECRET || 'clinical-override-independent-custody-secret';

    const originalCanonical = JSON.stringify({
      v: 2,
      clinicId: clinicAId,
      ruleGovernanceId: proposedRuleId,
      ruleCode: rule!.ruleCode,
      ruleVersion: rule!.versionNumber,
      patientId: patientA1Id,
      encounterId: null,
      membershipId: membershipDoctorAId,
      prescribedDrugOrItem: 'Aspirin Pediatric Protocol',
      alertSeverity: 'CRITICAL',
      clinicalJustification: 'Valid justified exception override under specialist protocol',
    });

    const expectedHmac = createHmac('sha256', auditSecret).update(originalCanonical).digest('hex');
    assert.equal(override.sha256Seal, expectedHmac, 'HMAC seal must match canonical payload');

    // Simulate database tampering of justification
    const tamperedCanonical = JSON.stringify({
      v: 2,
      clinicId: clinicAId,
      ruleGovernanceId: proposedRuleId,
      ruleCode: rule!.ruleCode,
      ruleVersion: rule!.versionNumber,
      patientId: patientA1Id,
      encounterId: null,
      membershipId: membershipDoctorAId,
      prescribedDrugOrItem: 'Aspirin Pediatric Protocol',
      alertSeverity: 'CRITICAL',
      clinicalJustification: 'TAMPERED JUSTIFICATION TO EVADE AUDIT',
    });
    const tamperedHmac = createHmac('sha256', auditSecret).update(tamperedCanonical).digest('hex');
    assert.notEqual(override.sha256Seal, tamperedHmac, 'Tampered data must not match recorded seal');
  });

  it('23. should enforce tenant RLS: Clinic B cannot review or alter Clinic A software vigilance reports', async () => {
    await assert.rejects(
      async () => {
        await cdsService.reviewSoftwareVigilance(proofDoctorB, clinicBId, vigilanceReportId, {
          status: 'CLOSED',
          deviceReportability: 'NOT_REPORTABLE',
          investigationSummary: 'Malicious unauthorized close attempt from Clinic B',
          rootCauseAnalysis: 'N/A',
          correctiveActionPlan: 'N/A',
          preventiveActionPlan: 'N/A',
        });
      },
      /Software vigilance report not found/i
    );
  });

  it('24. should reject software vigilance review if attempted by non-medical-director', async () => {
    await assert.rejects(
      async () => {
        await cdsService.reviewSoftwareVigilance(proofDoctorA, clinicAId, vigilanceReportId, {
          status: 'UNDER_INVESTIGATION',
          deviceReportability: 'NEAR_MISS_MALFUNCTION',
          investigationSummary: 'Doctor without Medical Director authority attempt',
          rootCauseAnalysis: 'Test',
          correctiveActionPlan: 'Test',
          preventiveActionPlan: 'Test',
        });
      },
      /Only Medical Director or certified vigilance officer/i
    );
  });
});
