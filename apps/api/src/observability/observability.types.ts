export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface StructuredLogEntry {
  timestamp: string; // ISO-8601 UTC
  level: LogLevel;
  message: string;
  requestId: string;
  correlationId?: string | null;
  method?: string;
  path?: string;
  statusCode?: number;
  durationMs?: number;
  clinicId?: string | null;
  userId?: string | null;
  ip?: string | null; // Masked for privacy
  error?: {
    code: string;
    message: string;
    fingerprint?: string;
    stack?: string;
  };
  metadata?: Record<string, unknown>;
}

export interface LatencyStats {
  count: number;
  avg: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export interface BackupHealthSummary {
  lastSuccessfulBackupAt: string | null;
  ageHours: number | null;
  lastStatus: 'SUCCESS' | 'FAILED' | 'UNKNOWN';
  lastDrillAt: string | null;
  lastDrillStatus: 'SUCCESS' | 'FAILED' | 'UNKNOWN';
}

export interface MetricsSnapshot {
  timestamp: string;
  uptimeSeconds: number;
  requestsTotal: {
    '2xx': number;
    '3xx': number;
    '4xx': number;
    '5xx': number;
  };
  latency: LatencyStats;
  activeRequests: number;
  failedLoginsTotal: number;
  database: {
    status: 'healthy' | 'unhealthy';
    pingLatencyMs: number;
    lastCheckedAt?: string | null;
  };
  backup: BackupHealthSummary;
}

export type AlertSeverity = 'info' | 'warning' | 'critical';

export type OperationalAlertSeverity = 'P1_CRITICAL' | 'P2_MAJOR' | 'P3_WARNING' | 'P4_INFO';
export type OperationalAlertStatus = 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
export type AlertNotificationChannel = 'WEBHOOK' | 'PAGERDUTY' | 'OPSGENIE' | 'EMAIL';
export type AlertOutboxStatus = 'PENDING' | 'PROCESSING' | 'DELIVERED' | 'FAILED' | 'DEAD_LETTER';
export type OperationalIncidentStatus = 'DETECTION' | 'INVESTIGATION' | 'CONTAINMENT' | 'RECOVERY' | 'POST_INCIDENT_REVIEW' | 'CLOSED';
export type AuditRetentionCategory = 'ADULT' | 'PEDIATRIC' | 'OBSTETRIC' | 'FINANCIAL' | 'SECURITY';
export type AuditLegalHoldStatus = 'ACTIVE' | 'RELEASED';

export interface DurableAlertInput {
  clinicId?: string | null;
  subsystem: string;
  severity: OperationalAlertSeverity;
  ruleKey: string;
  title: string;
  description: string;
  deduplicationKey: string;
  evidence?: Record<string, unknown> | null;
  metadata?: Record<string, unknown> | null;
}

export interface OperationalAlertRecord {
  id: string;
  clinicId: string | null;
  subsystem: string;
  severity: OperationalAlertSeverity;
  ruleKey: string;
  title: string;
  description: string;
  deduplicationKey: string;
  status: OperationalAlertStatus;
  eventCount: number;
  firstObservedAt: string;
  lastObservedAt: string;
  acknowledgedAt: string | null;
  acknowledgedByUserId: string | null;
  resolvedAt: string | null;
  resolvedByUserId: string | null;
  evidence: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface OutboxMessageRecord {
  id: string;
  alertId: string;
  clinicId: string | null;
  channel: AlertNotificationChannel;
  payload: Record<string, unknown>;
  status: AlertOutboxStatus;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  leasedUntil: string | null;
  leasedBy: string | null;
  deliveredAt: string | null;
  lastError: string | null;
  idempotencyKey: string;
  createdAt: string;
  updatedAt: string;
}

export interface OperationalIncidentRecord {
  id: string;
  clinicId: string | null;
  incidentNumber: string;
  title: string;
  summary: string;
  severity: OperationalAlertSeverity;
  status: OperationalIncidentStatus;
  leadResponderId: string | null;
  openedAt: string;
  containedAt: string | null;
  recoveredAt: string | null;
  closedAt: string | null;
  postIncidentReview: string | null;
  affectedSubsystems: string[];
  relatedAlertIds: string[];
  metadata: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface IncidentCreationInput {
  clinicId?: string | null;
  title: string;
  summary: string;
  severity: OperationalAlertSeverity;
  affectedSubsystems?: string[];
  relatedAlertIds?: string[];
  metadata?: Record<string, unknown> | null;
}

export interface AlertRecord {
  id: string;
  ruleId: string;
  severity: AlertSeverity;
  title: string;
  description: string;
  triggeredAt: string;
  resolvedAt?: string | null;
  metadata?: Record<string, unknown>;
}

export interface ErrorGroupRecord {
  fingerprint: string;
  code: string;
  message: string;
  firstSeenAt: string;
  lastSeenAt: string;
  occurrences: number;
  samplePath?: string;
}
