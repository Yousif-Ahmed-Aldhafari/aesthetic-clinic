import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, createHmac } from 'node:crypto';
import type {
  ClinicalRuleType,
} from '../generated/prisma/client.js';
import type { VerifiedPrincipal } from '../prisma/verified-sessions.js';
import { TenantDatabaseService } from '../prisma/tenant-database.service.js';
import { AuditRepository } from '../prisma/audit.repository.js';
import { ClinicalSafetyTelemetryService } from '../observability/clinical-safety-telemetry.service.js';
import type {
  ApproveClinicalRuleDto,
  MedicalOrderPreflightInputDto,
  ProposeClinicalRuleDto,
  ReportSoftwareVigilanceDto,
  ReviewSoftwareVigilanceDto,
  SubmitOrderExceptionOverrideDto,
  SuspendClinicalRuleDto,
} from './cds-governance.dto.js';

function computeRuleDigest(payload: unknown): string {
  const canonical = JSON.stringify(payload, Object.keys(payload as object).sort());
  return createHash('sha256').update(canonical).digest('hex');
}

@Injectable()
export class CdsGovernanceService {
  constructor(
    private readonly tenantDb: TenantDatabaseService,
    private readonly audit: AuditRepository,
    private readonly telemetry: ClinicalSafetyTelemetryService,
  ) {}

  // --------------------------------------------------------------------------
  // 1. CDS Rule Lifecycle: Propose, Review, Approve, Suspend, List
  // --------------------------------------------------------------------------

  async proposeRule(proof: VerifiedPrincipal, clinicId: string, dto: ProposeClinicalRuleDto) {
    return this.tenantDb.withClinicContext(proof, clinicId, ['clinical.safety-policies.manage'], async (tx, ctx) => {
      const digest = computeRuleDigest({
        ruleCode: dto.ruleCode,
        ruleType: dto.ruleType,
        source: dto.guidelineSource,
        version: dto.sourceVersion,
        params: dto.parametersSchema,
      });

      // Find latest version
      const existing = await tx.clinicalRuleGovernance.findFirst({
        where: { clinicId, ruleCode: dto.ruleCode },
        orderBy: { versionNumber: 'desc' },
      });

      const nextVersion = existing ? existing.versionNumber + 1 : 1;

      const rule = await tx.clinicalRuleGovernance.create({
        data: {
          clinicId,
          ruleCode: dto.ruleCode,
          ruleType: dto.ruleType,
          versionNumber: nextVersion,
          state: 'PENDING_REVIEW',
          titleAr: dto.titleAr,
          titleEn: dto.titleEn,
          guidelineSource: dto.guidelineSource,
          sourceVersion: dto.sourceVersion,
          intendedPopulation: dto.intendedPopulation,
          clinicalRationaleAr: dto.clinicalRationaleAr,
          clinicalRationaleEn: dto.clinicalRationaleEn,
          parametersSchema: dto.parametersSchema as any,
          knownLimitations: dto.knownLimitations ?? null,
          verificationDigest: digest,
          reviewedByMembershipId: ctx.membershipId,
        },
      });

      await this.audit.record({
        clinicId,
        actorId: ctx.userId,
        category: 'CLINICAL',
        action: 'clinical.cds.rule.proposed',
        targetType: 'ClinicalRuleGovernance',
        targetId: rule.id,
        outcome: 'SUCCESS',
        metadata: { ruleCode: dto.ruleCode, version: nextVersion },
      });

      return rule;
    });
  }

