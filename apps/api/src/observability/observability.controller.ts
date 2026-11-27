import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import type { Response } from 'express';
import { PublicRoute, Authenticated, type AuthRequest } from '../auth/access.js';
import { DatabaseHealthService } from '../prisma/database-health.service.js';
import { MetricsService } from './metrics.service.js';
import { ErrorTrackerService } from './error-tracker.service.js';
import { AlertingService } from './alerting.service.js';
import { StructuredLoggerService } from './structured-logger.service.js';
import { OperationalAlertService } from './operational-alert.service.js';
import { IncidentResponseService } from './incident-response.service.js';
import { isPlatformOperator, validMonitoringCredential } from './operational-access.js';
import type {
  OperationalAlertSeverity,
  OperationalAlertStatus,
  OperationalIncidentStatus,
} from './observability.types.js';

@Controller()
export class ObservabilityController {
  constructor(
    private readonly databaseHealth: DatabaseHealthService,
    private readonly metrics: MetricsService,
    private readonly errorTracker: ErrorTrackerService,
    private readonly alerting: AlertingService,
    private readonly logger: StructuredLoggerService,
    private readonly operationalAlerts: OperationalAlertService,
    private readonly incidentResponse: IncidentResponseService,
  ) {}

  // ============================================================
  // PUBLIC HEALTH CHECKS
  // ============================================================

  @Get('health')
  @PublicRoute()
  @Header('Cache-Control', 'no-store')
  liveRoot() {
    return { status: 'ok' };
  }

  @Get('health/live')
  @PublicRoute()
  @Header('Cache-Control', 'no-store')
  live() {
    return { status: 'ok' };
  }

  @Get('health/ready')
  @PublicRoute()
  @Header('Cache-Control', 'no-store')
  async ready() {
    const start = Date.now();
    try {
      await this.databaseHealth.check();
      const pingMs = Date.now() - start;
      this.metrics.recordDatabaseHealth(true, pingMs);
      return {
        status: 'ready',
      };
    } catch {
      this.metrics.recordDatabaseHealth(false, Date.now() - start);
      this.alerting.triggerAlert(
        'DATABASE_DOWN',
        'critical',
        'فشل فحص جاهزية قاعدة البيانات',
        'تعذّر تأكيد صحة الاتصال بقاعدة البيانات في فحص الجاهزية.',
      );
      throw new ServiceUnavailableException({
        statusCode: 503,
        error: { code: 'SERVICE_UNAVAILABLE', message: 'قاعدة البيانات غير متاحة مؤقتًا' },
      });
    }
  }

  // ============================================================
  // PROTECTED METRICS & DIAGNOSTICS
  // ============================================================

