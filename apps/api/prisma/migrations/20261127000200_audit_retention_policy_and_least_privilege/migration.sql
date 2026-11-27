-- Migration 047: Audit Retention Policy and Least Privilege Hardening
-- Phase 9 Step 9.6: Configurable Versioned Retention Policies and Audit Immutability Protection

-- 1. Create Enums
DO $$ BEGIN
  CREATE TYPE "RetentionPolicyStatus" AS ENUM ('DRAFT', 'APPROVED', 'SUPERSEDED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "RetentionTriggerType" AS ENUM ('RECORD_CREATION', 'LAST_TREATMENT', 'AGE_OF_MAJORITY');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- 2. Create AuditRetentionPolicy Table
CREATE TABLE IF NOT EXISTS public."AuditRetentionPolicy" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "clinicId" UUID,
  "jurisdiction" VARCHAR(16) NOT NULL,
  "recordCategory" "AuditRetentionCategory" NOT NULL,
  "approvedMinimumYears" INTEGER NOT NULL,
  "triggerType" "RetentionTriggerType" NOT NULL DEFAULT 'RECORD_CREATION',
  "approvingAuthority" VARCHAR(255) NOT NULL,
  "effectiveDate" TIMESTAMPTZ(3) NOT NULL,
  "legalBasis" TEXT NOT NULL,
  "applicableExceptions" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "destructionApprovalRequired" BOOLEAN NOT NULL DEFAULT true,
  "version" INTEGER NOT NULL DEFAULT 1,
  "status" "RetentionPolicyStatus" NOT NULL DEFAULT 'DRAFT',
  "approvedByUserId" UUID,
  "revisionHistory" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AuditRetentionPolicy_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AuditRetentionPolicy_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES public."Clinic"("id") ON DELETE CASCADE ON UPDATE RESTRICT
);

-- 3. Indexes & Constraints
CREATE UNIQUE INDEX IF NOT EXISTS "AuditRetentionPolicy_jurisdiction_recordCategory_version_clinicId_key"
  ON public."AuditRetentionPolicy"("jurisdiction", "recordCategory", "version", COALESCE("clinicId", '00000000-0000-0000-0000-000000000000'::uuid));

CREATE INDEX IF NOT EXISTS "AuditRetentionPolicy_clinicId_jurisdiction_recordCategory_status_idx"
  ON public."AuditRetentionPolicy"("clinicId", "jurisdiction", "recordCategory", "status");

-- 4. Enable & Force Row Level Security
ALTER TABLE public."AuditRetentionPolicy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."AuditRetentionPolicy" FORCE ROW LEVEL SECURITY;

DO $$ DECLARE owner_name text := current_user; pred text; write_pred text; BEGIN
  EXECUTE format('DROP POLICY IF EXISTS maintenance_owner ON public."AuditRetentionPolicy"');
  EXECUTE format('CREATE POLICY maintenance_owner ON public."AuditRetentionPolicy" FOR ALL TO %I USING (true) WITH CHECK (true)', owner_name);

  pred := format('CASE WHEN current_user = %L THEN false WHEN "clinicId" IS NULL THEN true ELSE lamssa_security.context_allows("clinicId") END', owner_name);
  write_pred := format('CASE WHEN current_user = %L THEN true WHEN "clinicId" IS NULL THEN false ELSE lamssa_security.context_allows("clinicId") END', owner_name);

  EXECUTE format('DROP POLICY IF EXISTS tenant_select ON public."AuditRetentionPolicy"');
  EXECUTE format('CREATE POLICY tenant_select ON public."AuditRetentionPolicy" FOR SELECT USING (%s)', pred);

  EXECUTE format('DROP POLICY IF EXISTS tenant_insert ON public."AuditRetentionPolicy"');
  EXECUTE format('CREATE POLICY tenant_insert ON public."AuditRetentionPolicy" FOR INSERT WITH CHECK (%s)', write_pred);

  EXECUTE format('DROP POLICY IF EXISTS tenant_update ON public."AuditRetentionPolicy"');
  EXECUTE format('CREATE POLICY tenant_update ON public."AuditRetentionPolicy" FOR UPDATE USING (%s) WITH CHECK (%s)', pred, pred);

  EXECUTE format('DROP POLICY IF EXISTS tenant_delete ON public."AuditRetentionPolicy"');
  EXECUTE format('CREATE POLICY tenant_delete ON public."AuditRetentionPolicy" FOR DELETE USING (false)');
