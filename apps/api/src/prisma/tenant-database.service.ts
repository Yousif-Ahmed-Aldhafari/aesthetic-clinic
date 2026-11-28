import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUUID } from 'class-validator';
import type { Prisma, ClinicRole, PaymentProviderCode, PaymentIntentStatus } from '../generated/prisma/client.js';
import type { Environment } from '../config/environment.js';
import { authorizationHash, equal } from '../auth/crypto.js';
import { AuthError } from '../auth/auth-error.js';
import { permissionsFor, type Permission } from '../auth/permissions.js';
import { IdentityDatabase } from './identity.database.js';
import { PrismaService } from './prisma.service.js';
import { VerifiedSessions, type VerifiedPrincipal } from './verified-sessions.js';

// Feature callbacks receive only tenant delegates, never raw SQL/global identity.
export type TenantTransaction = Pick<Prisma.TransactionClient,'clinic'|'clinicBranding'|'clinicDomain'|'clinicMembership'|'patient'|'patientCounter'|'clinicService'|'bookableResource'|'resourceAvailability'|'resourceTimeOff'|'schedulingState'|'appointment'|'visit'|'queueTicket'|'queueCounter'|'queueConfiguration'|'queueCommand'|'invoice'|'invoiceLine'|'payment'|'paymentReversal'|'financialAuditEvent'|'clinicInvoiceCounter'|'clinicBillingProfile'|'clinicAsset'|'clinicIdentityState'|'clinicIdentityAuditEvent'|'clinicSlugReservation'|'auditEvent'|'privacyRequest'|'patientExport'|'retentionPolicy'|'clinicalEncounter'|'clinicalNote'|'clinicalNoteAmendment'|'medicalHistory'|'aestheticProcedureCatalog'|'treatmentPlan'|'treatmentPlanRevision'|'treatmentPlanItem'|'procedureExecution'|'consentTemplate'|'consentTemplateVersion'|'patientConsent'|'consentSignatureEvidence'|'consentWithdrawal'|'clinicalPhotoSession'|'clinicalPhoto'|'photoComparisonGroup'|'photoAnnotation'|'clinicalFollowUp'|'followUpAssessment'|'followUpAssessmentAmendment'|'treatmentOutcome'|'adverseEvent'|'inventoryProduct'|'inventoryLocation'|'inventoryStockMovement'|'inventoryBalance'|'inventoryBatch'|'inventoryBatchBalance'|'inventoryClinicalConsumption'|'inventorySupplier'|'inventoryPurchaseOrder'|'inventoryPurchaseOrderLine'|'inventoryPurchaseOrderCounter'|'inventoryGoodsReceipt'|'inventoryGoodsReceiptLine'|'inventoryGoodsReceiptCounter'|'inventoryStockCount'|'inventoryStockCountItem'|'inventoryStockCountCounter'|'inventoryAlertAcknowledgment'|'treatmentPackage'|'treatmentPackageVersion'|'treatmentPackageItem'|'patientPackage'|'patientPackageEntitlement'|'packageRedemption'|'packageRedemptionReversal'|'installmentPlanCounter'|'installmentPlan'|'installmentSchedule'|'installmentAllocation'|'refundRequest'|'practitionerCommissionPlan'|'practitionerCommissionAssignment'|'practitionerCommissionRule'|'commissionSettlementCounter'|'practitionerCommissionSettlement'|'practitionerCommissionAccrual'|'practitionerCommissionAdjustment'|'patientAccount'|'patientSession'|'patientVerificationToken'|'patientPortalAuditEvent'|'patientRecoveryCheckIn'|'patientReportedOutcome'|'clinicBranch'|'branchMembership'|'interBranchTransfer'|'inventoryCostLayer'|'inventoryLandedCost'|'inventoryLandedCostAllocationLine'|'inventoryCostMovement'|'inventoryValuationSnapshot'|'inventoryCostAdjustment'|'inventoryLandedCostCounter'|'inventoryCostMovementCounter'|'inventoryValuationSnapshotCounter'|'inventoryCostAdjustmentCounter'|'paymentProviderConfiguration'|'paymentIntent'|'paymentProviderEvent'|'paymentSettlement'|'externalRefund'|'externalPayout'|'externalReconciliationRun'|'externalReconciliationFinding'|'clinicRegulatoryProfile'|'regulatoryDocument'|'regulatorySubmission'|'regulatorySubmissionEvent'|'externalPayoutCounter'|'externalReconciliationRunCounter'|'regulatoryDocumentCounter'|'medicalSpecialty'|'clinicSpecialty'|'branchSpecialty'|'practitionerProfile'|'practitionerSpecialty'|'practitionerClinicalPrivilege'|'clinicalObservation'|'encounterDiagnosis'|'patientAllergy'|'medicationRecord'|'medicationPrescription'|'medicationPrescriptionItem'|'clinicPrescriptionCounter'|'generalClinicalService'|'clinicOrderCounter'|'clinicalOrder'|'clinicalOrderResult'|'clinicalDocument'|'clinicalFormDefinition'|'clinicalFormDefinitionVersion'|'clinicalFormResponse'|'clinicalFormResponseAmendment'|'clinicalSafetyPolicy'|'clinicalSafetyPolicyVersion'|'clinicalIncident'|'clinicalIncidentCounter'|'emergencyBreakGlassAccess'|'practitionerPrivilegeReview'|'dentalOdontogram'|'dentalToothFinding'|'dentalPeriodontalRecord'|'dentalTreatmentStage'|'pediatricBirthHistory'|'patientCaregiverRelationship'|'pediatricGrowthRecord'|'growthReference'|'pregnancyEpisode'|'antenatalVisitRecord'|'obstetricHistoryRecord'|'gynecologicalExamination'|'ophthalmicRefractionRecord'|'ophthalmicExaminationRecord'|'entExaminationRecord'|'audiometryAssessmentRecord'|'musculoskeletalExamination'|'jointRangeOfMotionRecord'|'physiotherapyRehabilitationEpisode'|'physiotherapySessionRecord'|'operationalAlert'|'alertOutboxMessage'|'operationalIncident'|'auditArchiveCheckpoint'|'auditLegalHold'|'auditRetentionPolicy'|'clinicalRuleGovernance'|'clinicalOrderExceptionOverride'|'softwareVigilanceReport'> & {identityLocks:()=>Promise<{currencyLocked:boolean;timezoneLocked:boolean}>;portalCreateInvitationToken?:(targetAccountId:string,targetTokenHash:string,targetExpiresAt:Date)=>Promise<string>;};
export type TenantContext={userId:string;membershipId:string;clinicId:string;role:ClinicRole;permissions:readonly Permission[];slug:string;displayName:string;selectedBranchId?:string|null};
@Injectable()
export class TenantDatabaseService {
  constructor(private readonly prisma:PrismaService,private readonly identity:IdentityDatabase,
    private readonly verified:VerifiedSessions,private readonly config:ConfigService<Environment,true>) {}
  async withClinicContext<T>(proof:VerifiedPrincipal,clinicId:string,required:readonly Permission[],work:(tx:TenantTransaction,context:TenantContext)=>Promise<T>,options:{isolationLevel?:Prisma.TransactionIsolationLevel;identityWrite?:boolean}={}):Promise<T> {
    const principal=this.verified.require(proof);
    if(!isUUID(clinicId) || !required.length)throw new ForbiddenException();
    return this.prisma.$transaction(async tx=>{
      await this.prisma.assertRuntimeRole(tx);
      const session=await tx.session.findUnique({where:{id:principal.sessionId}});
      const user=await this.identity.loadUser(tx,principal.userId);
      const now=new Date();
      if(!session || !user || session.userId!==user.id || session.revokedAt || session.expiresAt<=now || user.status!=='ACTIVE' ||
        now.getTime()-session.lastSeenAt.getTime()>this.config.get('AUTH_IDLE_MINUTES',{infer:true})*60000 ||
        !equal(session.authorizationHash,authorizationHash(user)))throw new AuthError('SESSION_EXPIRED');
      const membership=user.memberships.find(m=>m.clinicId===clinicId && m.status==='ACTIVE' && m.clinic.status==='ACTIVE');
      if(!membership)throw new NotFoundException();
      const permissions=permissionsFor(membership.role);
      if(session.selectedClinicId!==clinicId || !required.every(p=>permissions.includes(p)))throw new ForbiddenException();
      // Values originate from verified identity and the fresh membership lookup.
      // true makes every value transaction-local on this same pooled connection.
      await tx.$queryRaw`SELECT set_config('lamssa.clinic_id',${membership.clinicId},true),
        set_config('lamssa.user_id',${user.id},true),set_config('lamssa.session_id',${session.id},true)`;
      // Shared/exclusive transaction-local advisory locks coordinate metadata
      // changes with every supported scheduling, queue and financial operation.
      if(options.identityWrite)await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'clinic-identity:'+membership.clinicId},0))::text`;
      else await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${'clinic-identity:'+membership.clinicId},0))::text`;
      const context={userId:user.id,membershipId:membership.id,clinicId:membership.clinicId,role:membership.role,permissions,slug:membership.clinic.slug,displayName:membership.clinic.displayName,selectedBranchId:session.selectedBranchId};
      return work({clinic:tx.clinic,clinicBranding:tx.clinicBranding,clinicDomain:tx.clinicDomain,clinicMembership:tx.clinicMembership,patient:tx.patient,patientCounter:tx.patientCounter,clinicService:tx.clinicService,bookableResource:tx.bookableResource,resourceAvailability:tx.resourceAvailability,resourceTimeOff:tx.resourceTimeOff,schedulingState:tx.schedulingState,appointment:tx.appointment,visit:tx.visit,queueTicket:tx.queueTicket,queueCounter:tx.queueCounter,queueConfiguration:tx.queueConfiguration,queueCommand:tx.queueCommand,invoice:tx.invoice,invoiceLine:tx.invoiceLine,payment:tx.payment,paymentReversal:tx.paymentReversal,financialAuditEvent:tx.financialAuditEvent,clinicInvoiceCounter:tx.clinicInvoiceCounter,clinicBillingProfile:tx.clinicBillingProfile,clinicAsset:tx.clinicAsset,clinicIdentityState:tx.clinicIdentityState,clinicIdentityAuditEvent:tx.clinicIdentityAuditEvent,clinicSlugReservation:tx.clinicSlugReservation,auditEvent:tx.auditEvent,privacyRequest:tx.privacyRequest,patientExport:tx.patientExport,retentionPolicy:tx.retentionPolicy,clinicalEncounter:tx.clinicalEncounter,clinicalNote:tx.clinicalNote,clinicalNoteAmendment:tx.clinicalNoteAmendment,medicalHistory:tx.medicalHistory,aestheticProcedureCatalog:tx.aestheticProcedureCatalog,treatmentPlan:tx.treatmentPlan,treatmentPlanRevision:tx.treatmentPlanRevision,treatmentPlanItem:tx.treatmentPlanItem,procedureExecution:tx.procedureExecution,consentTemplate:tx.consentTemplate,consentTemplateVersion:tx.consentTemplateVersion,patientConsent:tx.patientConsent,consentSignatureEvidence:tx.consentSignatureEvidence,consentWithdrawal:tx.consentWithdrawal,clinicalPhotoSession:tx.clinicalPhotoSession,clinicalPhoto:tx.clinicalPhoto,photoComparisonGroup:tx.photoComparisonGroup,photoAnnotation:tx.photoAnnotation,clinicalFollowUp:tx.clinicalFollowUp,followUpAssessment:tx.followUpAssessment,followUpAssessmentAmendment:tx.followUpAssessmentAmendment,treatmentOutcome:tx.treatmentOutcome,adverseEvent:tx.adverseEvent,inventoryProduct:tx.inventoryProduct,inventoryLocation:tx.inventoryLocation,inventoryStockMovement:tx.inventoryStockMovement,inventoryBalance:tx.inventoryBalance,inventoryBatch:tx.inventoryBatch,inventoryBatchBalance:tx.inventoryBatchBalance,inventoryClinicalConsumption:tx.inventoryClinicalConsumption,inventorySupplier:tx.inventorySupplier,inventoryPurchaseOrder:tx.inventoryPurchaseOrder,inventoryPurchaseOrderLine:tx.inventoryPurchaseOrderLine,inventoryPurchaseOrderCounter:tx.inventoryPurchaseOrderCounter,inventoryGoodsReceipt:tx.inventoryGoodsReceipt,inventoryGoodsReceiptLine:tx.inventoryGoodsReceiptLine,inventoryGoodsReceiptCounter:tx.inventoryGoodsReceiptCounter,inventoryStockCount:tx.inventoryStockCount,inventoryStockCountItem:tx.inventoryStockCountItem,inventoryStockCountCounter:tx.inventoryStockCountCounter,inventoryAlertAcknowledgment:tx.inventoryAlertAcknowledgment,treatmentPackage:tx.treatmentPackage,treatmentPackageVersion:tx.treatmentPackageVersion,treatmentPackageItem:tx.treatmentPackageItem,patientPackage:tx.patientPackage,patientPackageEntitlement:tx.patientPackageEntitlement,packageRedemption:tx.packageRedemption,packageRedemptionReversal:tx.packageRedemptionReversal,installmentPlanCounter:tx.installmentPlanCounter,installmentPlan:tx.installmentPlan,installmentSchedule:tx.installmentSchedule,installmentAllocation:tx.installmentAllocation,refundRequest:tx.refundRequest,practitionerCommissionPlan:tx.practitionerCommissionPlan,practitionerCommissionAssignment:tx.practitionerCommissionAssignment,practitionerCommissionRule:tx.practitionerCommissionRule,commissionSettlementCounter:tx.commissionSettlementCounter,practitionerCommissionSettlement:tx.practitionerCommissionSettlement,practitionerCommissionAccrual:tx.practitionerCommissionAccrual,practitionerCommissionAdjustment:tx.practitionerCommissionAdjustment,patientAccount:tx.patientAccount,patientSession:tx.patientSession,patientVerificationToken:tx.patientVerificationToken,patientPortalAuditEvent:tx.patientPortalAuditEvent,patientRecoveryCheckIn:tx.patientRecoveryCheckIn,patientReportedOutcome:tx.patientReportedOutcome,clinicBranch:tx.clinicBranch,branchMembership:tx.branchMembership,interBranchTransfer:tx.interBranchTransfer,inventoryCostLayer:tx.inventoryCostLayer,inventoryLandedCost:tx.inventoryLandedCost,inventoryLandedCostAllocationLine:tx.inventoryLandedCostAllocationLine,inventoryCostMovement:tx.inventoryCostMovement,inventoryValuationSnapshot:tx.inventoryValuationSnapshot,inventoryCostAdjustment:tx.inventoryCostAdjustment,inventoryLandedCostCounter:tx.inventoryLandedCostCounter,inventoryCostMovementCounter:tx.inventoryCostMovementCounter,inventoryValuationSnapshotCounter:tx.inventoryValuationSnapshotCounter,inventoryCostAdjustmentCounter:tx.inventoryCostAdjustmentCounter,paymentProviderConfiguration:tx.paymentProviderConfiguration,paymentIntent:tx.paymentIntent,paymentProviderEvent:tx.paymentProviderEvent,paymentSettlement:tx.paymentSettlement,externalRefund:tx.externalRefund,externalPayout:tx.externalPayout,externalReconciliationRun:tx.externalReconciliationRun,externalReconciliationFinding:tx.externalReconciliationFinding,clinicRegulatoryProfile:tx.clinicRegulatoryProfile,regulatoryDocument:tx.regulatoryDocument,regulatorySubmission:tx.regulatorySubmission,regulatorySubmissionEvent:tx.regulatorySubmissionEvent,externalPayoutCounter:tx.externalPayoutCounter,externalReconciliationRunCounter:tx.externalReconciliationRunCounter,regulatoryDocumentCounter:tx.regulatoryDocumentCounter,medicalSpecialty:tx.medicalSpecialty,clinicSpecialty:tx.clinicSpecialty,branchSpecialty:tx.branchSpecialty,practitionerProfile:tx.practitionerProfile,practitionerSpecialty:tx.practitionerSpecialty,practitionerClinicalPrivilege:tx.practitionerClinicalPrivilege,clinicalObservation:tx.clinicalObservation,encounterDiagnosis:tx.encounterDiagnosis,patientAllergy:tx.patientAllergy,medicationRecord:tx.medicationRecord,medicationPrescription:tx.medicationPrescription,medicationPrescriptionItem:tx.medicationPrescriptionItem,clinicPrescriptionCounter:tx.clinicPrescriptionCounter,generalClinicalService:tx.generalClinicalService,clinicOrderCounter:tx.clinicOrderCounter,clinicalOrder:tx.clinicalOrder,clinicalOrderResult:tx.clinicalOrderResult,clinicalDocument:tx.clinicalDocument,clinicalFormDefinition:tx.clinicalFormDefinition,clinicalFormDefinitionVersion:tx.clinicalFormDefinitionVersion,clinicalFormResponse:tx.clinicalFormResponse,clinicalFormResponseAmendment:tx.clinicalFormResponseAmendment,clinicalSafetyPolicy:tx.clinicalSafetyPolicy,clinicalSafetyPolicyVersion:tx.clinicalSafetyPolicyVersion,clinicalIncident:tx.clinicalIncident,clinicalIncidentCounter:tx.clinicalIncidentCounter,emergencyBreakGlassAccess:tx.emergencyBreakGlassAccess,practitionerPrivilegeReview:tx.practitionerPrivilegeReview,dentalOdontogram:tx.dentalOdontogram,dentalToothFinding:tx.dentalToothFinding,dentalPeriodontalRecord:tx.dentalPeriodontalRecord,dentalTreatmentStage:tx.dentalTreatmentStage,pediatricBirthHistory:tx.pediatricBirthHistory,patientCaregiverRelationship:tx.patientCaregiverRelationship,pediatricGrowthRecord:tx.pediatricGrowthRecord,growthReference:tx.growthReference,pregnancyEpisode:tx.pregnancyEpisode,antenatalVisitRecord:tx.antenatalVisitRecord,obstetricHistoryRecord:tx.obstetricHistoryRecord,gynecologicalExamination:tx.gynecologicalExamination,ophthalmicRefractionRecord:tx.ophthalmicRefractionRecord,ophthalmicExaminationRecord:tx.ophthalmicExaminationRecord,entExaminationRecord:tx.entExaminationRecord,audiometryAssessmentRecord:tx.audiometryAssessmentRecord,musculoskeletalExamination:tx.musculoskeletalExamination,jointRangeOfMotionRecord:tx.jointRangeOfMotionRecord,physiotherapyRehabilitationEpisode:tx.physiotherapyRehabilitationEpisode,physiotherapySessionRecord:tx.physiotherapySessionRecord,operationalAlert:tx.operationalAlert,alertOutboxMessage:tx.alertOutboxMessage,operationalIncident:tx.operationalIncident,auditArchiveCheckpoint:tx.auditArchiveCheckpoint,auditLegalHold:tx.auditLegalHold,auditRetentionPolicy:tx.auditRetentionPolicy,clinicalRuleGovernance:tx.clinicalRuleGovernance,clinicalOrderExceptionOverride:tx.clinicalOrderExceptionOverride,softwareVigilanceReport:tx.softwareVigilanceReport,identityLocks:async()=>{const [flags]=await tx.$queryRaw<{currencyLocked:boolean;timezoneLocked:boolean}[]>`SELECT * FROM lamssa_security.administration_locks(${membership.clinicId}::uuid)`;if(!flags)throw new ForbiddenException();return flags;},portalCreateInvitationToken:async(targetAccountId:string,targetTokenHash:string,targetExpiresAt:Date)=>{const [row]=await tx.$queryRaw<{tokenId:string}[]>`SELECT "tokenId" FROM lamssa_security.portal_create_invitation_token(${membership.clinicId}::uuid,${targetAccountId}::uuid,${targetTokenHash}::text,${targetExpiresAt}::timestamptz)`;return row.tokenId;}},context);
    },{maxWait:5000,timeout:10000,...(options.isolationLevel?{isolationLevel:options.isolationLevel}:{})});
  }

  async resolvePaymentWebhookTarget(providerCode: PaymentProviderCode, providerIntentId: string) {
    return this.prisma.$transaction(async tx => {
      await this.prisma.assertRuntimeRole(tx);
      const rows = await tx.$queryRaw<{
        clinicId: string;
        paymentIntentId: string;
        providerConfigId: string;
        encryptedWebhookSecret: string | null;
        mode: 'SANDBOX' | 'LIVE';
        isEnabled: boolean;
        webhookTicket: string;
        amountMinor: bigint;
        currency: string;
        status: PaymentIntentStatus;
        postedPaymentId: string | null;
        invoiceId: string;
      }[]>`SELECT * FROM lamssa_security.resolve_payment_webhook_target(${providerCode}::"PaymentProviderCode", ${providerIntentId})`;
      return rows;
    }, { maxWait: 5000, timeout: 10000 });
  }

  async withWebhookContext<T>(
    clinicId: string,
    paymentIntentId: string,
    webhookTicket: string,
    work: (
      tx: TenantTransaction,
      helpers: {
        ingestWebhookEvent: (params: {
          providerCode: PaymentProviderCode;
          providerEventId: string;
          eventType: string;
          rawPayloadHash: string;
          sanitizedPayload: Prisma.InputJsonValue;
          eventTimestamp: Date | null;
          signatureVerified: boolean;
        }) => Promise<{ eventId: string; processingStatus: string; duplicate: boolean }>;
        updateWebhookEventStatus: (
          eventId: string,
          newStatus: string,
          errorMessage?: string | null,
        ) => Promise<void>;
        updateIntentStatus: (
          newStatus: PaymentIntentStatus,
          failureCode?: string | null,
          failureMessage?: string | null,
        ) => Promise<void>;
        postWebhookPayment: (
          eventId: string,
        ) => Promise<{ posted: boolean; paymentId: string | null; reason: string | null }>;
      },
    ) => Promise<T>,
  ): Promise<T> {
    if (!isUUID(clinicId) || !isUUID(paymentIntentId)) throw new ForbiddenException();
    return this.prisma.$transaction(async tx => {
      await this.prisma.assertRuntimeRole(tx);
      await tx.$queryRaw`SELECT set_config('lamssa.clinic_id', ${clinicId}, true)`;
      await tx.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended(${'clinic-identity:' + clinicId}, 0))::text`;
      return work({
        clinic: tx.clinic, clinicBranding: tx.clinicBranding, clinicDomain: tx.clinicDomain,
        clinicMembership: tx.clinicMembership, patient: tx.patient, patientCounter: tx.patientCounter,
        clinicService: tx.clinicService, bookableResource: tx.bookableResource,
        resourceAvailability: tx.resourceAvailability, resourceTimeOff: tx.resourceTimeOff,
        schedulingState: tx.schedulingState, appointment: tx.appointment, visit: tx.visit,
        queueTicket: tx.queueTicket, queueCounter: tx.queueCounter, queueConfiguration: tx.queueConfiguration,
        queueCommand: tx.queueCommand, invoice: tx.invoice, invoiceLine: tx.invoiceLine,
        payment: tx.payment, paymentReversal: tx.paymentReversal, financialAuditEvent: tx.financialAuditEvent,
        clinicInvoiceCounter: tx.clinicInvoiceCounter, clinicBillingProfile: tx.clinicBillingProfile,
        clinicAsset: tx.clinicAsset, clinicIdentityState: tx.clinicIdentityState,
        clinicIdentityAuditEvent: tx.clinicIdentityAuditEvent, clinicSlugReservation: tx.clinicSlugReservation,
        auditEvent: tx.auditEvent, privacyRequest: tx.privacyRequest, patientExport: tx.patientExport,
        retentionPolicy: tx.retentionPolicy, clinicalEncounter: tx.clinicalEncounter,
        clinicalNote: tx.clinicalNote, clinicalNoteAmendment: tx.clinicalNoteAmendment,
        medicalHistory: tx.medicalHistory, aestheticProcedureCatalog: tx.aestheticProcedureCatalog,
        treatmentPlan: tx.treatmentPlan, treatmentPlanRevision: tx.treatmentPlanRevision,
        treatmentPlanItem: tx.treatmentPlanItem, procedureExecution: tx.procedureExecution,
        consentTemplate: tx.consentTemplate, consentTemplateVersion: tx.consentTemplateVersion,
        patientConsent: tx.patientConsent, consentSignatureEvidence: tx.consentSignatureEvidence,
        consentWithdrawal: tx.consentWithdrawal, clinicalPhotoSession: tx.clinicalPhotoSession,
        clinicalPhoto: tx.clinicalPhoto, photoComparisonGroup: tx.photoComparisonGroup,
        photoAnnotation: tx.photoAnnotation, clinicalFollowUp: tx.clinicalFollowUp,
        followUpAssessment: tx.followUpAssessment, followUpAssessmentAmendment: tx.followUpAssessmentAmendment,
        treatmentOutcome: tx.treatmentOutcome, adverseEvent: tx.adverseEvent,
        inventoryProduct: tx.inventoryProduct, inventoryLocation: tx.inventoryLocation,
        inventoryStockMovement: tx.inventoryStockMovement, inventoryBalance: tx.inventoryBalance,
        inventoryBatch: tx.inventoryBatch, inventoryBatchBalance: tx.inventoryBatchBalance,
        inventoryClinicalConsumption: tx.inventoryClinicalConsumption, inventorySupplier: tx.inventorySupplier,
        inventoryPurchaseOrder: tx.inventoryPurchaseOrder, inventoryPurchaseOrderLine: tx.inventoryPurchaseOrderLine,
        inventoryPurchaseOrderCounter: tx.inventoryPurchaseOrderCounter,
        inventoryGoodsReceipt: tx.inventoryGoodsReceipt, inventoryGoodsReceiptLine: tx.inventoryGoodsReceiptLine,
        inventoryGoodsReceiptCounter: tx.inventoryGoodsReceiptCounter,
        inventoryStockCount: tx.inventoryStockCount, inventoryStockCountItem: tx.inventoryStockCountItem,
        inventoryStockCountCounter: tx.inventoryStockCountCounter,
        inventoryAlertAcknowledgment: tx.inventoryAlertAcknowledgment,
        treatmentPackage: tx.treatmentPackage, treatmentPackageVersion: tx.treatmentPackageVersion,
        treatmentPackageItem: tx.treatmentPackageItem, patientPackage: tx.patientPackage,
        patientPackageEntitlement: tx.patientPackageEntitlement, packageRedemption: tx.packageRedemption,
        packageRedemptionReversal: tx.packageRedemptionReversal,
        installmentPlanCounter: tx.installmentPlanCounter, installmentPlan: tx.installmentPlan,
        installmentSchedule: tx.installmentSchedule, installmentAllocation: tx.installmentAllocation,
        refundRequest: tx.refundRequest, practitionerCommissionPlan: tx.practitionerCommissionPlan,
        practitionerCommissionAssignment: tx.practitionerCommissionAssignment,
        practitionerCommissionRule: tx.practitionerCommissionRule,
        commissionSettlementCounter: tx.commissionSettlementCounter,
        practitionerCommissionSettlement: tx.practitionerCommissionSettlement,
        practitionerCommissionAccrual: tx.practitionerCommissionAccrual,
        practitionerCommissionAdjustment: tx.practitionerCommissionAdjustment,
        patientAccount: tx.patientAccount, patientSession: tx.patientSession,
        patientVerificationToken: tx.patientVerificationToken, patientPortalAuditEvent: tx.patientPortalAuditEvent,
        patientRecoveryCheckIn: tx.patientRecoveryCheckIn, patientReportedOutcome: tx.patientReportedOutcome,
        clinicBranch: tx.clinicBranch, branchMembership: tx.branchMembership,
        interBranchTransfer: tx.interBranchTransfer, inventoryCostLayer: tx.inventoryCostLayer,
        inventoryLandedCost: tx.inventoryLandedCost, inventoryLandedCostAllocationLine: tx.inventoryLandedCostAllocationLine,
        inventoryCostMovement: tx.inventoryCostMovement, inventoryValuationSnapshot: tx.inventoryValuationSnapshot,
        inventoryCostAdjustment: tx.inventoryCostAdjustment, inventoryLandedCostCounter: tx.inventoryLandedCostCounter,
        inventoryCostMovementCounter: tx.inventoryCostMovementCounter,
        inventoryValuationSnapshotCounter: tx.inventoryValuationSnapshotCounter,
        inventoryCostAdjustmentCounter: tx.inventoryCostAdjustmentCounter,
        paymentProviderConfiguration: tx.paymentProviderConfiguration,
        paymentIntent: tx.paymentIntent, paymentProviderEvent: tx.paymentProviderEvent,
        paymentSettlement: tx.paymentSettlement, externalRefund: tx.externalRefund,
        externalPayout: tx.externalPayout, externalReconciliationRun: tx.externalReconciliationRun,
        externalReconciliationFinding: tx.externalReconciliationFinding,
        clinicRegulatoryProfile: tx.clinicRegulatoryProfile, regulatoryDocument: tx.regulatoryDocument,
        regulatorySubmission: tx.regulatorySubmission, regulatorySubmissionEvent: tx.regulatorySubmissionEvent,
        externalPayoutCounter: tx.externalPayoutCounter,
        externalReconciliationRunCounter: tx.externalReconciliationRunCounter,
        regulatoryDocumentCounter: tx.regulatoryDocumentCounter,
        medicalSpecialty: tx.medicalSpecialty,
        clinicSpecialty: tx.clinicSpecialty,
        branchSpecialty: tx.branchSpecialty,
        practitionerProfile: tx.practitionerProfile,
        practitionerSpecialty: tx.practitionerSpecialty,
        practitionerClinicalPrivilege: tx.practitionerClinicalPrivilege,
        clinicalObservation: tx.clinicalObservation,
        encounterDiagnosis: tx.encounterDiagnosis,
        patientAllergy: tx.patientAllergy,
        medicationRecord: tx.medicationRecord,
        medicationPrescription: tx.medicationPrescription,
        medicationPrescriptionItem: tx.medicationPrescriptionItem,
        clinicPrescriptionCounter: tx.clinicPrescriptionCounter,
        generalClinicalService: tx.generalClinicalService,
        clinicOrderCounter: tx.clinicOrderCounter,
        clinicalOrder: tx.clinicalOrder,
        clinicalOrderResult: tx.clinicalOrderResult,
        clinicalDocument: tx.clinicalDocument,
        clinicalFormDefinition: tx.clinicalFormDefinition, clinicalFormDefinitionVersion: tx.clinicalFormDefinitionVersion,
        clinicalFormResponse: tx.clinicalFormResponse, clinicalFormResponseAmendment: tx.clinicalFormResponseAmendment,
        clinicalSafetyPolicy: tx.clinicalSafetyPolicy, clinicalSafetyPolicyVersion: tx.clinicalSafetyPolicyVersion,
        clinicalIncident: tx.clinicalIncident, clinicalIncidentCounter: tx.clinicalIncidentCounter,
        emergencyBreakGlassAccess: tx.emergencyBreakGlassAccess, practitionerPrivilegeReview: tx.practitionerPrivilegeReview,
        dentalOdontogram: tx.dentalOdontogram, dentalToothFinding: tx.dentalToothFinding,
        dentalPeriodontalRecord: tx.dentalPeriodontalRecord, dentalTreatmentStage: tx.dentalTreatmentStage,
        pediatricBirthHistory: tx.pediatricBirthHistory, patientCaregiverRelationship: tx.patientCaregiverRelationship,
        pediatricGrowthRecord: tx.pediatricGrowthRecord, growthReference: tx.growthReference,
        pregnancyEpisode: tx.pregnancyEpisode, antenatalVisitRecord: tx.antenatalVisitRecord,
        obstetricHistoryRecord: tx.obstetricHistoryRecord, gynecologicalExamination: tx.gynecologicalExamination,
        ophthalmicRefractionRecord: tx.ophthalmicRefractionRecord, ophthalmicExaminationRecord: tx.ophthalmicExaminationRecord,
        entExaminationRecord: tx.entExaminationRecord, audiometryAssessmentRecord: tx.audiometryAssessmentRecord,
        musculoskeletalExamination: tx.musculoskeletalExamination, jointRangeOfMotionRecord: tx.jointRangeOfMotionRecord,
        physiotherapyRehabilitationEpisode: tx.physiotherapyRehabilitationEpisode, physiotherapySessionRecord: tx.physiotherapySessionRecord,
        operationalAlert: tx.operationalAlert, alertOutboxMessage: tx.alertOutboxMessage,
        operationalIncident: tx.operationalIncident, auditArchiveCheckpoint: tx.auditArchiveCheckpoint,
        auditLegalHold: tx.auditLegalHold,
        auditRetentionPolicy: tx.auditRetentionPolicy, clinicalRuleGovernance: tx.clinicalRuleGovernance, clinicalOrderExceptionOverride: tx.clinicalOrderExceptionOverride, softwareVigilanceReport: tx.softwareVigilanceReport,
        identityLocks: async () => {
          const [flags] = await tx.$queryRaw<{ currencyLocked: boolean; timezoneLocked: boolean }[]>`SELECT * FROM lamssa_security.administration_locks(${clinicId}::uuid)`;
          if (!flags) throw new ForbiddenException();
          return flags;
        },
      }, {
        ingestWebhookEvent: async params => {
          const [row] = await tx.$queryRaw<{
            eventId: string;
            processingStatus: string;
            duplicate: boolean;
          }[]>`SELECT * FROM lamssa_security.ingest_payment_webhook_event(
            ${clinicId}::uuid,
            ${paymentIntentId}::uuid,
            ${webhookTicket},
            ${params.providerCode}::public."PaymentProviderCode",
            ${params.providerEventId},
            ${params.eventType},
            ${params.rawPayloadHash},
            ${JSON.stringify(params.sanitizedPayload)}::jsonb,
            ${params.eventTimestamp},
            ${params.signatureVerified}
          )`;
          if (!row) throw new ForbiddenException('WEBHOOK_INGESTION_FAILED');
          return row;
        },
        updateWebhookEventStatus: async (eventId, newStatus, errorMessage) => {
          await tx.$queryRaw`SELECT lamssa_security.update_payment_webhook_event_status(
            ${clinicId}::uuid,
            ${paymentIntentId}::uuid,
            ${eventId}::uuid,
            ${webhookTicket},
            ${newStatus}::public."WebhookProcessingStatus",
            ${errorMessage ?? null}
          )`;
        },
        updateIntentStatus: async (newStatus, failureCode, failureMessage) => {
          await tx.$queryRaw`SELECT lamssa_security.update_payment_intent_webhook_status(
            ${clinicId}::uuid,
            ${paymentIntentId}::uuid,
            ${webhookTicket},
            ${newStatus}::public."PaymentIntentStatus",
            ${failureCode ?? null},
            ${failureMessage ?? null}
          )`;
        },
        postWebhookPayment: async eventId => {
          if (!isUUID(eventId)) throw new ForbiddenException();
          const [res] = await tx.$queryRaw<{ posted: boolean; paymentId: string | null; reason: string | null }[]>`
            SELECT * FROM lamssa_security.post_webhook_payment(
              ${clinicId}::uuid,
              ${paymentIntentId}::uuid,
              ${eventId}::uuid,
              ${webhookTicket}
            )
          `;
          return res ?? { posted: false, paymentId: null, reason: 'WEBHOOK_PAYMENT_POST_FAILED' };
        },
      });
    }, { maxWait: 5000, timeout: 10000 });
  }
}