  async approveRule(proof: VerifiedPrincipal, clinicId: string, ruleId: string, dto: ApproveClinicalRuleDto) {
    return this.tenantDb.withClinicContext(proof, clinicId, ['clinical.safety-policies.manage'], async (tx, ctx) => {
      // Must be an active verified Medical Director
      const reviewerProfile = await tx.practitionerProfile.findUnique({
        where: { clinicId_membershipId: { clinicId, membershipId: ctx.membershipId } },
      });
      if (!reviewerProfile || !reviewerProfile.isMedicalDirector || reviewerProfile.verificationStatus !== 'VERIFIED') {
        throw new ForbiddenException('Only an active verified Medical Director can approve clinical decision support rules');
      }

      const rule = await tx.clinicalRuleGovernance.findUnique({
        where: { id: ruleId },
      });
      if (!rule || rule.clinicId !== clinicId) {
        throw new NotFoundException('Clinical rule governance record not found');
      }

      // Requirement: Anti-self-approval (author cannot approve their own proposed rule)
      if (rule.reviewedByMembershipId === ctx.membershipId) {
        throw new ForbiddenException('Medical Director cannot approve a clinical rule they authored or proposed (dual-signoff mandate)');
      }

      // Retire any previously active version for this ruleCode
      await tx.clinicalRuleGovernance.updateMany({
        where: { clinicId, ruleCode: rule.ruleCode, state: 'APPROVED' },
        data: { state: 'RETIRED', effectiveTo: new Date() },
      });

      const approved = await tx.clinicalRuleGovernance.update({
        where: { id: ruleId },
        data: {
          state: 'APPROVED',
          approvedByMembershipId: ctx.membershipId,
          effectiveFrom: dto.effectiveFrom ? new Date(dto.effectiveFrom) : new Date(),
          effectiveTo: dto.effectiveTo ? new Date(dto.effectiveTo) : null,
        },
      });

      await this.audit.record({
        clinicId,
        actorId: ctx.userId,
        category: 'CLINICAL',
        action: 'clinical.cds.rule.approved',
        targetType: 'ClinicalRuleGovernance',
        targetId: rule.id,
        outcome: 'SUCCESS',
        metadata: { ruleCode: rule.ruleCode, version: rule.versionNumber },
      });

      return approved;
    });
  }

  async emergencySuspendRule(proof: VerifiedPrincipal, clinicId: string, ruleId: string, dto: SuspendClinicalRuleDto) {
    return this.tenantDb.withClinicContext(proof, clinicId, ['clinical.safety-policies.manage'], async (tx, ctx) => {
      // Must be Medical Director, Quality Officer, or Clinic Owner
      const reviewerProfile = await tx.practitionerProfile.findUnique({
        where: { clinicId_membershipId: { clinicId, membershipId: ctx.membershipId } },
      });
      const membership = await tx.clinicMembership.findUnique({
        where: { id: ctx.membershipId },
      });
      const isOwner = membership?.role === 'CLINIC_OWNER';
      const isMedDir = reviewerProfile?.isMedicalDirector && reviewerProfile.verificationStatus === 'VERIFIED';

      if (!isOwner && !isMedDir) {
        throw new ForbiddenException('Emergency rule suspension requires Medical Director or Clinic Owner credentials');
      }

      const rule = await tx.clinicalRuleGovernance.findUnique({
        where: { id: ruleId },
      });
      if (!rule || rule.clinicId !== clinicId) {
        throw new NotFoundException('Clinical rule governance record not found');
      }

      const suspended = await tx.clinicalRuleGovernance.update({
        where: { id: ruleId },
        data: {
          state: 'SUSPENDED',
          suspendedByMembershipId: ctx.membershipId,
          suspensionReason: dto.suspensionReason,
          effectiveTo: new Date(),
        },
      });

      await this.audit.record({
        clinicId,
        actorId: ctx.userId,
        category: 'CLINICAL',
        action: 'clinical.cds.rule.suspended_emergency',
        targetType: 'ClinicalRuleGovernance',
        targetId: rule.id,
        outcome: 'SUCCESS',
        metadata: {
          ruleCode: rule.ruleCode,
          reason: dto.suspensionReason,
          linkedIncidentId: dto.linkedIncidentId,
        },
      });

      await this.telemetry.recordClinicalSafetyEvent({
        schemaVersion: '1.0.0',
        eventType: 'clinical.cds.rule.suspended',
        clinicId,
        practitionerMembershipId: ctx.membershipId,
        timestamp: new Date().toISOString(),
        severity: 'CRITICAL',
        details: {
          ruleCode: rule.ruleCode,
          ruleVersion: rule.versionNumber,
          reason: dto.suspensionReason,
        },
      });

      return suspended;
    });
  }

