import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from './prisma.service.js';
import { VerifiedSessions, type VerifiedPrincipal } from './verified-sessions.js';
import type {
  DurableAlertInput,
  OperationalAlertRecord,
  OperationalAlertSeverity,
  OperationalAlertStatus,
  AlertNotificationChannel,
  AlertOutboxStatus,
  OutboxMessageRecord,
  OperationalIncidentRecord,
  OperationalIncidentStatus,
  IncidentCreationInput,
} from '../observability/observability.types.js';
import { redactSensitiveData } from '../observability/redact.js';

export interface AlertQueryFilters {
  status?: OperationalAlertStatus;
  severity?: OperationalAlertSeverity;
  subsystem?: string;
  limit?: number;
  offset?: number;
}

@Injectable()
export class ObservabilityRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly verifiedSessions: VerifiedSessions,
  ) {}

  async createOrUpdateAlert(input: DurableAlertInput): Promise<OperationalAlertRecord> {
    const scrubbedTitle = redactSensitiveData(input.title) as string;
    const scrubbedDescription = redactSensitiveData(input.description) as string;
    const scrubbedEvidence = input.evidence ? (redactSensitiveData(input.evidence) as Record<string, unknown>) : null;
    const scrubbedMetadata = input.metadata ? (redactSensitiveData(input.metadata) as Record<string, unknown>) : null;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.operationalAlert.findFirst({
        where: {
          deduplicationKey: input.deduplicationKey,
          ...(input.clinicId ? { clinicId: input.clinicId } : { clinicId: null }),
        },
        orderBy: { lastObservedAt: 'desc' },
      });

      const now = new Date();

      if (existing) {
        if (existing.status === 'OPEN' || existing.status === 'ACKNOWLEDGED') {
          const updated = await tx.operationalAlert.update({
            where: { id: existing.id },
            data: {
              eventCount: { increment: 1 },
              lastObservedAt: now,
              severity: input.severity,
              evidence: scrubbedEvidence as Prisma.InputJsonValue ?? undefined,
              metadata: scrubbedMetadata as Prisma.InputJsonValue ?? undefined,
            },
          });
          return this.mapAlert(updated);
        } else if (existing.status === 'RESOLVED') {
          const reopened = await tx.operationalAlert.update({
            where: { id: existing.id },
            data: {
              status: 'OPEN',
              eventCount: { increment: 1 },
              lastObservedAt: now,
              resolvedAt: null,
              resolvedByUserId: null,
              severity: input.severity,
              evidence: scrubbedEvidence as Prisma.InputJsonValue ?? undefined,
              metadata: scrubbedMetadata as Prisma.InputJsonValue ?? undefined,
            },
          });

          await this.enqueueOutboxMessage(tx, reopened);
          return this.mapAlert(reopened);
        }
      }

      const created = await tx.operationalAlert.create({
        data: {
          id: randomUUID(),
          clinicId: input.clinicId ?? null,
          subsystem: input.subsystem,
          severity: input.severity,
          ruleKey: input.ruleKey,
          title: scrubbedTitle,
          description: scrubbedDescription,
          deduplicationKey: input.deduplicationKey,
          status: 'OPEN',
          eventCount: 1,
          firstObservedAt: now,
          lastObservedAt: now,
          evidence: scrubbedEvidence as Prisma.InputJsonValue ?? undefined,
          metadata: scrubbedMetadata as Prisma.InputJsonValue ?? undefined,
        },
      });

      await this.enqueueOutboxMessage(tx, created);
      return this.mapAlert(created);
    });
  }

  private async enqueueOutboxMessage(
    tx: Prisma.TransactionClient,
    alert: { id: string; clinicId: string | null; subsystem: string; severity: OperationalAlertSeverity; ruleKey: string; title: string; description: string; firstObservedAt: Date; lastObservedAt: Date; eventCount: number; metadata: unknown; evidence: unknown },
  ): Promise<void> {
    const channels: AlertNotificationChannel[] = ['WEBHOOK'];
    if (alert.severity === 'P1_CRITICAL') {
      channels.push('PAGERDUTY');
    }

    for (const channel of channels) {
      const idempotencyKey = `alert:${alert.id}:${channel}:${alert.eventCount}:${alert.lastObservedAt.getTime()}`;
      await tx.alertOutboxMessage.create({
        data: {
          id: randomUUID(),
          alertId: alert.id,
          clinicId: alert.clinicId,
          channel,
          status: 'PENDING',
          attempts: 0,
          maxAttempts: 5,
          nextAttemptAt: new Date(),
          idempotencyKey,
          payload: {
            alertId: alert.id,
            clinicId: alert.clinicId,
            subsystem: alert.subsystem,
            severity: alert.severity,
            ruleKey: alert.ruleKey,
            title: alert.title,
            description: alert.description,
            firstObservedAt: alert.firstObservedAt.toISOString(),
            lastObservedAt: alert.lastObservedAt.toISOString(),
            eventCount: alert.eventCount,
            metadata: alert.metadata,
          } as Prisma.InputJsonValue,
        },
      });
    }
  }

  async acknowledgeAlert(
    alertId: string,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalAlertRecord> {
    const user = this.verifiedSessions.require(proof);
    const alert = await this.prisma.operationalAlert.findUnique({ where: { id: alertId } });
    if (!alert) throw new NotFoundException('Operational alert not found');

    if (alert.clinicId) {
      if (targetClinicId && alert.clinicId !== targetClinicId) {
        throw new ForbiddenException('Cross-tenant alert modification denied');
      }
    } else if (targetClinicId) {
      throw new ForbiddenException('Platform alert cannot be modified via tenant context');
    }

    const updated = await this.prisma.operationalAlert.update({
      where: { id: alertId },
      data: {
        status: 'ACKNOWLEDGED',
        acknowledgedAt: new Date(),
        acknowledgedByUserId: user.userId,
      },
    });

    return this.mapAlert(updated);
  }

  async resolveAlert(
    alertId: string,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalAlertRecord> {
    const user = this.verifiedSessions.require(proof);
    const alert = await this.prisma.operationalAlert.findUnique({ where: { id: alertId } });
    if (!alert) throw new NotFoundException('Operational alert not found');

    if (alert.clinicId) {
      if (targetClinicId && alert.clinicId !== targetClinicId) {
        throw new ForbiddenException('Cross-tenant alert modification denied');
      }
    } else if (targetClinicId) {
      throw new ForbiddenException('Platform alert cannot be modified via tenant context');
    }

    const updated = await this.prisma.operationalAlert.update({
      where: { id: alertId },
      data: {
        status: 'RESOLVED',
        resolvedAt: new Date(),
        resolvedByUserId: user.userId,
      },
    });

    return this.mapAlert(updated);
  }

  async listAlerts(
    _proof: VerifiedPrincipal,
    targetClinicId?: string,
    filters?: AlertQueryFilters,
  ): Promise<OperationalAlertRecord[]> {
    const where: Prisma.OperationalAlertWhereInput = {};

    if (targetClinicId) {
      where.clinicId = targetClinicId;
    }

    if (filters?.status) where.status = filters.status;
    if (filters?.severity) where.severity = filters.severity;
    if (filters?.subsystem) where.subsystem = filters.subsystem;

    const alerts = await this.prisma.operationalAlert.findMany({
      where,
      orderBy: { lastObservedAt: 'desc' },
      take: filters?.limit ?? 50,
      skip: filters?.offset ?? 0,
    });

    return alerts.map((a) => this.mapAlert(a));
  }

  async getAlertById(
    alertId: string,
    _proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalAlertRecord> {
    const alert = await this.prisma.operationalAlert.findUnique({ where: { id: alertId } });
    if (!alert) throw new NotFoundException('Operational alert not found');

    if (targetClinicId && alert.clinicId !== targetClinicId) {
      throw new ForbiddenException('Cross-tenant alert access denied');
    }

    return this.mapAlert(alert);
  }

  async leaseOutboxBatch(workerId: string, leaseDurationMs: number, batchSize = 10): Promise<OutboxMessageRecord[]> {
    const now = new Date();
    const leaseExpiry = new Date(now.getTime() + leaseDurationMs);

    return this.prisma.$transaction(async (tx) => {
      let candidateIds: string[];

      if (typeof (tx as any).$queryRaw === 'function') {
        const eligible = await (tx as any).$queryRaw<Array<{ id: string }>>`
          SELECT id FROM "AlertOutboxMessage"
          WHERE status IN ('PENDING'::"AlertOutboxStatus", 'FAILED'::"AlertOutboxStatus", 'PROCESSING'::"AlertOutboxStatus")
            AND "nextAttemptAt" <= ${now}
            AND ("leasedUntil" IS NULL OR "leasedUntil" < ${now})
          ORDER BY "nextAttemptAt" ASC
          LIMIT ${batchSize}
          FOR UPDATE SKIP LOCKED
        `;

        if (eligible.length === 0) return [];
        candidateIds = eligible.map((c: { id: string }) => c.id);

        await tx.alertOutboxMessage.updateMany({
          where: { id: { in: candidateIds } },
          data: {
            status: 'PROCESSING',
            leasedUntil: leaseExpiry,
            leasedBy: workerId,
          },
        });

        const updated = await tx.alertOutboxMessage.findMany({
          where: { id: { in: candidateIds } },
          orderBy: { nextAttemptAt: 'asc' },
        });

        return updated.map((c) => this.mapOutbox(c));
      } else {
        const candidates = await tx.alertOutboxMessage.findMany({
          where: {
            status: { in: ['PENDING', 'FAILED', 'PROCESSING'] },
            nextAttemptAt: { lte: now },
            OR: [
              { leasedUntil: null },
              { leasedUntil: { lt: now } },
            ],
          },
          take: batchSize,
          orderBy: { nextAttemptAt: 'asc' },
        });

        if (candidates.length === 0) return [];
        candidateIds = candidates.map((c) => c.id);

        await tx.alertOutboxMessage.updateMany({
          where: { id: { in: candidateIds } },
          data: {
            status: 'PROCESSING',
            leasedUntil: leaseExpiry,
            leasedBy: workerId,
          },
        });

        return candidates.map((c) => ({
          ...this.mapOutbox(c),
          status: 'PROCESSING' as const,
          leasedUntil: leaseExpiry.toISOString(),
          leasedBy: workerId,
        }));
      }
    });
  }

  async markOutboxDelivered(id: string, workerId?: string): Promise<boolean> {
    const where: Prisma.AlertOutboxMessageWhereInput = { id };
    if (workerId) {
      where.leasedBy = workerId;
    }
    const result = await this.prisma.alertOutboxMessage.updateMany({
      where,
      data: {
        status: 'DELIVERED',
        deliveredAt: new Date(),
        leasedUntil: null,
        leasedBy: null,
        lastError: null,
      },
    });
    return result.count > 0;
  }

  async markOutboxFailed(
    id: string,
    attempts: number,
    nextAttemptAt: Date,
    lastError: string,
    workerId?: string,
  ): Promise<boolean> {
    const where: Prisma.AlertOutboxMessageWhereInput = { id };
    if (workerId) {
      where.leasedBy = workerId;
    }
    const result = await this.prisma.alertOutboxMessage.updateMany({
      where,
      data: {
        status: 'FAILED',
        attempts,
        nextAttemptAt,
        leasedUntil: null,
        leasedBy: null,
        lastError,
      },
    });
    return result.count > 0;
  }

  async markOutboxDeadLetter(id: string, errorReason: string, workerId?: string): Promise<boolean> {
    const where: Prisma.AlertOutboxMessageWhereInput = { id };
    if (workerId) {
      where.leasedBy = workerId;
    }
    const result = await this.prisma.alertOutboxMessage.updateMany({
      where,
      data: {
        status: 'DEAD_LETTER',
        leasedUntil: null,
        leasedBy: null,
        lastError: errorReason,
      },
    });
    return result.count > 0;
  }

  async recoverDeadLetter(id: string): Promise<void> {
    await this.prisma.alertOutboxMessage.update({
      where: { id },
      data: {
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: new Date(),
        leasedUntil: null,
        leasedBy: null,
        lastError: null,
      },
    });
  }

  async releaseOutboxLeases(workerId: string): Promise<number> {
    const result = await this.prisma.alertOutboxMessage.updateMany({
      where: {
        leasedBy: workerId,
        status: 'PROCESSING',
      },
      data: {
        status: 'PENDING',
        leasedUntil: null,
        leasedBy: null,
      },
    });
    return result.count;
  }

  async createIncident(
    input: IncidentCreationInput,
    proof: VerifiedPrincipal,
  ): Promise<OperationalIncidentRecord> {
    const user = this.verifiedSessions.require(proof);
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const count = await this.prisma.operationalIncident.count();
    const incidentNumber = `INC-OPS-${today}-${String(count + 1).padStart(3, '0')}`;

    const scrubbedTitle = redactSensitiveData(input.title) as string;
    const scrubbedSummary = redactSensitiveData(input.summary) as string;
    const scrubbedMetadata = input.metadata ? (redactSensitiveData(input.metadata) as Record<string, unknown>) : null;

    const created = await this.prisma.operationalIncident.create({
      data: {
        id: randomUUID(),
        clinicId: input.clinicId ?? null,
        incidentNumber,
        title: scrubbedTitle,
        summary: scrubbedSummary,
        severity: input.severity,
        status: 'DETECTION',
        leadResponderId: user.userId,
        affectedSubsystems: input.affectedSubsystems ?? [],
        relatedAlertIds: input.relatedAlertIds ?? [],
        metadata: scrubbedMetadata as Prisma.InputJsonValue ?? undefined,
      },
    });

    return this.mapIncident(created);
  }

  async updateIncidentStatus(
    incidentId: string,
    newStatus: OperationalIncidentStatus,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalIncidentRecord> {
    this.verifiedSessions.require(proof);
    const incident = await this.prisma.operationalIncident.findUnique({ where: { id: incidentId } });
    if (!incident) throw new NotFoundException('Operational incident not found');

    if (incident.clinicId && targetClinicId && incident.clinicId !== targetClinicId) {
      throw new ForbiddenException('Cross-tenant incident access denied');
    }

    const now = new Date();
    const updateData: Prisma.OperationalIncidentUpdateInput = { status: newStatus };
    if (newStatus === 'CONTAINMENT') updateData.containedAt = now;
    else if (newStatus === 'RECOVERY') updateData.recoveredAt = now;
    else if (newStatus === 'CLOSED') updateData.closedAt = now;

    const updated = await this.prisma.operationalIncident.update({
      where: { id: incidentId },
      data: updateData,
    });

    return this.mapIncident(updated);
  }

  async addPostIncidentReview(
    incidentId: string,
    pirNotes: string,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalIncidentRecord> {
    this.verifiedSessions.require(proof);
    const incident = await this.prisma.operationalIncident.findUnique({ where: { id: incidentId } });
    if (!incident) throw new NotFoundException('Operational incident not found');

    if (incident.clinicId && targetClinicId && incident.clinicId !== targetClinicId) {
      throw new ForbiddenException('Cross-tenant incident access denied');
    }

    const scrubbedPir = redactSensitiveData(pirNotes) as string;
    const updated = await this.prisma.operationalIncident.update({
      where: { id: incidentId },
      data: {
        postIncidentReview: scrubbedPir,
        status: 'POST_INCIDENT_REVIEW',
      },
    });

    return this.mapIncident(updated);
  }

  async listIncidents(
    _proof: VerifiedPrincipal,
    targetClinicId?: string,
    filters?: { status?: OperationalIncidentStatus; severity?: OperationalAlertSeverity },
  ): Promise<OperationalIncidentRecord[]> {
    const where: Prisma.OperationalIncidentWhereInput = {};
    if (targetClinicId) where.clinicId = targetClinicId;
    if (filters?.status) where.status = filters.status;
    if (filters?.severity) where.severity = filters.severity;

    const items = await this.prisma.operationalIncident.findMany({
      where,
      orderBy: { openedAt: 'desc' },
      take: 50,
    });

    return items.map((i) => this.mapIncident(i));
  }

  async getIncident(
    incidentId: string,
    _proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalIncidentRecord> {
    const incident = await this.prisma.operationalIncident.findUnique({ where: { id: incidentId } });
    if (!incident) throw new NotFoundException('Operational incident not found');

    if (targetClinicId && incident.clinicId && incident.clinicId !== targetClinicId) {
      throw new ForbiddenException('Cross-tenant incident access denied');
    }

    return this.mapIncident(incident);
  }

  private mapAlert(alert: any): OperationalAlertRecord {
    return {
      id: alert.id,
      clinicId: alert.clinicId,
      subsystem: alert.subsystem,
      severity: alert.severity,
      ruleKey: alert.ruleKey,
      title: alert.title,
      description: alert.description,
      deduplicationKey: alert.deduplicationKey,
      status: alert.status,
      eventCount: alert.eventCount,
      firstObservedAt: alert.firstObservedAt.toISOString(),
      lastObservedAt: alert.lastObservedAt.toISOString(),
      acknowledgedAt: alert.acknowledgedAt?.toISOString() ?? null,
      acknowledgedByUserId: alert.acknowledgedByUserId,
      resolvedAt: alert.resolvedAt?.toISOString() ?? null,
      resolvedByUserId: alert.resolvedByUserId,
      evidence: (alert.evidence as Record<string, unknown>) ?? null,
      metadata: (alert.metadata as Record<string, unknown>) ?? null,
      createdAt: alert.createdAt.toISOString(),
      updatedAt: alert.updatedAt.toISOString(),
    };
  }

  private mapOutbox(msg: any): OutboxMessageRecord {
    return {
      id: msg.id,
      alertId: msg.alertId,
      clinicId: msg.clinicId,
      channel: msg.channel as AlertNotificationChannel,
      payload: (msg.payload as Record<string, unknown>) ?? {},
      status: msg.status as AlertOutboxStatus,
      attempts: msg.attempts,
      maxAttempts: msg.maxAttempts,
      nextAttemptAt: msg.nextAttemptAt.toISOString(),
      leasedUntil: msg.leasedUntil?.toISOString() ?? null,
      leasedBy: msg.leasedBy,
      deliveredAt: msg.deliveredAt?.toISOString() ?? null,
      lastError: msg.lastError,
      idempotencyKey: msg.idempotencyKey,
      createdAt: msg.createdAt.toISOString(),
      updatedAt: msg.updatedAt.toISOString(),
    };
  }

  private mapIncident(incident: any): OperationalIncidentRecord {
    return {
      id: incident.id,
      clinicId: incident.clinicId,
      incidentNumber: incident.incidentNumber,
      title: incident.title,
      summary: incident.summary,
      severity: incident.severity,
      status: incident.status,
      leadResponderId: incident.leadResponderId,
      openedAt: (incident.openedAt ? new Date(incident.openedAt) : new Date()).toISOString(),
      containedAt: incident.containedAt ? new Date(incident.containedAt).toISOString() : null,
      recoveredAt: incident.recoveredAt ? new Date(incident.recoveredAt).toISOString() : null,
      closedAt: incident.closedAt ? new Date(incident.closedAt).toISOString() : null,
      postIncidentReview: incident.postIncidentReview,
      affectedSubsystems: incident.affectedSubsystems,
      relatedAlertIds: incident.relatedAlertIds,
      metadata: (incident.metadata as Record<string, unknown>) ?? null,
      createdAt: incident.createdAt.toISOString(),
      updatedAt: incident.updatedAt.toISOString(),
    };
  }
}
