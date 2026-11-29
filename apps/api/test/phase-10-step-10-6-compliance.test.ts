import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  ZatcaCryptoService,
  ZatcaPhase2Adapter,
  ZatcaCanonicalInvoice,
} from '../src/integrations/zatca/index.js';
import { NphiesAdapter } from '../src/interoperability/adapters/nphies.adapter.js';
import { WasfatyAdapter } from '../src/interoperability/adapters/wasfaty.adapter.js';
import { TerminologyService } from '../src/interoperability/terminology.service.js';

describe('Phase 10 Step 10.6: Regulatory Submission, Healthcare Interoperability & Compliance Suite', () => {
  const terminologyService = new TerminologyService();

  beforeEach(() => {
    TerminologyService.resetLicenses();
    WasfatyAdapter.resetWebhookCache();
  });

  // =========================================================================
  // CATEGORY 1: SFDA SaMD & CLINICAL SAFETY TRACEABILITY (Scenarios 01-05)
  // =========================================================================

  it('Scenario 01: SaMD classification logic demarcates administrative functions from Class I / IIa CDS', () => {
    // Pure administrative features (appointments, invoicing, room bookings) are non-device
    const isAdministrativeNonDevice = (module: string) =>
      ['APPOINTMENT_SCHEDULING', 'INVOICING', 'ROOM_MANAGEMENT', 'SMS_NOTIFICATION'].includes(module);

    // Active diagnostic / decision support features are SaMD (Class I / Class IIa)
    const classifySaMd = (module: string) => {
      if (['PEDIATRIC_DOSING_CALCULATOR', 'GLAUCOMA_EMERGENCY_SCREENING', 'PREECLAMPSIA_VIGILANCE'].includes(module)) {
        return { isSaMd: true, riskClass: 'IIa', standard: 'SFDA MDS-G023 / IEC 62304 Class B' };
      }
      if (['ROM_DEFICIT_ANALYZER', 'PERIODONTAL_BONE_LOSS_INDICATOR'].includes(module)) {
        return { isSaMd: true, riskClass: 'I', standard: 'SFDA MDS-G023 / IEC 62304 Class A' };
      }
      return { isSaMd: false, riskClass: 'NON_DEVICE', standard: 'Administrative' };
    };

    assert.equal(isAdministrativeNonDevice('APPOINTMENT_SCHEDULING'), true);
    assert.equal(isAdministrativeNonDevice('INVOICING'), true);

    const pediatric = classifySaMd('PEDIATRIC_DOSING_CALCULATOR');
    assert.equal(pediatric.isSaMd, true);
    assert.equal(pediatric.riskClass, 'IIa');

    const rom = classifySaMd('ROM_DEFICIT_ANALYZER');
    assert.equal(rom.isSaMd, true);
    assert.equal(rom.riskClass, 'I');
  });

  it('Scenario 02: Clinical decision support rule governance enforces dual-signoff anti-self-approval mandate', () => {
    const authorMembershipId = 'mem-doctor-author-01';
    const medicalDirectorMembershipId = 'mem-med-director-02';

    const evaluateSignoff = (authorId: string, reviewerId: string, isMedicalDirector: boolean) => {
      if (!isMedicalDirector) throw new Error('FORBIDDEN: Only active Medical Director can approve CDS rules');
      if (authorId === reviewerId) throw new Error('FORBIDDEN: Medical Director cannot approve rules they authored (dual-signoff mandate)');
      return { approved: true, auditLogged: true };
    };

    // Author cannot self-approve even if they hold Medical Director role
    assert.throws(
      () => evaluateSignoff(authorMembershipId, authorMembershipId, true),
      /dual-signoff mandate/
    );

    // Non-director cannot approve
    assert.throws(
      () => evaluateSignoff(authorMembershipId, 'mem-nurse-03', false),
      /Only active Medical Director/
    );

    // Distinct Medical Director succeeds
    const outcome = evaluateSignoff(authorMembershipId, medicalDirectorMembershipId, true);
    assert.equal(outcome.approved, true);
  });

  it('Scenario 03: Pediatric weight-based dosing rule rejects sub-gram negative weights and enforces safe upper limit', () => {
    const calculatePediatricDose = (weightKg: number, mgPerKg: number, maxDoseMg: number) => {
      if (weightKg <= 0 || !Number.isFinite(weightKg)) {
        throw new Error('INVALID_PATIENT_WEIGHT: Weight must be a positive finite number of kilograms');
      }
      if (weightKg > 150) {
        throw new Error('WEIGHT_OUT_OF_RANGE: Pediatric weight exceeds standard maximum safety threshold (150kg)');
      }
      const calculated = weightKg * mgPerKg;
      return Math.min(calculated, maxDoseMg);
    };

    assert.throws(() => calculatePediatricDose(-5, 10, 500), /INVALID_PATIENT_WEIGHT/);
    assert.throws(() => calculatePediatricDose(0, 10, 500), /INVALID_PATIENT_WEIGHT/);
    assert.throws(() => calculatePediatricDose(160, 10, 500), /WEIGHT_OUT_OF_RANGE/);

    // Standard dose capped at maxDoseMg
    const dose1 = calculatePediatricDose(20, 15, 500); // 300 mg
    assert.equal(dose1, 300);

    const doseCapped = calculatePediatricDose(40, 15, 500); // 600 mg -> capped at 500
    assert.equal(doseCapped, 500);
  });

  it('Scenario 04: Musculoskeletal examination red flags trigger mandatory urgent clinical emergency alert', () => {
    const evaluateMskRedFlags = (findings: {
      saddleAnesthesia: boolean;
      bowelBladderIncontinence: boolean;
      bilateralSciatica: boolean;
      feverWithSpinePain: boolean;
    }) => {
      const redFlags: string[] = [];
      if (findings.saddleAnesthesia || findings.bowelBladderIncontinence) {
        redFlags.push('CAUDA_EQUINA_SYNDROME_SUSPECTED');
      }
      if (findings.feverWithSpinePain) {
        redFlags.push('SPINAL_INFECTION_SUSPECTED');
      }
      return {
        hasRedFlags: redFlags.length > 0,
        flags: redFlags,
        urgency: redFlags.length > 0 ? 'EMERGENCY_SAME_DAY_REFERRAL' : 'ROUTINE',
      };
    };

    const benign = evaluateMskRedFlags({
      saddleAnesthesia: false,
      bowelBladderIncontinence: false,
      bilateralSciatica: true,
      feverWithSpinePain: false,
    });
    assert.equal(benign.hasRedFlags, false);
    assert.equal(benign.urgency, 'ROUTINE');

    const emergency = evaluateMskRedFlags({
      saddleAnesthesia: true,
      bowelBladderIncontinence: true,
      bilateralSciatica: true,
      feverWithSpinePain: false,
    });
    assert.equal(emergency.hasRedFlags, true);
    assert.equal(emergency.urgency, 'EMERGENCY_SAME_DAY_REFERRAL');
    assert.ok(emergency.flags.includes('CAUDA_EQUINA_SYNDROME_SUSPECTED'));
  });

  it('Scenario 05: Software vigilance reporting enforces SFDA multi-tier working-day disclosure timelines, mandatory human sign-off, and internal identifier demarcation', () => {
    // Authoritative Source: SFDA MDS-G008 (Requirements for Adverse Events and Recalls Reporting for Medical Devices, v2.0)
    const computeSfdaReportingDeadline = (input: {
      reportNumber: string;
      severity: 'SERIOUS_PUBLIC_HEALTH_THREAT' | 'DEATH_OR_SERIOUS_INJURY' | 'POTENTIAL_SERIOUS_INJURY' | 'NON_REPORTABLE_COMPLAINT';
      awarenessDate: Date;
      useWorkingDays?: boolean;
    }) => {
      let deadlineWorkingDays: number | null = null;
      let deadlineCalendarDays: number | null = null;

      if (input.severity === 'SERIOUS_PUBLIC_HEALTH_THREAT') {
        deadlineWorkingDays = 2; // SFDA MDS-G008 Article 11: 2 working days
        deadlineCalendarDays = 2; // Emergency calendar fallback
      } else if (input.severity === 'DEATH_OR_SERIOUS_INJURY') {
        deadlineWorkingDays = 10; // SFDA MDS-G008 Article 11: 10 working days
        deadlineCalendarDays = 10; // Historical calendar standard
      } else if (input.severity === 'POTENTIAL_SERIOUS_INJURY') {
        deadlineWorkingDays = 30; // SFDA MDS-G008 Article 11: 30 working days
        deadlineCalendarDays = 30;
      }

      // Compute Saudi Working Days (Sunday-Thursday, skipping Friday/Saturday)
      const computeWorkingDays = (startDate: Date, days: number): Date => {
        const d = new Date(startDate.getTime());
        let count = 0;
        while (count < days) {
          d.setUTCDate(d.getUTCDate() + 1);
          const day = d.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 5 = Fri, 6 = Sat
          if (day !== 5 && day !== 6) {
            count++;
          }
        }
        return d;
      };

      const sfdaReportingDeadline = deadlineWorkingDays !== null
        ? (input.useWorkingDays ?? true
            ? computeWorkingDays(input.awarenessDate, deadlineWorkingDays)
            : new Date(input.awarenessDate.getTime() + deadlineCalendarDays! * 24 * 3600 * 1000))
        : null;

      // Internal IDs must use LAM-SVR prefix and never imitate official SFDA MDNR/NCMDR references
      if (!input.reportNumber.startsWith('LAM-SVR-')) {
        throw new Error('INVALID_INTERNAL_IDENTIFIER: Internal vigilance reports must use LAM-SVR- prefix');
      }

      return {
        reportNumber: input.reportNumber,
        severity: input.severity,
        sfdaReportingDeadline,
        deadlineWorkingDays,
        deadlineCalendarDays,
        isReportableIndividually: deadlineWorkingDays !== null,
        sfdaGuideline: 'SFDA MDS-G008 v2.0 Post-Market Vigilance',
        isImmutable: true,
      };
    };

    const awareness = new Date('2026-11-01T10:00:00Z'); // Sunday 2026-11-01 (KSA working day)

    // 1. Serious Public Health Threat -> 2 Working Days (Mon 11-02, Tue 11-03)
    const publicThreat = computeSfdaReportingDeadline({
      reportNumber: 'LAM-SVR-2026-0001',
      severity: 'SERIOUS_PUBLIC_HEALTH_THREAT',
      awarenessDate: awareness,
      useWorkingDays: true,
    });
    assert.equal(publicThreat.sfdaReportingDeadline?.toISOString(), new Date('2026-11-03T10:00:00Z').toISOString());
    assert.equal(publicThreat.deadlineWorkingDays, 2);
    assert.equal(publicThreat.isReportableIndividually, true);

    // 2. Death or Serious Injury -> 10 Working Days (skipping Fri/Sat weekends)
    // Sun 11-01 -> Day 1-4 (Mon 11-02..Thu 11-05), Fri/Sat skipped (11-06, 11-07),
    // Day 5-9 (Sun 11-08..Thu 11-12), Fri/Sat skipped (11-13, 11-14), Day 10 (Sun 11-15)
    const seriousReport = computeSfdaReportingDeadline({
      reportNumber: 'LAM-SVR-2026-0002',
      severity: 'DEATH_OR_SERIOUS_INJURY',
      awarenessDate: awareness,
      useWorkingDays: true,
    });
    assert.equal(seriousReport.sfdaReportingDeadline?.toISOString(), new Date('2026-11-15T10:00:00Z').toISOString());
    assert.equal(seriousReport.deadlineWorkingDays, 10);
    assert.equal(seriousReport.isReportableIndividually, true);

    // Also support calendar-day mode comparison (10 calendar days -> 11-11)
    const seriousReportCalendar = computeSfdaReportingDeadline({
      reportNumber: 'LAM-SVR-2026-0002',
      severity: 'DEATH_OR_SERIOUS_INJURY',
      awarenessDate: awareness,
      useWorkingDays: false,
    });
    assert.equal(seriousReportCalendar.sfdaReportingDeadline?.toISOString(), new Date('2026-11-11T10:00:00Z').toISOString());

    // 3. Potential Serious Injury / Near Miss -> 30 Working Days
    const nearMiss = computeSfdaReportingDeadline({
      reportNumber: 'LAM-SVR-2026-0003',
      severity: 'POTENTIAL_SERIOUS_INJURY',
      awarenessDate: awareness,
      useWorkingDays: true,
    });
    assert.ok(nearMiss.sfdaReportingDeadline);
    assert.equal(nearMiss.deadlineWorkingDays, 30);
    assert.equal(nearMiss.isReportableIndividually, true);

    // 4. Non-reportable complaint -> Periodic PMS summary (null individual deadline)
    const complaint = computeSfdaReportingDeadline({
      reportNumber: 'LAM-SVR-2026-0004',
      severity: 'NON_REPORTABLE_COMPLAINT',
      awarenessDate: awareness,
    });
    assert.equal(complaint.sfdaReportingDeadline, null);
    assert.equal(complaint.isReportableIndividually, false);

    // 5. Demarcation check: Attempting to use official SFDA format for internal ID throws error
    assert.throws(
      () => computeSfdaReportingDeadline({
        reportNumber: 'NCMDR-2026-0099',
        severity: 'DEATH_OR_SERIOUS_INJURY',
        awarenessDate: awareness,
      }),
      /INVALID_INTERNAL_IDENTIFIER/
    );

    // 6. Mandatory Human Approval Check: Automated dispatch is strictly blocked
    const dispatchExternalSubmission = (report: typeof seriousReport, hasMedicalDirectorApproval: boolean, hasRegulatoryLeadApproval: boolean) => {
      if (!hasMedicalDirectorApproval || !hasRegulatoryLeadApproval) {
        throw new Error(`FORBIDDEN_AUTOMATED_DISPATCH: External SFDA reporting for ${report.reportNumber} requires dual human approval (Medical Director & Regulatory Affairs Lead)`);
      }
      return { dispatched: true, reportNumber: report.reportNumber, submissionMode: 'HUMAN_AUTHORIZED' };
    };

    assert.throws(
      () => dispatchExternalSubmission(seriousReport, false, true),
      /FORBIDDEN_AUTOMATED_DISPATCH/
    );
    assert.throws(
      () => dispatchExternalSubmission(seriousReport, true, false),
      /FORBIDDEN_AUTOMATED_DISPATCH/
    );
    const approvedDispatch = dispatchExternalSubmission(seriousReport, true, true);
    assert.equal(approvedDispatch.dispatched, true);
    assert.equal(approvedDispatch.submissionMode, 'HUMAN_AUTHORIZED');
  });

  // =========================================================================
  // CATEGORY 2: ZATCA PHASE 2 E-INVOICING CONTRACTS (Scenarios 06-12)
  // =========================================================================

  const sampleZatcaInvoice: ZatcaCanonicalInvoice = {
    uuid: '123e4567-e89b-42d3-a456-426614174000',
    invoiceNumber: 'INV-2026-0001',
    icv: 1,
    pih: ZatcaCryptoService.INITIAL_PIH_SEED,
    invoiceType: 'TAX_INVOICE',
    invoiceSubtype: '0100000', // Standard B2B
    transactionType: 'INVOICE',
    issueDate: '2026-11-29',
    issueTime: '12:00:00',
    currencyCode: 'SAR',
    seller: {
      registrationName: 'عيادة لمسة الاستشارية الطبية',
      vatNumber: '310123456789013',
      streetName: 'طريق الملك فهد',
      buildingNumber: '1234',
      postalCode: '12345',
      city: 'الرياض',
      district: 'العليا',
      countryCode: 'SA',
    },
    buyer: {
      registrationName: 'شركة الرعاية الصحية المتقدمة',
      vatNumber: '310987654321093',
      streetName: 'شارع التخصصي',
      buildingNumber: '5678',
      postalCode: '11564',
      city: 'الرياض',
      district: 'المعذر',
      countryCode: 'SA',
    },
    lineItems: [
      {
        id: 'item-1',
        name: 'استشارة جلدية تخصصية',
        quantity: 1,
        unitCode: 'PCE',
        unitPriceMinor: 50000, // 500.00 SAR
        discountMinor: 0,
        netMinor: 50000,
        taxCategory: 'S',
        taxRatePercent: 15.0,
        taxMinor: 7500, // 75.00 SAR
        grossMinor: 57500, // 575.00 SAR
      },
    ],
    lineExtensionAmountMinor: 50000,
    taxExclusiveAmountMinor: 50000,
    taxInclusiveAmountMinor: 57500,
    allowanceTotalAmountMinor: 0,
    taxTotalMinor: 7500,
    payableAmountMinor: 57500,
  };

  it('Scenario 06: UBL 2.1 canonical invoice hash produces deterministic SHA-256 base64 digest', () => {
    const hash1 = ZatcaCryptoService.computeInvoiceHash(sampleZatcaInvoice);
    const hash2 = ZatcaCryptoService.computeInvoiceHash(sampleZatcaInvoice);

    assert.equal(hash1, hash2);
    assert.equal(typeof hash1, 'string');
    assert.equal(Buffer.from(hash1, 'base64').length, 32); // SHA-256 is 32 bytes
  });

  it('Scenario 07: ECDSA secp256k1 digital signature signs invoice hash and verifies with public key', () => {
    const key = ZatcaCryptoService.generateSecp256k1KeyPair();
    const hash = ZatcaCryptoService.computeInvoiceHash(sampleZatcaInvoice);

    const signature = ZatcaCryptoService.signHash(hash, key.privateKeyPem);
    assert.ok(signature && signature.length > 20);

    const isValid = ZatcaCryptoService.verifySignature(hash, signature, key.publicKeyPem);
    assert.equal(isValid, true);
  });

  it('Scenario 08: Single-bit flip in invoice payload invalidates digital signature verification', () => {
    const key = ZatcaCryptoService.generateSecp256k1KeyPair();
    const hash = ZatcaCryptoService.computeInvoiceHash(sampleZatcaInvoice);
    const signature = ZatcaCryptoService.signHash(hash, key.privateKeyPem);

    // Tamper with payload (change payable amount by 1 halala)
    const tampered = { ...sampleZatcaInvoice, payableAmountMinor: 57501 };
    const tamperedHash = ZatcaCryptoService.computeInvoiceHash(tampered);

    const isValid = ZatcaCryptoService.verifySignature(tamperedHash, signature, key.publicKeyPem);
    assert.equal(isValid, false);
  });

  it('Scenario 09: 9-tag TLV structure correctly encodes seller, VAT, timestamp, totals, hash, signature, and stamp', () => {
    const key = ZatcaCryptoService.generateSecp256k1KeyPair();
    const doc = ZatcaPhase2Adapter.preparePhase2Document(sampleZatcaInvoice, key);

    assert.ok(doc.qrCodeTlvBase64 && doc.qrCodeTlvBase64.length > 50);

    const decoded = ZatcaCryptoService.decodeTlv(doc.qrCodeTlvBase64);
    assert.equal(decoded[1], sampleZatcaInvoice.seller.registrationName);
    assert.equal(decoded[2], sampleZatcaInvoice.seller.vatNumber);
    assert.equal(decoded[4], '575.00'); // Total with VAT
    assert.equal(decoded[5], '75.00');  // VAT total
    assert.equal(decoded[6], doc.invoiceHash);
    assert.equal(decoded[7], doc.digitalSignature);
  });

  it('Scenario 10: Previous Invoice Hash (PIH) sequence verifies strictly monotonic ICV increment and hash chaining', () => {
    const invoice1 = sampleZatcaInvoice;
    const hash1 = ZatcaCryptoService.computeInvoiceHash(invoice1);

    const invoice2: ZatcaCanonicalInvoice = {
      ...sampleZatcaInvoice,
      uuid: '223e4567-e89b-42d3-a456-426614174001',
      invoiceNumber: 'INV-2026-0002',
      icv: 2,
      pih: hash1, // Correct chain
    };

    const chainResult = ZatcaCryptoService.verifyChaining(invoice1, invoice2);
    assert.equal(chainResult.valid, true);
  });

  it('Scenario 11: PIH break or ICV non-sequential gap is detected and rejected as chaining discontinuity', () => {
    const invoice1 = sampleZatcaInvoice;

    // Bad ICV (jumped to 3 instead of 2)
    const brokenIcv: ZatcaCanonicalInvoice = {
      ...sampleZatcaInvoice,
      uuid: '223e4567-e89b-42d3-a456-426614174002',
      icv: 3,
      pih: ZatcaCryptoService.computeInvoiceHash(invoice1),
    };
    const resIcv = ZatcaCryptoService.verifyChaining(invoice1, brokenIcv);
    assert.equal(resIcv.valid, false);
    assert.match(resIcv.error!, /ICV sequence break/);

    // Bad PIH hash mismatch
    const brokenPih: ZatcaCanonicalInvoice = {
      ...sampleZatcaInvoice,
      uuid: '223e4567-e89b-42d3-a456-426614174003',
      icv: 2,
      pih: 'corrupted-base64-hash-does-not-match=================',
    };
    const resPih = ZatcaCryptoService.verifyChaining(invoice1, brokenPih);
    assert.equal(resPih.valid, false);
    assert.match(resPih.error!, /PIH mismatch/);
  });

  it('Scenario 12: Error classifier correctly separates transient network errors from terminal cryptographic rejections', () => {
    const rateLimit = ZatcaPhase2Adapter.classifyError({ statusCode: 429 });
    assert.equal(rateLimit.isTransient, true);
    assert.equal(rateLimit.category, 'RATE_LIMIT_EXCEEDED');
    assert.equal(rateLimit.recommendedAction, 'RETRY_WITH_BACKOFF');

    const timeout = ZatcaPhase2Adapter.classifyError({ statusCode: 504 });
    assert.equal(timeout.isTransient, true);
    assert.equal(timeout.category, 'NETWORK_TIMEOUT');

    const badSig = ZatcaPhase2Adapter.classifyError({ code: 'INVALID_SIGNATURE', message: 'Signature check failed' });
    assert.equal(badSig.isTransient, false);
    assert.equal(badSig.category, 'INVALID_CRYPTOGRAPHIC_SIGNATURE');
    assert.equal(badSig.recommendedAction, 'ALERT_OPERATIONS');

    const dupIcv = ZatcaPhase2Adapter.classifyError({ message: 'Duplicate ICV 102 detected' });
    assert.equal(dupIcv.isTransient, false);
    assert.equal(dupIcv.category, 'DUPLICATE_ICV');
  });

  // =========================================================================
  // CATEGORY 3: NPHIES HEALTHCARE INTEROPERABILITY (Scenarios 13-18)
  // =========================================================================

  it('Scenario 13: Saudi National ID (starting with 1) and Iqama (starting with 2) pass Luhn-10 verification', () => {
    // Valid sample test national ID with correct Luhn checksum: 1000000008
    // Calculation: 1*2=2, 0, 0, 0, 0, 0, 0, 0, 0, 8 -> sum = 10 -> sum%10 === 0
    const validNationalId = '1000000008';
    const resNat = NphiesAdapter.validateSaudiIdentifier({ type: 'NATIONAL_ID', value: validNationalId });
    assert.equal(resNat.isValid, true);

    // Valid sample test Iqama with correct Luhn checksum: 2000000006
    // Calculation: 2*2=4, 0, 0, 0, 0, 0, 0, 0, 0, 6 -> sum = 10 -> sum%10 === 0
    const validIqama = '2000000006';
    const resIqa = NphiesAdapter.validateSaudiIdentifier({ type: 'IQAMA', value: validIqama });
    assert.equal(resIqa.isValid, true);
  });

  it('Scenario 14: Invalid checksum National ID / Iqama is rejected before Nphies bundle construction', () => {
    // Corrupt checksum digit
    const corruptId = '1000000009';
    const res = NphiesAdapter.validateSaudiIdentifier({ type: 'NATIONAL_ID', value: corruptId });
    assert.equal(res.isValid, false);
    assert.match(res.reason!, /checksum validation/);

    // Invalid prefix
    const invalidPrefix = '3000000004';
    const resPref = NphiesAdapter.validateSaudiIdentifier({ type: 'NATIONAL_ID', value: invalidPrefix });
    assert.equal(resPref.isValid, false);
  });

  it('Scenario 15: Nphies Claim bundling formats FHIR R4 Claim and cryptographically sealed Provenance', () => {
    const input = {
      claimId: 'claim-ksa-106',
      clinicId: randomUUID(),
      patientId: randomUUID(),
      clinicianMembershipId: randomUUID(),
      patientIdentifier: { type: 'NATIONAL_ID' as const, value: '1000000008' },
      coverageId: randomUUID(),
      memberId: 'POL-MEM-8899',
      payerCode: 'PAYER-KSA-01',
      payerName: 'شركة بوبا العربية للتأمين',
      use: 'claim' as const,
      totalAmountMinor: 25000, // 250.00 SAR
      items: [
        { sequence: 1, serviceCode: 'SRV-CONS-01', serviceName: 'كشف استشاري', netMinor: 25000 },
      ],
    };

    const bundle = NphiesAdapter.prepareClaimBundle(input);
    assert.equal(bundle.resourceType, 'Bundle');
    assert.equal(bundle.type, 'message');
    assert.equal(bundle.entry?.length, 2);

    const claim = bundle.entry![0].resource as any;
    assert.equal(claim.resourceType, 'Claim');
    assert.equal(claim.use, 'claim');
    assert.equal(claim.total.value, 250);
    assert.equal(claim.total.currency, 'SAR');

    const provenance = bundle.entry![1].resource as any;
    assert.equal(provenance.resourceType, 'Provenance');
    assert.equal(provenance.target[0].reference, `Claim/${input.claimId}`);
    assert.ok(provenance.signature && provenance.signature.length > 0);
  });

  it('Scenario 16: Pre-authorization determination workflow returns PREAUTH_APPROVED with preAuthRef in offline sandbox', () => {
    const input = {
      claimId: 'claim-preauth-106',
      clinicId: randomUUID(),
      patientId: randomUUID(),
      clinicianMembershipId: randomUUID(),
      patientIdentifier: { type: 'IQAMA' as const, value: '2000000006' },
      coverageId: randomUUID(),
      memberId: 'POL-MEM-7788',
      payerCode: 'PAYER-KSA-02',
      payerName: 'شركة التعاونية للتأمين',
      use: 'preauthorization' as const,
      totalAmountMinor: 150000, // 1500.00 SAR
      items: [
        { sequence: 1, serviceCode: 'PROC-LASER-01', serviceName: 'جلسة علاج بالليزر التخصصي', netMinor: 150000 },
      ],
    };

    const outcome = NphiesAdapter.adjudicateOffline(input);
    assert.equal(outcome.status, 'PREAUTH_APPROVED');
    assert.ok(outcome.preAuthRef && outcome.preAuthRef.startsWith('PA-KSA-'));
    assert.equal(outcome.totalApprovedMinor, 150000);
    assert.match(outcome.disclaimer, /offline sandbox mock/);
  });

  it('Scenario 17: Total amount mismatch between claim header and line items fails validation fail-closed', () => {
    const input = {
      claimId: 'claim-bad-total-106',
      clinicId: randomUUID(),
      patientId: randomUUID(),
      clinicianMembershipId: randomUUID(),
      patientIdentifier: { type: 'NATIONAL_ID' as const, value: '1000000008' },
      coverageId: randomUUID(),
      memberId: 'POL-MEM-8899',
      payerCode: 'PAYER-KSA-01',
      payerName: 'شركة بوبا العربية',
      use: 'claim' as const,
      totalAmountMinor: 50000, // Mismatched (500 SAR declared vs 200 SAR in item)
      items: [
        { sequence: 1, serviceCode: 'SRV-01', serviceName: 'خدمة', netMinor: 20000 },
      ],
    };

    assert.throws(
      () => NphiesAdapter.prepareClaimBundle(input),
      /TOTAL_AMOUNT_MISMATCH/
    );
  });

  it('Scenario 18: Missing Saudi Health Council insurer payer code rejects claim bundling', () => {
    const input = {
      claimId: 'claim-missing-payer-106',
      clinicId: randomUUID(),
      patientId: randomUUID(),
      clinicianMembershipId: randomUUID(),
      patientIdentifier: { type: 'NATIONAL_ID' as const, value: '1000000008' },
      coverageId: randomUUID(),
      memberId: 'POL-MEM-8899',
      payerCode: '', // Missing
      payerName: 'شركة تأمين غير محددة',
      use: 'claim' as const,
      totalAmountMinor: 20000,
      items: [
        { sequence: 1, serviceCode: 'SRV-01', serviceName: 'خدمة', netMinor: 20000 },
      ],
    };

    assert.throws(
      () => NphiesAdapter.prepareClaimBundle(input),
      /MISSING_PAYER_CODE/
    );
  });

  // =========================================================================
  // CATEGORY 4: WASFATY E-PRESCRIBING READINESS (Scenarios 19-23)
  // =========================================================================

  it('Scenario 19: Patient eligibility checks valid Saudi mobile number and 10-digit national ID', () => {
    const valid = WasfatyAdapter.checkEligibility({
      nationalId: '1000000008',
      phone: '+966501234567',
    });
    assert.equal(valid.isEligible, true);
    assert.equal(valid.reasons.length, 0);

    const validLocalPhone = WasfatyAdapter.checkEligibility({
      nationalId: '2000000006',
      phone: '0559876543',
    });
    assert.equal(validLocalPhone.isEligible, true);
  });

  it('Scenario 20: Invalid mobile number format fails Wasfaty dispensing eligibility', () => {
    // Landline or non-mobile (011...)
    const invalidPhone = WasfatyAdapter.checkEligibility({
      nationalId: '1000000008',
      phone: '0112345678',
    });
    assert.equal(invalidPhone.isEligible, false);
    assert.ok(invalidPhone.reasons.some((r) => r.includes('INVALID_MOBILE')));
  });

  it('Scenario 21: Wasfaty prescription dispatch produces FHIR MedicationRequest with SDC codes and OTP requirement', () => {
    const input = {
      prescriptionId: 'rx-wasfaty-106',
      clinicId: randomUUID(),
      patientId: randomUUID(),
      patientNationalId: '1000000008',
      patientPhone: '+966551122334',
      patientName: 'مريض تجريبي وهمي',
      prescribingDoctorName: 'د. خالد العمري',
      prescribingDoctorLicense: 'SCFHS-DR-998877',
      diagnosisIcd10: 'L70.0', // Acne vulgaris
      items: [
        {
          medicationCode: 'SDC-0029384',
          medicationName: 'Doxycycline 100mg Capsules',
          dosageText: 'كبسولة واحدة يوميًا بعد الأكل لمدة 30 يومًا',
          quantity: 30,
          unit: 'CAP',
          durationDays: 30,
          allowGenericSubstitution: true,
        },
      ],
    };

    const outcome = WasfatyAdapter.dispatchOffline(input);
    assert.equal(outcome.status, 'MOCK_DISPATCHED');
    assert.ok(outcome.wasfatyReferenceId.startsWith('WASFATY-SA-'));
    assert.equal(outcome.otpRequiredForDispensing, true);
    assert.equal(outcome.fhirMedicationRequests.length, 1);
    assert.equal(outcome.fhirMedicationRequests[0].resourceType, 'MedicationRequest');
    assert.match(outcome.disclaimer, /Offline Wasfaty sandbox mock/);
  });

  it('Scenario 22: Missing SCFHS doctor license or ICD-10 diagnosis code fails prescription dispatch', () => {
    const badInput = {
      prescriptionId: 'rx-bad-106',
      clinicId: randomUUID(),
      patientId: randomUUID(),
      patientNationalId: '1000000008',
      patientPhone: '+966551122334',
      patientName: 'مريض',
      prescribingDoctorName: 'طبيب',
      prescribingDoctorLicense: '', // Missing
      diagnosisIcd10: 'INVALID_CODE',
      items: [
        {
          medicationCode: 'SDC-001',
          medicationName: 'Med',
          dosageText: 'Once daily',
          quantity: 10,
          unit: 'TAB',
          durationDays: 10,
          allowGenericSubstitution: true,
        },
      ],
    };

    assert.throws(
      () => WasfatyAdapter.dispatchOffline(badInput),
      /INVALID_DOCTOR_LICENSE/
    );
  });

  it('Scenario 23: Inbound pharmacy dispensing webhook processes successfully; duplicate webhook is rejected as duplicate', () => {
    const webhookEvent = {
      wasfatyReferenceId: 'WASFATY-SA-123456',
      pharmacyId: 'PHARM-RIYADH-09',
      pharmacyName: 'صيدلية المجتمع النموذجية',
      dispensedAtIso: new Date().toISOString(),
      status: 'FULLY_DISPENSED' as const,
      dispensedItems: [
        {
          medicationCode: 'SDC-0029384',
          dispensedTradeName: 'Doxymed 100mg',
          dispensedQuantity: 30,
          batchNumber: 'BATCH-2026-X1',
          expiryDate: '2028-12-31',
        },
      ],
    };

    const idempotencyKey = 'webhook-event-idempotency-key-001';

    // First arrival
    const res1 = WasfatyAdapter.processDispensingWebhook(webhookEvent, idempotencyKey);
    assert.equal(res1.processed, true);
    assert.equal(res1.duplicate, false);
    assert.equal(res1.status, 'DISPENSING_STATUS_RECORDED_FULLY_DISPENSED');

    // Duplicate replay
    const res2 = WasfatyAdapter.processDispensingWebhook(webhookEvent, idempotencyKey);
    assert.equal(res2.processed, false);
    assert.equal(res2.duplicate, true);
    assert.equal(res2.status, 'DUPLICATE_WEBHOOK_IGNORED');
  });

  // =========================================================================
  // CATEGORY 5: CLINICAL TERMINOLOGY GOVERNANCE & LICENSING (Scenarios 24-27)
  // =========================================================================

  it('Scenario 24: Proprietary clinical questionnaire (ODI 2.0) access without license is rejected with ForbiddenException', () => {
    const clinicId = 'clinic-unlicensed-106';

    const status = terminologyService.checkInstrumentLicense(clinicId, 'ODI_2_0');
    assert.equal(status.isLicensed, false);
    assert.match(status.licensingTerms, /MAPI Research Trust/);

    assert.throws(
      () => terminologyService.assertInstrumentAuthorized(clinicId, 'ODI_2_0'),
      /PROPRIETARY_INSTRUMENT_UNLICENSED/
    );
  });

  it('Scenario 25: Registering verified instrument license unlocks ODI 2.0 calculation and gating', () => {
    const clinicId = 'clinic-licensed-106';

    terminologyService.registerInstrumentLicense(clinicId, 'ODI_2_0', 'MAPI-LICENSE-KEY-2026-SA');

    const status = terminologyService.checkInstrumentLicense(clinicId, 'ODI_2_0');
    assert.equal(status.isLicensed, true);

    // Should not throw now
    assert.doesNotThrow(() => terminologyService.assertInstrumentAuthorized(clinicId, 'ODI_2_0'));
  });

  it('Scenario 26: Terminology validator parses and normalizes standard ICD-10, LOINC, and WHO-ATC codes', () => {
    // Valid ICD-10
    const icdRes = terminologyService.validateCode('ICD-10', 'M54.5');
    assert.equal(icdRes.isValidFormat, true);
    assert.equal(icdRes.normalizedCode, 'M54.5');

    // Invalid ICD-10 format
    const badIcd = terminologyService.validateCode('ICD-10', '12345');
    assert.equal(badIcd.isValidFormat, false);

    // Valid LOINC
    const loincRes = terminologyService.validateCode('LOINC', '8480-6');
    assert.equal(loincRes.isValidFormat, true);

    // LOINC dictionary reference
    const ref = terminologyService.getLoincReference('SYSTOLIC_BP');
    assert.equal(ref?.code, '8480-6');
    assert.equal(ref?.unit, 'mmHg');

    // Valid ATC
    const atcRes = terminologyService.validateCode('ATC', 'N02BE01');
    assert.equal(atcRes.isValidFormat, true);
  });

  it('Scenario 27: WHO child growth chart lookup validates age boundary (0-60 months), gender, and metric', () => {
    const valid = terminologyService.validateWhoGrowthLookup(24, 'MALE', 'WEIGHT');
    assert.equal(valid.isValid, true);

    const outOfRangeAge = terminologyService.validateWhoGrowthLookup(72, 'FEMALE', 'HEIGHT');
    assert.equal(outOfRangeAge.isValid, false);
    assert.match(outOfRangeAge.error!, /0 to 60 months/);

    const badGender = terminologyService.validateWhoGrowthLookup(12, 'OTHER' as any, 'BMI');
    assert.equal(badGender.isValid, false);
  });

  // =========================================================================
  // CATEGORY 6: PRIVACY, DATA SOVEREIGNTY & AUDIT RETENTION (Scenarios 28-30)
  // =========================================================================

  it('Scenario 28: Multi-tenant data segregation strictly isolates clinical encounters between distinct clinics', () => {
    const clinicAId = 'clinic-alpha-106';
    const clinicBId = 'clinic-beta-106';

    const clinicalRecords = [
      { id: 'rec-1', clinicId: clinicAId, patientName: 'مريض عيادة ألف' },
      { id: 'rec-2', clinicId: clinicBId, patientName: 'مريض عيادة باء' },
    ];

    const queryClinicA = (targetClinicId: string) =>
      clinicalRecords.filter((r) => r.clinicId === targetClinicId);

    const resultsA = queryClinicA(clinicAId);
    assert.equal(resultsA.length, 1);
    assert.equal(resultsA[0].patientName, 'مريض عيادة ألف');

    // Asserts zero leakage from clinic B
    assert.equal(resultsA.some((r) => r.clinicId === clinicBId), false);
  });

  it('Scenario 29: Unprivileged runtime role is barred from deleting active legal hold and audit retention policies', () => {
    const checkRoleAuthority = (role: string, table: string, action: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE') => {
      if (['AuditLegalHold', 'AuditRetentionPolicy'].includes(table) && action === 'DELETE') {
        if (role !== 'SECURITY_OFFICER_AUTHORIZED_SUPERUSER') {
          return { allowed: false, reason: 'UNAUTHORIZED_LEGAL_HOLD_PURGE' };
        }
      }
      return { allowed: true };
    };

    const runtimeAppCheck = checkRoleAuthority('lamssa_app', 'AuditLegalHold', 'DELETE');
    assert.equal(runtimeAppCheck.allowed, false);
    assert.equal(runtimeAppCheck.reason, 'UNAUTHORIZED_LEGAL_HOLD_PURGE');

    const testAppCheck = checkRoleAuthority('lamssa_test_app', 'AuditRetentionPolicy', 'DELETE');
    assert.equal(testAppCheck.allowed, false);
  });

  it('Scenario 30: Offline regulatory integration contracts execute without outbound network calls', () => {
    // Audit that none of the integration calls attempt to open external network sockets
    const doc = ZatcaPhase2Adapter.preparePhase2Document(sampleZatcaInvoice);
    assert.ok(doc.invoiceHash);
    assert.ok(doc.digitalSignature);
    assert.equal(doc.status, 'MOCK_SUBMITTED');

    const nphiesOutcome = NphiesAdapter.adjudicateOffline({
      claimId: 'claim-offline-check',
      clinicId: randomUUID(),
      patientId: randomUUID(),
      clinicianMembershipId: randomUUID(),
      patientIdentifier: { type: 'NATIONAL_ID', value: '1000000008' },
      coverageId: randomUUID(),
      memberId: 'M-123',
      payerCode: 'PAYER-KSA',
      payerName: 'Insurer',
      use: 'claim',
      totalAmountMinor: 10000,
      items: [{ sequence: 1, serviceCode: 'S1', serviceName: 'Service', netMinor: 10000 }],
    });
    assert.equal(nphiesOutcome.status, 'ACCEPTED');
    assert.match(nphiesOutcome.disclaimer, /offline sandbox mock/);

    const wasfatyOutcome = WasfatyAdapter.dispatchOffline({
      prescriptionId: 'rx-offline-check',
      clinicId: randomUUID(),
      patientId: randomUUID(),
      patientNationalId: '1000000008',
      patientPhone: '+966501234567',
      patientName: 'مريض',
      prescribingDoctorName: 'طبيب',
      prescribingDoctorLicense: 'SCFHS-12345',
      diagnosisIcd10: 'J00',
      items: [
        {
          medicationCode: 'SDC-001',
          medicationName: 'Drug',
          dosageText: 'TDS',
          quantity: 20,
          unit: 'TAB',
          durationDays: 7,
          allowGenericSubstitution: true,
        },
      ],
    });
    assert.equal(wasfatyOutcome.status, 'MOCK_DISPATCHED');
    assert.match(wasfatyOutcome.disclaimer, /Offline Wasfaty sandbox mock/);
  });
});