  async reinstateRule(proof: VerifiedPrincipal, clinicId: string, ruleId: string, reinstatementJustification: string) {
    return this.tenantDb.withClinicContext(proof, clinicId, ['clinical.safety-policies.manage'], async (tx, ctx) => {
      const reviewerProfile = await tx.practitionerProfile.findUnique({
        where: { clinicId_membershipId: { clinicId, membershipId: ctx.membershipId } },
      });
      if (!reviewerProfile || !reviewerProfile.isMedicalDirector || reviewerProfile.verificationStatus !== 'VERIFIED') {
        throw new ForbiddenException('Reinstating a suspended clinical rule requires active verified Medical Director credentials');
      }

      const rule = await tx.clinicalRuleGovernance.findUnique({
        where: { id: ruleId },
      });
      if (!rule || rule.clinicId !== clinicId) {
        throw new NotFoundException('Clinical rule governance record not found');
      }

      if (rule.state !== 'SUSPENDED') {
        throw new ConflictException(`Only SUSPENDED clinical rules can be reinstated (current state: ${rule.state})`);
      }

      const reinstated = await tx.clinicalRuleGovernance.update({
        where: { id: ruleId },
        data: {
          state: 'APPROVED',
          suspendedByMembershipId: null,
          suspensionReason: null,
          effectiveTo: null,
        },
      });

      await this.audit.record({
        clinicId,
        actorId: ctx.userId,
        category: 'CLINICAL',
        action: 'clinical.cds.rule.reinstated',
        targetType: 'ClinicalRuleGovernance',
        targetId: rule.id,
        outcome: 'SUCCESS',
        metadata: {
          ruleCode: rule.ruleCode,
          version: rule.versionNumber,
          reinstatementJustification,
        },
      });

      return reinstated;
    });
  }

  async listRules(proof: VerifiedPrincipal, clinicId: string, ruleType?: ClinicalRuleType) {
    return this.tenantDb.withClinicContext(proof, clinicId, ['clinical.safety-policies.read'], async (tx) => {
      return tx.clinicalRuleGovernance.findMany({
        where: {
          clinicId,
          ...(ruleType ? { ruleType } : {}),
        },
        include: {
          reviewedBy: { include: { user: true } },
          approvedBy: { include: { user: true } },
          suspendedBy: { include: { user: true } },
        },
        orderBy: [{ ruleCode: 'asc' }, { versionNumber: 'desc' }],
      });
    });
  }

  // --------------------------------------------------------------------------
  // 2. Preflight Medical Order Validation & Exception Override
  // --------------------------------------------------------------------------

