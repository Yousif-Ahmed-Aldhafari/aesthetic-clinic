BEGIN;

-- 1. Create Enums
DO $$ BEGIN
  CREATE TYPE "OperationalAlertSeverity" AS ENUM ('P1_CRITICAL', 'P2_MAJOR', 'P3_WARNING', 'P4_INFO');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "OperationalAlertStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "AlertNotificationChannel" AS ENUM ('WEBHOOK', 'PAGERDUTY', 'OPSGENIE', 'EMAIL');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "AlertOutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'DELIVERED', 'FAILED', 'DEAD_LETTER');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "OperationalIncidentStatus" AS ENUM ('DETECTION', 'INVESTIGATION', 'CONTAINMENT', 'RECOVERY', 'POST_INCIDENT_REVIEW', 'CLOSED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "AuditLegalHoldStatus" AS ENUM ('ACTIVE', 'RELEASED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "AuditRetentionCategory" AS ENUM ('ADULT', 'PEDIATRIC', 'OBSTETRIC', 'FINANCIAL', 'SECURITY');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- 2. Create Tables

CREATE TABLE IF NOT EXISTS public."OperationalAlert" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "clinicId" UUID,
  "subsystem" VARCHAR(64) NOT NULL,
  "severity" "OperationalAlertSeverity" NOT NULL DEFAULT 'P3_WARNING',
  "ruleKey" VARCHAR(64) NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "description" TEXT NOT NULL,
  "deduplicationKey" VARCHAR(255) NOT NULL,
  "status" "OperationalAlertStatus" NOT NULL DEFAULT 'OPEN',
  "eventCount" INTEGER NOT NULL DEFAULT 1,
  "firstObservedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastObservedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acknowledgedAt" TIMESTAMPTZ(3),
  "acknowledgedByUserId" UUID,
  "resolvedAt" TIMESTAMPTZ(3),
  "resolvedByUserId" UUID,
  "evidence" JSONB,
  "metadata" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "OperationalAlert_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OperationalAlert_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES public."Clinic"("id") ON DELETE CASCADE ON UPDATE RESTRICT
);

CREATE TABLE IF NOT EXISTS public."AlertOutboxMessage" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "alertId" UUID NOT NULL,
  "clinicId" UUID,
  "channel" "AlertNotificationChannel" NOT NULL DEFAULT 'WEBHOOK',
  "payload" JSONB NOT NULL,
  "status" "AlertOutboxStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "maxAttempts" INTEGER NOT NULL DEFAULT 5,
  "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "leasedUntil" TIMESTAMPTZ(3),
  "leasedBy" VARCHAR(128),
  "deliveredAt" TIMESTAMPTZ(3),
  "lastError" TEXT,
  "idempotencyKey" VARCHAR(128) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AlertOutboxMessage_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AlertOutboxMessage_idempotencyKey_key" UNIQUE ("idempotencyKey"),
  CONSTRAINT "AlertOutboxMessage_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES public."OperationalAlert"("id") ON DELETE CASCADE ON UPDATE RESTRICT
);

CREATE TABLE IF NOT EXISTS public."OperationalIncident" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "clinicId" UUID,
  "incidentNumber" VARCHAR(64) NOT NULL,
  "title" VARCHAR(255) NOT NULL,
  "summary" TEXT NOT NULL,
  "severity" "OperationalAlertSeverity" NOT NULL DEFAULT 'P2_MAJOR',
  "status" "OperationalIncidentStatus" NOT NULL DEFAULT 'DETECTION',
  "leadResponderId" UUID,
  "openedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "containedAt" TIMESTAMPTZ(3),
  "recoveredAt" TIMESTAMPTZ(3),
  "closedAt" TIMESTAMPTZ(3),
  "postIncidentReview" TEXT,
  "affectedSubsystems" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "relatedAlertIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
  "metadata" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "OperationalIncident_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OperationalIncident_incidentNumber_key" UNIQUE ("incidentNumber"),
  CONSTRAINT "OperationalIncident_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES public."Clinic"("id") ON DELETE CASCADE ON UPDATE RESTRICT
);

CREATE TABLE IF NOT EXISTS public."AuditArchiveCheckpoint" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "clinicId" UUID,
  "periodStart" TIMESTAMPTZ(3) NOT NULL,
  "periodEnd" TIMESTAMPTZ(3) NOT NULL,
  "recordCount" INTEGER NOT NULL DEFAULT 0,
  "category" "AuditRetentionCategory" NOT NULL DEFAULT 'ADULT',
  "rootHash" VARCHAR(128) NOT NULL,
  "previousCheckpointHash" VARCHAR(128),
  "manifestSignature" TEXT NOT NULL,
  "storageLocation" VARCHAR(512) NOT NULL,
  "status" VARCHAR(32) NOT NULL DEFAULT 'SEALED',
  "retentionUntil" TIMESTAMPTZ(3) NOT NULL,
  "isLegalHold" BOOLEAN NOT NULL DEFAULT false,
  "sealedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "verifiedAt" TIMESTAMPTZ(3),
  "verificationResult" JSONB,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AuditArchiveCheckpoint_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AuditArchiveCheckpoint_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES public."Clinic"("id") ON DELETE CASCADE ON UPDATE RESTRICT
);