END $$;

-- 5. Least Privilege Hardening: Revoke Unneeded Permissions from Runtime Roles
DO $$ DECLARE r text; BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('lamssa_app', 'lamssa_runtime', 'lamssa_dev_app', 'lamssa_test_app') LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE ON public."AuditRetentionPolicy" TO %I', r);
    -- Revoke DELETE privilege from runtime roles on immutable audit and compliance tables
    EXECUTE format('REVOKE DELETE ON public."AuditArchiveCheckpoint", public."AuditLegalHold", public."AuditRetentionPolicy" FROM %I', r);
  END LOOP;
END $$;

-- 6. Seed Baseline Approved Statutory Policies for Saudi Arabia (SA)
INSERT INTO public."AuditRetentionPolicy" (
  "id", "clinicId", "jurisdiction", "recordCategory", "approvedMinimumYears", "triggerType",
  "approvingAuthority", "effectiveDate", "legalBasis", "applicableExceptions",
  "destructionApprovalRequired", "version", "status", "createdAt", "updatedAt"
) VALUES
  (
    gen_random_uuid(), NULL, 'SA', 'ADULT', 10, 'RECORD_CREATION',
    'Saudi Ministry of Health & Saudi Health Council', '2024-01-01T00:00:00Z',
    'Executive Regulations of Healthcare Practice Law and Medical Record Archiving Standard No. 42',
    ARRAY['Active medical malpractice litigation', 'Ongoing clinical investigation', 'Patient written objection'],
    true, 1, 'APPROVED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  ),
  (
    gen_random_uuid(), NULL, 'SA', 'PEDIATRIC', 28, 'AGE_OF_MAJORITY',
    'Saudi Ministry of Health & Child Protection Law', '2024-01-01T00:00:00Z',
    'Child Protection Law Royal Decree M/14 Article 13 & MOH Pediatric Record Policy (Age of majority 18y + 10y statutory limit)',
    ARRAY['Congenital conditions under active treatment', 'Guardianship disputes', 'Child developmental monitoring'],
    true, 1, 'APPROVED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  ),
  (
    gen_random_uuid(), NULL, 'SA', 'OBSTETRIC', 25, 'RECORD_CREATION',
    'Saudi Health Council & Maternal Safety Commission', '2024-01-01T00:00:00Z',
    'Saudi Maternal & Perinatal Health Record Governance Directive 1441-A (Preservation until child reaches adulthood plus limitation period)',
    ARRAY['Perinatal hypoxic brain injury claims', 'Severe maternal morbidity review', 'Active malpractice notice'],
    true, 1, 'APPROVED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  ),
  (
    gen_random_uuid(), NULL, 'SA', 'FINANCIAL', 10, 'RECORD_CREATION',
    'Zakat, Tax and Customs Authority (ZATCA)', '2022-01-01T00:00:00Z',
    'ZATCA VAT Implementing Regulations Article 66 and Corporate Commercial Law for Books of Account',
    ARRAY['Tax audits under appeal', 'Unsettled insurance clawbacks', 'Judicial accounting holds'],
    true, 1, 'APPROVED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  ),
  (
    gen_random_uuid(), NULL, 'SA', 'SECURITY', 3, 'RECORD_CREATION',
    'National Data Management Office (NDMO)', '2023-01-01T00:00:00Z',
    'NDMO National Data Governance Standards Section 5.3 (System and Access Audit Log Retention)',
    ARRAY['Active security incident investigation', 'Forensic breach analysis'],
    true, 1, 'APPROVED', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
  )
ON CONFLICT DO NOTHING;