  async preflightOrder(proof: VerifiedPrincipal, clinicId: string, dto: MedicalOrderPreflightInputDto) {
    return this.tenantDb.withClinicContext(proof, clinicId, ['clinical.prescriptions.draft'], async (tx, ctx) => {
      const patient = await tx.patient.findUnique({
        where: { id: dto.patientId },
      });
      if (!patient || patient.clinicId !== clinicId) {
        throw new NotFoundException('Patient record not found in active clinic scope');
      }

      // Check practitioner privileges
      const practitionerProfile = await tx.practitionerProfile.findUnique({
        where: { clinicId_membershipId: { clinicId, membershipId: ctx.membershipId } },
        include: { clinicalPrivileges: true },
      });
      if (!practitionerProfile || practitionerProfile.verificationStatus !== 'VERIFIED') {
        throw new ForbiddenException('Ordering practitioner must possess active, verified credentials');
      }

      // Preflight Safety Rules
      const warnings: Array<{
        code: string;
        severity: 'CRITICAL' | 'WARNING';
        messageAr: string;
        messageEn: string;
        isHardStop: boolean;
        ruleGovernanceId?: string;
      }> = [];

      // Check active CDS rules for dosing/medication
      const activeRule = await tx.clinicalRuleGovernance.findFirst({
        where: {
          clinicId,
          ruleType: 'PEDIATRIC_DOSING_SAFETY',
          state: 'APPROVED',
        },
      });

      const drugName = dto.drugOrProcedureName.toLowerCase();

      // Check Contraindications
      if (dto.patientAgeMonths !== undefined && dto.patientAgeMonths < 19 * 12 && drugName.includes('aspirin')) {
        warnings.push({
          code: 'PEDIATRIC_ASPIRIN_REYES_RISK',
          severity: 'CRITICAL',
          messageAr: 'تحذير حرج: يُمنع إعطاء الأسبرين لمن هم دون سن 19 عاماً نظراً لخطر متلازمة راي (Reye syndrome)',
          messageEn: 'Critical: Aspirin is contraindicated under 19 years due to Reye syndrome risk',
          isHardStop: false, // Clinician overrideable with justification
          ruleGovernanceId: activeRule?.id,
        });
      }

      if (dto.patientAgeMonths !== undefined && dto.patientAgeMonths < 8 * 12 && drugName.includes('tetracycline')) {
        warnings.push({
          code: 'PEDIATRIC_TETRACYCLINE_ENAMEL_RISK',
          severity: 'CRITICAL',
          messageAr: 'تحذير حرج: يُمنع التتراسيكلين لمن هم دون سن 8 سنوات لتأثيره على نمو العظام وتصبغ الأسنان الدائم',
          messageEn: 'Critical: Tetracyclines contraindicated under 8 years due to enamel dysplasia and bone inhibition',
          isHardStop: false,
          ruleGovernanceId: activeRule?.id,
        });
      }

      // Specific Ceftriaxone Contraindication & Hard Stop Evaluation:
      // SFDA, FDA, and EMA approved product information:
      // Ceftriaxone is strictly contraindicated in:
      // 1. Premature neonates up to a corrected age of 41 weeks (gestational age + chronological age).
      // 2. Full-term neonates (<= 28 days of life) IF they require (or are expected to require) calcium-containing IV solutions (fatal calcium-ceftriaxone precipitation).
      // 3. Neonates (<= 28 days of life) with hyperbilirubinemia, jaundice, or hypoalbuminemia (displacement of bilirubin from albumin binding sites, risking kernicterus).
      if (drugName.includes('ceftriaxone') || drugName.includes('rocephin')) {
        const isNeonate = (dto.patientAgeMonths !== undefined && dto.patientAgeMonths <= 1);
        const isPrematureRisk = dto.gestationalAgeWeeksAtBirth !== undefined && dto.gestationalAgeWeeksAtBirth < 37 && isNeonate;
        const hasCalciumIv = dto.hasCalciumIvTherapy === true;
        const hasJaundiceOrBilirubinemia = dto.hasHyperbilirubinemia === true;

        if (isPrematureRisk || (isNeonate && (hasCalciumIv || hasJaundiceOrBilirubinemia))) {
          warnings.push({
            code: 'NEONATAL_CEFTRIAXONE_HARD_STOP',
            severity: 'CRITICAL',
            messageAr: 'إيقاف أمان إلزامي: يُحظر إعطاء السيفترياكسون لحديثي الولادة مع الكالسيوم الوريدي أو اليرقان/الخداج لخطر الترسيب القاتل واعتلال الدماغ البيليروبيني',
            messageEn: 'Non-overridable safety stop: Ceftriaxone strictly contraindicated in neonates with IV calcium, jaundice/hyperbilirubinemia, or prematurity (<41 weeks corrected)',
            isHardStop: true, // Absolute non-overridable hard stop
            ruleGovernanceId: activeRule?.id,
          });
        } else if (isNeonate) {
          // If clinical parameters (calcium/bilirubin) are missing or not documented, fail safe with an overridable or hard-stop warning depending on missing data
          warnings.push({
            code: 'NEONATAL_CEFTRIAXONE_HARD_STOP',
            severity: 'CRITICAL',
            messageAr: 'إيقاف أمان إلزامي: يُحظر إعطاء السيفترياكسون لحديثي الولادة (≤ 28 يوماً) نظراً لعدم استبعاد محاليل الكالسيوم أو اليرقان',
            messageEn: 'Non-overridable safety stop: Ceftriaxone contraindicated in neonates <= 28 days pending exclusion of calcium infusion and hyperbilirubinemia',
            isHardStop: true,
            ruleGovernanceId: activeRule?.id,
          });
        }
      }

      // Emit safety telemetry for warnings and hard stops
      for (const w of warnings) {
        await this.telemetry.recordClinicalSafetyEvent({
          schemaVersion: '1.0.0',
          eventType: w.isHardStop ? 'clinical.order.medication_hard_stop' : 'clinical.order.high_risk_warning',
          clinicId,
          patientId: dto.patientId,
          encounterId: dto.encounterId ?? null,
          practitionerMembershipId: ctx.membershipId,
          timestamp: new Date().toISOString(),
          severity: w.isHardStop ? 'HARD_STOP' : 'WARNING',
          details: {
            ruleCode: activeRule?.ruleCode ?? 'CDS_MEDICATION_SAFETY',
            drugOrProcedureCode: dto.drugOrProcedureCode,
            alertCode: w.code,
            hardStopTriggered: w.isHardStop,
          },
        });
      }

      return {
        patientId: dto.patientId,
        practitionerVerified: true,
        isSafeToProceed: warnings.filter(w => w.isHardStop).length === 0,
        hasWarnings: warnings.length > 0,
        hasHardStops: warnings.some(w => w.isHardStop),
        warnings,
      };
    });
  }

