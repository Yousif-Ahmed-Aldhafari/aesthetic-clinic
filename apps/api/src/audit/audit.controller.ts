import { Body, Controller, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ClinicPermissions, type AuthRequest } from '../auth/access.js';
import { AuditService } from './audit.service.js';
import { AuditRetentionService, type CreateLegalHoldInput } from './audit-retention.service.js';
import { AuditArchivalService } from './audit-archival.service.js';
import { AuditClinicRoute, AuditQueryDto } from './audit.dto.js';

@Controller('clinics/:clinicId/audit')
export class AuditController {
  constructor(
    private readonly auditService: AuditService,
    private readonly retentionService: AuditRetentionService,
    private readonly archivalService: AuditArchivalService,
  ) {}

  @Get('events')
  @ClinicPermissions('audit.read')
  async listEvents(
    @Req() request: AuthRequest,
    @Param() route: AuditClinicRoute,
    @Query() query: AuditQueryDto,
  ) {
    return this.auditService.listClinicAuditEvents(
      request.auth!.principal,
      route.clinicId,
      query,
    );
  }

  @Post('export/:checkpointId')
  @ClinicPermissions('audit.export')
  async exportCheckpoint(
    @Req() request: AuthRequest,
    @Param('checkpointId') checkpointId: string,
  ) {
    return this.archivalService.exportCheckpoint(checkpointId, request.auth!.principal);
  }

  @Get('legal-holds')
  @ClinicPermissions('audit.retention.manage')
  async listLegalHolds(
    @Req() request: AuthRequest,
    @Param() route: AuditClinicRoute,
  ) {
    return this.retentionService.listLegalHolds(request.auth!.principal, route.clinicId);
  }

  @Post('legal-holds')
  @ClinicPermissions('audit.retention.manage')
  async createLegalHold(
    @Req() request: AuthRequest,
    @Param() route: AuditClinicRoute,
    @Body() body: Omit<CreateLegalHoldInput, 'clinicId'>,
  ) {
    return this.retentionService.createLegalHold(
      {
        ...body,
        clinicId: route.clinicId,
      },
      request.auth!.principal,
    );
  }

  @Patch('legal-holds/:holdId/release')
  @ClinicPermissions('audit.retention.manage')
  async releaseLegalHold(
    @Req() request: AuthRequest,
    @Param() route: AuditClinicRoute,
    @Param('holdId') holdId: string,
    @Body() body: { releaseJustification: string },
  ) {
    return this.retentionService.releaseLegalHold(
      holdId,
      body.releaseJustification,
      request.auth!.principal,
      route.clinicId,
    );
  }
}
