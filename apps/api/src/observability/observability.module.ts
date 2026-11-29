import { Global, Module, MiddlewareConsumer, NestModule } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { StructuredLoggerService } from './structured-logger.service.js';
import { MetricsService } from './metrics.service.js';
import { ErrorTrackerService } from './error-tracker.service.js';
import { AlertingService } from './alerting.service.js';
import { CorrelationMiddleware } from './correlation.middleware.js';
import { ObservabilityController } from './observability.controller.js';
import { OperationalAlertService } from './operational-alert.service.js';
import { AlertOutboxDispatcher } from './alert-outbox-dispatcher.js';
import { WebhookNotificationAdapter } from './notification/webhook-notification-adapter.js';
import { PagerDutyNotificationAdapter } from './notification/pagerduty-notification-adapter.js';
import { OpsGenieNotificationAdapter } from './notification/opsgenie-notification-adapter.js';
import { TelemetryService } from './telemetry.service.js';
import { IncidentResponseService } from './incident-response.service.js';
import { ClinicalSafetyTelemetryService } from './clinical-safety-telemetry.service.js';

@Global()
@Module({
  imports: [PrismaModule],
  controllers: [ObservabilityController],
  providers: [
    StructuredLoggerService,
    MetricsService,
    ErrorTrackerService,
    AlertingService,
    CorrelationMiddleware,
    OperationalAlertService,
    AlertOutboxDispatcher,
    WebhookNotificationAdapter,
    PagerDutyNotificationAdapter,
    OpsGenieNotificationAdapter,
    TelemetryService,
    IncidentResponseService,
    ClinicalSafetyTelemetryService,
  ],
  exports: [
    StructuredLoggerService,
    MetricsService,
    ErrorTrackerService,
    AlertingService,
    CorrelationMiddleware,
    OperationalAlertService,
    AlertOutboxDispatcher,
    WebhookNotificationAdapter,
    PagerDutyNotificationAdapter,
    OpsGenieNotificationAdapter,
    TelemetryService,
    IncidentResponseService,
    ClinicalSafetyTelemetryService,
  ],
})
export class ObservabilityModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(CorrelationMiddleware).forRoutes('*');
  }
}
