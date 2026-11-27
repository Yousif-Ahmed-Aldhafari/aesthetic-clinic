import { Injectable, Logger } from '@nestjs/common';
import type { VerifiedPrincipal } from '../prisma/verified-sessions.js';
import { ObservabilityRepository } from '../prisma/observability.repository.js';
import type {
  IncidentCreationInput,
  OperationalIncidentRecord,
  OperationalIncidentStatus,
  OperationalAlertSeverity,
} from './observability.types.js';

@Injectable()
export class IncidentResponseService {
  private readonly logger = new Logger(IncidentResponseService.name);

  constructor(private readonly repo: ObservabilityRepository) {}

  async createIncident(
    input: IncidentCreationInput,
    proof: VerifiedPrincipal,
  ): Promise<OperationalIncidentRecord> {
    const created = await this.repo.createIncident(input, proof);
    this.logger.warn(`Operational incident declared: ${created.incidentNumber} (${created.title})`);
    return created;
  }

  async updateStatus(
    incidentId: string,
    newStatus: OperationalIncidentStatus,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalIncidentRecord> {
    const updated = await this.repo.updateIncidentStatus(incidentId, newStatus, proof, targetClinicId);
    this.logger.log(`Incident ${updated.incidentNumber} transitioned to ${newStatus}`);
    return updated;
  }

  async addPostIncidentReview(
    incidentId: string,
    pirNotes: string,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalIncidentRecord> {
    return this.repo.addPostIncidentReview(incidentId, pirNotes, proof, targetClinicId);
  }

  async listIncidents(
    proof: VerifiedPrincipal,
    targetClinicId?: string,
    filters?: { status?: OperationalIncidentStatus; severity?: OperationalAlertSeverity },
  ): Promise<OperationalIncidentRecord[]> {
    return this.repo.listIncidents(proof, targetClinicId, filters);
  }

  async getIncident(
    incidentId: string,
    proof: VerifiedPrincipal,
    targetClinicId?: string,
  ): Promise<OperationalIncidentRecord> {
    return this.repo.getIncident(incidentId, proof, targetClinicId);
  }
}
