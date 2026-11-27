import { Injectable, Logger } from '@nestjs/common';
import type { VerifiedPrincipal } from '../prisma/verified-sessions.js';
import { ObservabilityRepository, type AlertQueryFilters } from '../prisma/observability.repository.js';
import type {
  DurableAlertInput,
  OperationalAlertRecord,
} from './observability.types.js';

@Injectable()
export class OperationalAlertService {
  private readonly logger = new Logger(OperationalAlertService.name);

  constructor(private readonly repo: ObservabilityRepository) {}

  async createOrUpdateAlert(input: DurableAlertInput): Promise<OperationalAlertRecord> {
    const alert = await this.repo.createOrUpdateAlert(input);
    this.logger.warn(`[OPERATIONAL_ALERT_${alert.severity}] ${alert.title} (${alert.id})`);
    return alert;
  }

  async acknowledgeAlert(
    alertId: string,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalAlertRecord> {
    const updated = await this.repo.acknowledgeAlert(alertId, proof, targetClinicId);
    this.logger.log(`Operational alert ${alertId} acknowledged`);
    return updated;
  }

  async resolveAlert(
    alertId: string,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalAlertRecord> {
    const updated = await this.repo.resolveAlert(alertId, proof, targetClinicId);
    this.logger.log(`Operational alert ${alertId} resolved`);
    return updated;
  }

  async listAlerts(
    proof: VerifiedPrincipal,
    targetClinicId?: string,
    filters?: AlertQueryFilters,
  ): Promise<OperationalAlertRecord[]> {
    return this.repo.listAlerts(proof, targetClinicId, filters);
  }

  async getAlertById(
    alertId: string,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalAlertRecord> {
    return this.repo.getAlertById(alertId, proof, targetClinicId);
  }
}