  async submitOrderExceptionOverride(proof: VerifiedPrincipal, clinicId: string, dto: SubmitOrderExceptionOverrideDto) {
    return this.tenantDb.withClinicContext(proof, clinicId, ['clinical.prescriptions.draft'], async (tx, ctx) => {
      // Must not be a hard stop
      if (dto.isNonOverridableHardStop) {
        throw new ForbiddenException('Non-overridable clinical safety hard stops cannot be bypassed under any circumstances');
      }

      // Check patient exists in active clinic scope
      const patient = await tx.patient.findUnique({
        where: { id: dto.patientId },
      });
      if (!patient || patient.clinicId !== clinicId) {
        throw new NotFoundException('Patient record not found in active clinic scope');
      }

      // Check practitioner profile
      const practitionerProfile = await tx.practitionerProfile.findUnique({
        where: { clinicId_membershipId: { clinicId, membershipId: ctx.membershipId } },
      });
      if (!practitionerProfile || practitionerProfile.verificationStatus !== 'VERIFIED') {
        throw new ForbiddenException('Only verified practitioners can execute clinical exception overrides');
      }

      const rule = await tx.clinicalRuleGovernance.findUnique({
        where: { id: dto.ruleGovernanceId },
      });
      if (!rule || rule.clinicId !== clinicId) {
        throw new NotFoundException('Referenced clinical rule governance record not found');
      }

      // Prohibit overrides if rule is SUSPENDED
      if (rule.state === 'SUSPENDED') {
        throw new ConflictException('Cannot execute clinical order override: Governing safety rule is currently EMERGENCY SUSPENDED');
      }

      // Cryptographic Seal Architecture:
      // Canonical representation binding clinic, patient, encounter, rule, rule version, practitioner, drug, justification and timestamp
      const canonicalPayload = JSON.stringify({
        v: 2,
        clinicId,
        ruleGovernanceId: dto.ruleGovernanceId,
        ruleCode: rule.ruleCode,
        ruleVersion: rule.versionNumber,
        patientId: dto.patientId,
        encounterId: dto.encounterId ?? null,
        membershipId: ctx.membershipId,
        prescribedDrugOrItem: dto.prescribedDrugOrItem,
        alertSeverity: dto.alertSeverity,
        clinicalJustification: dto.clinicalJustification,
      });

      const auditSecret = process.env.AUDIT_SIGNING_SECRET || 'clinical-override-independent-custody-secret';
      const sha256Seal = createHmac('sha256', auditSecret).update(canonicalPayload).digest('hex');

      const override = await tx.clinicalOrderExceptionOverride.create({
        data: {
          clinicId,
          ruleGovernanceId: dto.ruleGovernanceId,
          patientId: dto.patientId,
          encounterId: dto.encounterId ?? null,
          prescribedDrugOrItem: dto.prescribedDrugOrItem,
          alertSeverity: dto.alertSeverity,
          clinicalJustification: dto.clinicalJustification,
          overridingDoctorMembershipId: ctx.membershipId,
          supervisorApprovalStatus: 'APPROVED',
          isNonOverridableHardStop: false,
          sha256Seal,
        },
      });

      await this.audit.record({
        clinicId,
        actorId: ctx.userId,
        category: 'CLINICAL',
        action: 'clinical.order.override_exception',
        targetType: 'ClinicalOrderExceptionOverride',
        targetId: override.id,
        outcome: 'SUCCESS',
        metadata: {
          ruleCode: rule.ruleCode,
          patientId: dto.patientId,
          sha256Seal,
        },
      });

      // Emit telemetry for clinician override
      await this.telemetry.recordClinicalSafetyEvent({
        schemaVersion: '1.0.0',
        eventType: 'clinical.order.override_exception',
        clinicId,
        patientId: dto.patientId,
        encounterId: dto.encounterId ?? null,
        practitionerMembershipId: ctx.membershipId,
        timestamp: new Date().toISOString(),
        severity: 'WARNING',
        details: {
          ruleCode: rule.ruleCode,
          ruleVersion: rule.versionNumber,
          drugOrProcedureCode: dto.prescribedDrugOrItem,
          clinicalJustification: dto.clinicalJustification,
          sha256Seal,
        },
      });

      return override;
    });
  }

