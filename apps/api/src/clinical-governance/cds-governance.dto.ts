import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import type {
  ClinicalRuleType,
  MedicalDeviceReportability,
  VigilanceReportStatus,
} from '../generated/prisma/client.js';

export const ClinicalRuleStates = [
  'DRAFT',
  'PENDING_REVIEW',
  'APPROVED',
  'SUSPENDED',
  'RETIRED',
] as const;

export const ClinicalRuleTypes = [
  'OBSTETRIC_DATING',
  'PREECLAMPSIA_ALERT',
  'PEDIATRIC_GROWTH',
  'PEDIATRIC_DOSING_SAFETY',
  'OPHTHALMIC_IOP_ALERT',
  'AUDIOMETRY_PTA',
  'ORTHOPEDIC_ROM',
  'PHYSIOTHERAPY_OUTCOME',
] as const;

export const VigilanceReportStatuses = [
  'DETECTED',
  'TRIAGED',
  'UNDER_INVESTIGATION',
  'REPORTABILITY_REVIEW',
  'APPROVED_FOR_REPORTING',
  'REPORTED_EXTERNALLY',
  'FOLLOW_UP',
  'CLOSED',
] as const;

export const MedicalDeviceReportabilities = [
  'NOT_REPORTABLE',
  'POTENTIAL_SERIOUS_THREAT',
  'DEATH_OR_SERIOUS_DETERIORATION',
  'NEAR_MISS_MALFUNCTION',
  'PERIODIC_SAFETY_UPDATE',
] as const;

// 1. Propose New CDS Rule
export class ProposeClinicalRuleDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @IsString()
  @MinLength(3)
  @MaxLength(64)
  ruleCode!: string;

  @IsEnum(ClinicalRuleTypes)
  ruleType!: ClinicalRuleType;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  titleAr!: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  titleEn!: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(3)
  @MaxLength(255)
  guidelineSource!: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  sourceVersion!: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  intendedPopulation!: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(10)
  clinicalRationaleAr!: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(10)
  clinicalRationaleEn!: string;

  @IsObject()
  parametersSchema!: Record<string, unknown>;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  knownLimitations?: string;
}

// 2. Approve CDS Rule (Medical Director / Specialty Lead)
export class ApproveClinicalRuleDto {
  @IsOptional()
  @IsISO8601()
  effectiveFrom?: string;

  @IsOptional()
  @IsISO8601()
  effectiveTo?: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  approvalNotes!: string;
}

// 3. Emergency Suspend CDS Rule
export class SuspendClinicalRuleDto {
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(15, { message: 'Emergency suspension justification must be at least 15 characters' })
  @MaxLength(4000)
  suspensionReason!: string;

  @IsOptional()
  @IsUUID()
  linkedIncidentId?: string;
}

// 4. Medical Order Preflight & Exception Override
export class MedicalOrderPreflightInputDto {
  @IsUUID()
  patientId!: string;

  @IsOptional()
  @IsUUID()
  encounterId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(255)
  drugOrProcedureCode!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(255)
  drugOrProcedureName!: string;

  @IsOptional()
  @IsString()
  route?: string;

  @IsOptional()
  @IsString()
  doseUnit?: string;

  @IsOptional()
  doseValue?: number;

  @IsOptional()
  patientAgeMonths?: number;

  @IsOptional()
  patientWeightKg?: number;

  @IsOptional()
  @IsBoolean()
  hasHyperbilirubinemia?: boolean;

  @IsOptional()
  @IsBoolean()
  hasCalciumIvTherapy?: boolean;

  @IsOptional()
  gestationalAgeWeeksAtBirth?: number;
}

export class SubmitOrderExceptionOverrideDto {
  @IsUUID()
  ruleGovernanceId!: string;

  @IsUUID()
  patientId!: string;

  @IsOptional()
  @IsUUID()
  encounterId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(255)
  prescribedDrugOrItem!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(32)
  alertSeverity!: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(20, { message: 'Clinical justification for high-risk override must be at least 20 characters' })
  @MaxLength(4000)
  clinicalJustification!: string;

  @IsOptional()
  @IsBoolean()
  isNonOverridableHardStop?: boolean;
}

// 5. Software Safety Vigilance & Medical Device Incidents
export class ReportSoftwareVigilanceDto {
  @IsString()
  @MinLength(2)
  @MaxLength(128)
  softwareModule!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(64)
  softwareVersion!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  clinicalRuleCode?: string;

  @IsOptional()
  @IsUUID()
  incidentId?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(64)
  hazardClassification!: string;

  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  potentialPatientHarm!: string;

  @IsOptional()
  @IsEnum(MedicalDeviceReportabilities)
  deviceReportability?: MedicalDeviceReportability;

  @IsOptional()
  @IsISO8601()
  regulatoryReportingDeadline?: string;
}

export class ReviewSoftwareVigilanceDto {
  @IsEnum(VigilanceReportStatuses)
  status!: VigilanceReportStatus;

  @IsEnum(MedicalDeviceReportabilities)
  deviceReportability!: MedicalDeviceReportability;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MaxLength(4000)
  investigationSummary?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MaxLength(4000)
  rootCauseAnalysis?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MaxLength(4000)
  correctiveActionPlan?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value)
  @IsString()
  @MaxLength(4000)
  preventiveActionPlan?: string;
}
