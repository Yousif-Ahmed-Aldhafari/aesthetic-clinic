-- Migration 048: Clinical Rule Governance, Medical Order Exceptions, and Software Safety Vigilance
-- Phase 10 Step 10.3: Clinical Governance Hardening & Patient Safety Vigilance

-- 1. Create Enums
DO $$ BEGIN
  CREATE TYPE "ClinicalRuleState" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'SUSPENDED', 'RETIRED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "ClinicalRuleType" AS ENUM (
    'OBSTETRIC_DATING',
    'PREECLAMPSIA_ALERT',
    'PEDIATRIC_GROWTH',
    'PEDIATRIC_DOSING_SAFETY',
    'OPHTHALMIC_IOP_ALERT',
    'AUDIOMETRY_PTA',
    'ORTHOPEDIC_ROM',
    'PHYSIOTHERAPY_OUTCOME'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "VigilanceReportStatus" AS ENUM (
    'DETECTED',
    'TRIAGED',
    'UNDER_INVESTIGATION',
    'REPORTABILITY_REVIEW',
    'APPROVED_FOR_REPORTING',
    'REPORTED_EXTERNALLY',
    'FOLLOW_UP',
    'CLOSED'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "MedicalDeviceReportability" AS ENUM (
    'NOT_REPORTABLE',
    'POTENTIAL_SERIOUS_THREAT',
    'DEATH_OR_SERIOUS_DETERIORATION',
    'NEAR_MISS_MALFUNCTION',
    'PERIODIC_SAFETY_UPDATE'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 2. Create ClinicalRuleGovernance Table
CREATE TABLE IF NOT EXISTS public."ClinicalRuleGovernance" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "clinicId" UUID NOT NULL,
  "ruleCode" VARCHAR(64) NOT NULL,
  "ruleType" "ClinicalRuleType" NOT NULL,
  "versionNumber" INTEGER NOT NULL DEFAULT 1,
  "state" "ClinicalRuleState" NOT NULL DEFAULT 'DRAFT',
  "titleAr" VARCHAR(255) NOT NULL,
  "titleEn" VARCHAR(255) NOT NULL,
  "guidelineSource" VARCHAR(255) NOT NULL,
  "sourceVersion" VARCHAR(64) NOT NULL,
  "intendedPopulation" VARCHAR(500) NOT NULL,
  "clinicalRationaleAr" TEXT NOT NULL,
  "clinicalRationaleEn" TEXT NOT NULL,
  "parametersSchema" JSONB NOT NULL,
  "knownLimitations" TEXT,
  "verificationDigest" VARCHAR(64) NOT NULL,
  "reviewedByMembershipId" UUID,
  "approvedByMembershipId" UUID,
  "suspendedByMembershipId" UUID,
  "suspensionReason" TEXT,
  "effectiveFrom" TIMESTAMPTZ(3),
  "effectiveTo" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ClinicalRuleGovernance_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClinicalRuleGovernance_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES public."Clinic"("id") ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT "ClinicalRuleGovernance_reviewedByMembershipId_fkey" FOREIGN KEY ("reviewedByMembershipId") REFERENCES public."ClinicMembership"("id") ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT "ClinicalRuleGovernance_approvedByMembershipId_fkey" FOREIGN KEY ("approvedByMembershipId") REFERENCES public."ClinicMembership"("id") ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT "ClinicalRuleGovernance_suspendedByMembershipId_fkey" FOREIGN KEY ("suspendedByMembershipId") REFERENCES public."ClinicMembership"("id") ON DELETE SET NULL ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "ClinicalRuleGovernance_clinicId_ruleCode_versionNumber_key" ON public."ClinicalRuleGovernance"("clinicId", "ruleCode", "versionNumber");
CREATE INDEX IF NOT EXISTS "ClinicalRuleGovernance_clinicId_ruleCode_state_idx" ON public."ClinicalRuleGovernance"("clinicId", "ruleCode", "state");

-- 3. Create ClinicalOrderExceptionOverride Table
CREATE TABLE IF NOT EXISTS public."ClinicalOrderExceptionOverride" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "clinicId" UUID NOT NULL,
  "ruleGovernanceId" UUID NOT NULL,
  "patientId" UUID NOT NULL,
  "encounterId" UUID,
  "prescribedDrugOrItem" VARCHAR(255) NOT NULL,
  "alertSeverity" VARCHAR(32) NOT NULL,
  "clinicalJustification" TEXT NOT NULL,
  "overridingDoctorMembershipId" UUID NOT NULL,
  "specialistReviewerMembershipId" UUID,
  "supervisorApprovalStatus" VARCHAR(32) NOT NULL DEFAULT 'APPROVED',
  "isNonOverridableHardStop" BOOLEAN NOT NULL DEFAULT false,
  "sha256Seal" VARCHAR(64) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ClinicalOrderExceptionOverride_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ClinicalOrderExceptionOverride_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES public."Clinic"("id") ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT "ClinicalOrderExceptionOverride_ruleGovernanceId_fkey" FOREIGN KEY ("ruleGovernanceId") REFERENCES public."ClinicalRuleGovernance"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ClinicalOrderExceptionOverride_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES public."Patient"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "ClinicalOrderExceptionOverride_overridingDoctorMembershipId_fkey" FOREIGN KEY ("overridingDoctorMembershipId") REFERENCES public."ClinicMembership"("id") ON DELETE RESTRICT ON UPDATE RESTRICT
);

CREATE INDEX IF NOT EXISTS "ClinicalOrderExceptionOverride_clinicId_patientId_ruleGovernanceId_idx" ON public."ClinicalOrderExceptionOverride"("clinicId", "patientId", "ruleGovernanceId");

-- 4. Create SoftwareVigilanceReport Table
CREATE TABLE IF NOT EXISTS public."SoftwareVigilanceReport" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "clinicId" UUID NOT NULL,
  "incidentId" UUID,
  "reportNumber" VARCHAR(64) NOT NULL,
  "status" "VigilanceReportStatus" NOT NULL DEFAULT 'DETECTED',
  "deviceReportability" "MedicalDeviceReportability" NOT NULL DEFAULT 'NOT_REPORTABLE',
  "softwareModule" VARCHAR(128) NOT NULL,
  "softwareVersion" VARCHAR(64) NOT NULL,
  "clinicalRuleCode" VARCHAR(64),
  "hazardClassification" VARCHAR(64) NOT NULL,
  "potentialPatientHarm" TEXT NOT NULL,
  "investigationSummary" TEXT,
  "rootCauseAnalysis" TEXT,
  "correctiveActionPlan" TEXT,
  "preventiveActionPlan" TEXT,
  "regulatoryReportingDeadline" TIMESTAMPTZ(3),
  "externalReportSubmissionId" VARCHAR(128),
  "externalSubmissionConfirmed" BOOLEAN NOT NULL DEFAULT false,
  "reviewedByMembershipId" UUID,
  "approvedForSubmissionByMembershipId" UUID,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "SoftwareVigilanceReport_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SoftwareVigilanceReport_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES public."Clinic"("id") ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT "SoftwareVigilanceReport_reviewedByMembershipId_fkey" FOREIGN KEY ("reviewedByMembershipId") REFERENCES public."ClinicMembership"("id") ON DELETE SET NULL ON UPDATE RESTRICT,
  CONSTRAINT "SoftwareVigilanceReport_approvedForSubmissionByMembershipId_fkey" FOREIGN KEY ("approvedForSubmissionByMembershipId") REFERENCES public."ClinicMembership"("id") ON DELETE SET NULL ON UPDATE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "SoftwareVigilanceReport_reportNumber_key" ON public."SoftwareVigilanceReport"("reportNumber");
CREATE INDEX IF NOT EXISTS "SoftwareVigilanceReport_clinicId_status_deviceReportability_idx" ON public."SoftwareVigilanceReport"("clinicId", "status", "deviceReportability");

-- 5. Row-Level Security (RLS) Configuration with Multi-Tenant Isolation Policies
DO $$ DECLARE t text; owner_name text:=current_user; pred text; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'ClinicalRuleGovernance',
    'ClinicalOrderExceptionOverride',
    'SoftwareVigilanceReport'
  ] LOOP
    pred:=format('CASE WHEN current_user=%L THEN false ELSE lamssa_security.context_allows("clinicId") END', owner_name);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS maintenance_owner ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_select ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_insert ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_update ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_delete ON public.%I', t);
    EXECUTE format('CREATE POLICY maintenance_owner ON public.%I FOR ALL TO %I USING (true) WITH CHECK (true)', t, owner_name);
    EXECUTE format('CREATE POLICY tenant_select ON public.%I FOR SELECT USING (%s)', t, pred);
    EXECUTE format('CREATE POLICY tenant_insert ON public.%I FOR INSERT WITH CHECK (%s)', t, pred);
    EXECUTE format('CREATE POLICY tenant_update ON public.%I FOR UPDATE USING (%s) WITH CHECK (%s)', t, pred, pred);
    EXECUTE format('CREATE POLICY tenant_delete ON public.%I FOR DELETE USING (false)', t);
  END LOOP;
END $$;

-- 6. Role Permissions & Grants
DO $$
DECLARE
  r text;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('lamssa_app', 'lamssa_runtime', 'lamssa_user') LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public."ClinicalRuleGovernance" TO %I', r);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public."ClinicalOrderExceptionOverride" TO %I', r);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public."SoftwareVigilanceReport" TO %I', r);
  END LOOP;
END $$;