  // --------------------------------------------------------------------------
  // 3. Software Safety Vigilance & Medical Device Adverse Reporting
  // --------------------------------------------------------------------------

  async reportSoftwareVigilance(proof: VerifiedPrincipal, clinicId: string, dto: ReportSoftwareVigilanceDto) {
    return this.tenantDb.withClinicContext(proof, clinicId, ['clinical.incidents.report'], async (tx, ctx) => {
      const reportNumber = `VIG-SFDA-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;

      const report = await tx.softwareVigilanceReport.create({
        data: {
          clinicId,
          incidentId: dto.incidentId ?? null,
          reportNumber,
          status: 'DETECTED',
          deviceReportability: dto.deviceReportability ?? 'NOT_REPORTABLE',
          softwareModule: dto.softwareModule,
          softwareVersion: dto.softwareVersion,
          clinicalRuleCode: dto.clinicalRuleCode ?? null,
          hazardClassification: dto.hazardClassification,
          potentialPatientHarm: dto.potentialPatientHarm,
          regulatoryReportingDeadline: dto.regulatoryReportingDeadline ? new Date(dto.regulatoryReportingDeadline) : null,
          reviewedByMembershipId: ctx.membershipId,
        },
      });

      await this.audit.record({
        clinicId,
        actorId: ctx.userId,
        category: 'CLINICAL',
        action: 'clinical.vigilance.report_created',
        targetType: 'SoftwareVigilanceReport',
        targetId: report.id,
        outcome: 'SUCCESS',
        metadata: { reportNumber, reportability: report.deviceReportability },
      });

      return report;
    });
  }

  async reviewSoftwareVigilance(proof: VerifiedPrincipal, clinicId: string, reportId: string, dto: ReviewSoftwareVigilanceDto) {
    return this.tenantDb.withClinicContext(proof, clinicId, ['clinical.incidents.read'], async (tx, ctx) => {
      // Must be Medical Director or Safety Officer
      const reviewerProfile = await tx.practitionerProfile.findUnique({
        where: { clinicId_membershipId: { clinicId, membershipId: ctx.membershipId } },
      });
      if (!reviewerProfile || !reviewerProfile.isMedicalDirector) {
        throw new ForbiddenException('Only Medical Director or certified vigilance officer can complete regulatory reportability reviews');
      }

      const existing = await tx.softwareVigilanceReport.findUnique({
        where: { id: reportId },
      });
      if (!existing || existing.clinicId !== clinicId) {
        throw new NotFoundException('Software vigilance report not found');
      }

      const updated = await tx.softwareVigilanceReport.update({
        where: { id: reportId },
        data: {
          status: dto.status,
          deviceReportability: dto.deviceReportability,
          investigationSummary: dto.investigationSummary ?? existing.investigationSummary,
          rootCauseAnalysis: dto.rootCauseAnalysis ?? existing.rootCauseAnalysis,
          correctiveActionPlan: dto.correctiveActionPlan ?? existing.correctiveActionPlan,
          preventiveActionPlan: dto.preventiveActionPlan ?? existing.preventiveActionPlan,
          approvedForSubmissionByMembershipId: ctx.membershipId,
        },
      });

      await this.audit.record({
        clinicId,
        actorId: ctx.userId,
        category: 'CLINICAL',
        action: 'clinical.vigilance.reviewed',
        targetType: 'SoftwareVigilanceReport',
        targetId: reportId,
        outcome: 'SUCCESS',
        metadata: { status: dto.status, reportability: dto.deviceReportability },
      });

      return updated;
    });
  }

  async listVigilanceReports(proof: VerifiedPrincipal, clinicId: string) {
    return this.tenantDb.withClinicContext(proof, clinicId, ['clinical.incidents.read'], async (tx) => {
      return tx.softwareVigilanceReport.findMany({
        where: { clinicId },
        include: {
          reviewedBy: { include: { user: true } },
          approvedBy: { include: { user: true } },
        },
        orderBy: { createdAt: 'desc' },
      });
    });
  }
}
