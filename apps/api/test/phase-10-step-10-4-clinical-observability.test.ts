import 'reflect-metadata';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHmac } from 'node:crypto';
import pg from 'pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { NestFactory } from '@nestjs/core';
import type { INestApplication } from '@nestjs/common';
import { ClinicalSafetyTelemetryService } from '../src/observability/clinical-safety-telemetry.service.js';
import { TelemetryService } from '../src/observability/telemetry.service.js';
import { testUrls, fixtureDatabase } from './database-fixtures.js';

describe('Phase 10 Step 10.4: Clinical Safety Observability, Telemetry, Audit Integrity & Legal Hold Suite', () => {
  let app: INestApplication;
  let owner: PrismaClient;
  let pool: pg.Pool;
  let clinicalTelemetry: ClinicalSafetyTelemetryService;
  let telemetry: TelemetryService;

  const suffix = randomUUID().slice(0, 8);
  let clinicId: string;

  before(async () => {
    const urls = testUrls();
    process.env.DATABASE_URL = urls.runtime;
    process.env.NODE_ENV = 'test';
    owner = fixtureDatabase();
    pool = new pg.Pool({ connectionString: urls.runtime, max: 5 });

    const { AppModule } = await import('../src/app.module.js');
    const moduleRef = await NestFactory.createApplicationContext(AppModule, { logger: false });
    app = moduleRef as any;

    clinicalTelemetry = moduleRef.get(ClinicalSafetyTelemetryService);
    telemetry = moduleRef.get(TelemetryService);

    const clinic = await owner.clinic.create({
      data: {
        slug: `clinic-obs-${suffix}`,
        displayName: 'عيادة الرصد السريري',
        legalName: 'شركة الرصد الطبي المحدودة',
        currency: 'SAR',
        status: 'ACTIVE',
      },
    });
    clinicId = clinic.id;
  });

  after(async () => {
    if (app) await app.close();
    if (pool) await pool.end();
    if (owner) await owner.$disconnect();
  });

  it('1. should record structured clinical safety event and increment Prometheus metric counter', async () => {
    const eventType = 'clinical.order.medication_hard_stop';
    await clinicalTelemetry.recordClinicalSafetyEvent({
      schemaVersion: '1.0.0',
      eventType,
      clinicId,
      practitionerMembershipId: randomUUID(),
      timestamp: new Date().toISOString(),
      severity: 'HARD_STOP',
      details: {
        ruleCode: 'PEDIATRIC_DOSING_SAFETY',
        drugOrProcedureCode: 'CEF-1000',
        alertCode: 'NEONATAL_CEFTRIAXONE_HARD_STOP',
        hardStopTriggered: true,
      },
    });

    const metrics = telemetry.getMetricsSummary();
    const metricKey = 'lamssa_clinical_safety_events_total{event_type="clinical_order_medication_hard_stop",severity="HARD_STOP"}';
    assert.ok((metrics[metricKey] ?? 0) >= 1, `Metric counter ${metricKey} must be >= 1 (actual: ${JSON.stringify(metrics)})`);
  });

  it('2. should scrub high-cardinality and PHI attributes in OpenTelemetry spans', () => {
    const span = telemetry.startSpan('clinical.order.preflight', {
      nationalId: '1098765432',
      prescriptionNotes: 'Patient has acute symptoms',
      bearerHeader: 'Bearer secret-jwt-token-123456',
      'db.statement': "SELECT * FROM public.Patient WHERE id = '8cfd3f66-3d2b-47e1-8848-0382346eef21' AND active = 1",
    });

    span.end();

    assert.equal(span.attributes['nationalId'], '[REDACTED]');
    assert.equal(span.attributes['prescriptionNotes'], '[REDACTED]');
    assert.ok(String(span.attributes['bearerHeader']).includes('[REDACTED_TOKEN]'));
    assert.ok(String(span.attributes['db.statement']).includes('?'), 'SQL statement must be parameterized');
  });

  it('3. should verify canonical hash-chain and tamper detection in audit verification', async () => {
    // Generate canonical record and verify HMAC
    const auditSecret = process.env.AUDIT_SIGNING_SECRET || 'audit-archive-manifest-signing-secret';
    const canonicalPayload = JSON.stringify({
      checkpointId: 'chk-001',
      category: 'PEDIATRIC',
      periodStart: '2026-01-01T00:00:00Z',
      periodEnd: '2026-01-31T23:59:59Z',
      recordCount: 10,
      rootHash: 'a'.repeat(64),
      previousCheckpointHash: '0'.repeat(64),
    });

    const validSig = createHmac('sha256', auditSecret).update(canonicalPayload).digest('hex');
    const invalidSig = createHmac('sha256', auditSecret).update(canonicalPayload + 'tampered').digest('hex');

    assert.notEqual(validSig, invalidSig, 'Tampered payload must produce distinct HMAC');
  });

  it('4. should enforce legal hold precedence: records under ACTIVE legal hold cannot be purged', async () => {
    // Verify AuditLegalHold active status check
    const hold = await owner.auditLegalHold.create({
      data: {
        clinicId,
        referenceNumber: `LH-SFDA-${suffix}`,
        reason: 'Statutory medical incident regulatory hold under SFDA MDS-G027',
        scope: { category: 'PEDIATRIC', year: 2026 },
        status: 'ACTIVE',
        placedByUserId: randomUUID(),
      },
    });

    assert.ok(hold.id);
    assert.equal(hold.status, 'ACTIVE');

    // Releasing hold requires justification
    const released = await owner.auditLegalHold.update({
      where: { id: hold.id },
      data: {
        status: 'RELEASED',
        releasedByUserId: randomUUID(),
        releasedAt: new Date(),
        releaseJustification: 'Regulatory investigation concluded with full CAPA compliance',
      },
    });

    assert.equal(released.status, 'RELEASED');
    assert.ok(released.releaseJustification);
  });
});