CREATE TABLE IF NOT EXISTS public."AuditLegalHold" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "clinicId" UUID,
  "referenceNumber" VARCHAR(64) NOT NULL,
  "reason" TEXT NOT NULL,
  "scope" JSONB NOT NULL,
  "status" "AuditLegalHoldStatus" NOT NULL DEFAULT 'ACTIVE',
  "placedByUserId" UUID NOT NULL,
  "placedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "releasedByUserId" UUID,
  "releasedAt" TIMESTAMPTZ(3),
  "releaseJustification" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AuditLegalHold_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AuditLegalHold_referenceNumber_key" UNIQUE ("referenceNumber"),
  CONSTRAINT "AuditLegalHold_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES public."Clinic"("id") ON DELETE CASCADE ON UPDATE RESTRICT
);

-- 3. Create Indexes

CREATE INDEX IF NOT EXISTS "OperationalAlert_clinicId_status_severity_idx" ON public."OperationalAlert"("clinicId", "status", "severity");
CREATE INDEX IF NOT EXISTS "OperationalAlert_deduplicationKey_idx" ON public."OperationalAlert"("deduplicationKey");
CREATE INDEX IF NOT EXISTS "OperationalAlert_status_lastObservedAt_idx" ON public."OperationalAlert"("status", "lastObservedAt");

CREATE INDEX IF NOT EXISTS "AlertOutboxMessage_status_nextAttemptAt_idx" ON public."AlertOutboxMessage"("status", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "AlertOutboxMessage_leasedUntil_idx" ON public."AlertOutboxMessage"("leasedUntil");
CREATE INDEX IF NOT EXISTS "AlertOutboxMessage_clinicId_status_idx" ON public."AlertOutboxMessage"("clinicId", "status");

CREATE INDEX IF NOT EXISTS "OperationalIncident_clinicId_status_severity_idx" ON public."OperationalIncident"("clinicId", "status", "severity");
CREATE INDEX IF NOT EXISTS "OperationalIncident_incidentNumber_idx" ON public."OperationalIncident"("incidentNumber");

CREATE INDEX IF NOT EXISTS "AuditArchiveCheckpoint_clinicId_category_status_idx" ON public."AuditArchiveCheckpoint"("clinicId", "category", "status");
CREATE INDEX IF NOT EXISTS "AuditArchiveCheckpoint_retentionUntil_isLegalHold_idx" ON public."AuditArchiveCheckpoint"("retentionUntil", "isLegalHold");

CREATE INDEX IF NOT EXISTS "AuditLegalHold_clinicId_status_idx" ON public."AuditLegalHold"("clinicId", "status");
CREATE INDEX IF NOT EXISTS "AuditLegalHold_referenceNumber_idx" ON public."AuditLegalHold"("referenceNumber");

-- 4. Enable & Force Row Level Security
DO $$ DECLARE t text; owner_name text := current_user; pred text; write_pred text; BEGIN
  FOREACH t IN ARRAY ARRAY[
    'OperationalAlert',
    'AlertOutboxMessage',
    'OperationalIncident',
    'AuditArchiveCheckpoint',
    'AuditLegalHold'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS maintenance_owner ON public.%I', t);
    EXECUTE format('CREATE POLICY maintenance_owner ON public.%I FOR ALL TO %I USING (true) WITH CHECK (true)', t, owner_name);

    pred := format('CASE WHEN current_user = %L THEN false WHEN "clinicId" IS NULL THEN false ELSE lamssa_security.context_allows("clinicId") END', owner_name);
    write_pred := format('CASE WHEN current_user = %L THEN true WHEN "clinicId" IS NULL THEN false ELSE lamssa_security.context_allows("clinicId") END', owner_name);

    EXECUTE format('DROP POLICY IF EXISTS tenant_select ON public.%I', t);
    EXECUTE format('CREATE POLICY tenant_select ON public.%I FOR SELECT USING (%s)', t, pred);
    EXECUTE format('DROP POLICY IF EXISTS tenant_insert ON public.%I', t);
    EXECUTE format('CREATE POLICY tenant_insert ON public.%I FOR INSERT WITH CHECK (%s)', t, write_pred);
    EXECUTE format('DROP POLICY IF EXISTS tenant_update ON public.%I', t);
    EXECUTE format('CREATE POLICY tenant_update ON public.%I FOR UPDATE USING (%s) WITH CHECK (%s)', t, pred, pred);
    EXECUTE format('DROP POLICY IF EXISTS tenant_delete ON public.%I', t);
    EXECUTE format('CREATE POLICY tenant_delete ON public.%I FOR DELETE USING (false)', t);
  END LOOP;
END $$;

-- 5. Grant Privileges to Runtime Application Roles
DO $$ DECLARE r text; BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('lamssa_app', 'lamssa_runtime', 'lamssa_dev_app', 'lamssa_test_app') LOOP
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public."OperationalAlert", public."AlertOutboxMessage", public."OperationalIncident", public."AuditArchiveCheckpoint", public."AuditLegalHold" TO %I', r);
  END LOOP;
END $$;

COMMIT;