  @Get('metrics')
  @PublicRoute()
  @Header('Cache-Control', 'no-store')
  async getMetrics(
    @Req() req: AuthRequest,
    @Res() res: Response,
    @Headers('x-metrics-key') metricsKey?: string,
    @Query('format') format?: string,
  ) {
    this.assertMonitoringCredential(metricsKey);

    if (format === 'prometheus' || req.headers.accept?.includes('text/plain')) {
      res.setHeader('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      res.send(this.metrics.toPrometheusFormat());
      return;
    }

    res.json(this.metrics.getSnapshot());
  }

  @Get('health/diagnostics')
  @Authenticated()
  @Header('Cache-Control', 'no-store')
  getDiagnostics(@Req() req: AuthRequest) {
    this.assertPlatformOperator(req);

    const activeAlerts = this.alerting.evaluateRules();

    return {
      metrics: this.metrics.getSnapshot(),
      alerts: activeAlerts,
      errorGroups: this.errorTracker.getErrorGroups().slice(0, 20),
      recentLogs: this.logger.getRecentLogs(30),
    };
  }

  @Get('alerts/active')
  @Authenticated()
  @Header('Cache-Control', 'no-store')
  getActiveAlerts(@Req() req: AuthRequest) {
    this.assertPlatformOperator(req);
    return {
      alerts: this.alerting.evaluateRules(),
    };
  }

  // ============================================================
  // DURABLE OPERATIONAL ALERTS & INCIDENT WORKFLOWS
  // ============================================================

  @Get('observability/alerts')
  @Authenticated()
  @Header('Cache-Control', 'no-store')
  async listDurableAlerts(
    @Req() req: AuthRequest,
    @Query('status') status?: OperationalAlertStatus,
    @Query('severity') severity?: OperationalAlertSeverity,
    @Query('subsystem') subsystem?: string,
  ) {
    const clinicId = req.auth?.session?.selectedClinicId ?? undefined;
    return this.operationalAlerts.listAlerts(req.auth!.principal, clinicId, {
      status,
      severity,
      subsystem,
    });
  }

  @Post('observability/alerts/:id/acknowledge')
  @Authenticated()
  @Header('Cache-Control', 'no-store')
  async acknowledgeAlert(@Req() req: AuthRequest, @Param('id') id: string) {
    const clinicId = req.auth?.session?.selectedClinicId ?? undefined;
    return this.operationalAlerts.acknowledgeAlert(id, req.auth!.principal, clinicId);
  }

  @Post('observability/alerts/:id/resolve')
  @Authenticated()
  @Header('Cache-Control', 'no-store')
  async resolveAlert(@Req() req: AuthRequest, @Param('id') id: string) {
    const clinicId = req.auth?.session?.selectedClinicId ?? undefined;
    return this.operationalAlerts.resolveAlert(id, req.auth!.principal, clinicId);
  }

  @Get('observability/incidents')
  @Authenticated()
  @Header('Cache-Control', 'no-store')
  async listIncidents(
    @Req() req: AuthRequest,
    @Query('status') status?: OperationalIncidentStatus,
    @Query('severity') severity?: OperationalAlertSeverity,
  ) {
    const clinicId = req.auth?.session?.selectedClinicId ?? undefined;
    return this.incidentResponse.listIncidents(req.auth!.principal, clinicId, {
      status,
      severity,
    });
  }

  @Post('observability/incidents')
  @Authenticated()
  @Header('Cache-Control', 'no-store')
  async createIncident(
    @Req() req: AuthRequest,
    @Body() body: { title: string; summary: string; severity: OperationalAlertSeverity; affectedSubsystems?: string[]; relatedAlertIds?: string[] },
  ) {
    const clinicId = req.auth?.session?.selectedClinicId ?? undefined;
    return this.incidentResponse.createIncident(
      {
        clinicId,
        title: body.title,
        summary: body.summary,
        severity: body.severity,
        affectedSubsystems: body.affectedSubsystems,
        relatedAlertIds: body.relatedAlertIds,
      },
      req.auth!.principal,
    );
  }

  @Patch('observability/incidents/:id/status')
  @Authenticated()
  @Header('Cache-Control', 'no-store')
  async updateIncidentStatus(
    @Req() req: AuthRequest,
    @Param('id') id: string,
    @Body() body: { status: OperationalIncidentStatus; notes?: string },
  ) {
    const clinicId = req.auth?.session?.selectedClinicId ?? undefined;
    return this.incidentResponse.updateStatus(id, body.status, req.auth!.principal, clinicId);
  }

  private assertMonitoringCredential(metricsKey?: string): void {
    if (validMonitoringCredential(metricsKey, process.env.METRICS_SECRET_KEY)) return;
    throw new UnauthorizedException({
      statusCode: 401,
      error: { code: 'UNAUTHORIZED_METRICS_ACCESS', message: 'مؤشرات الأداء التشغيلية محمية وغير متاحة للعامة' },
    });
  }

  private assertPlatformOperator(req: AuthRequest): void {
    if (isPlatformOperator(req.auth?.user)) return;
    throw new ForbiddenException({
      statusCode: 403,
      error: { code: 'PLATFORM_OPERATOR_REQUIRED', message: 'هذه البيانات متاحة لمشغلي المنصة المخولين فقط' },
    });
  }
}
