import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { redactSensitiveData } from './redact.js';

export interface SpanContext {
  traceId: string;
  spanId: string;
  traceFlags: string;
}

export interface Span {
  name: string;
  context: SpanContext;
  startTime: number;
  endTime?: number;
  attributes: Record<string, unknown>;
  status: 'OK' | 'ERROR';
  end: () => void;
  setAttribute: (key: string, value: unknown) => void;
  recordException: (err: Error) => void;
}

const HIGH_CARDINALITY_PATTERNS = [
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, // UUID
  /^\d{10,14}$/, // National ID / phone
  /@.*\./, // Email
  /bearer/i,
];

@Injectable()
export class TelemetryService {
  private readonly inMemorySpans: Span[] = [];
  private readonly maxSpans = 500;
  private readonly metricCounters = new Map<string, number>();

  /**
   * Generates a standard W3C TraceContext traceparent string: 00-{traceId}-{spanId}-{flags}
   */
  generateTraceContext(): SpanContext {
    return {
      traceId: randomBytes(16).toString('hex'),
      spanId: randomBytes(8).toString('hex'),
      traceFlags: '01',
    };
  }

  /**
   * Parses W3C traceparent header or creates a new context.
   */
  parseTraceparent(header?: string | null): SpanContext {
    if (header) {
      const match = header.match(/^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i);
      if (match) {
        return {
          traceId: match[1],
          spanId: match[2],
          traceFlags: match[3],
        };
      }
    }
    return this.generateTraceContext();
  }

  /**
   * Starts an OpenTelemetry-compatible span with scrubbed attributes.
   */
  startSpan(name: string, initialAttributes: Record<string, unknown> = {}, parentContext?: SpanContext): Span {
    const context: SpanContext = parentContext
      ? {
          traceId: parentContext.traceId,
          spanId: randomBytes(8).toString('hex'),
          traceFlags: parentContext.traceFlags,
        }
      : this.generateTraceContext();

    const sanitizedAttributes = (redactSensitiveData(initialAttributes) as Record<string, unknown>) ?? {};

    // SQL sanitization guard: if db.statement is present, scrub literal values
    if (sanitizedAttributes['db.statement']) {
      sanitizedAttributes['db.statement'] = this.sanitizeSqlStatement(String(sanitizedAttributes['db.statement']));
    }

    const span: Span = {
      name,
      context,
      startTime: Date.now(),
      attributes: sanitizedAttributes,
      status: 'OK',
      setAttribute: (key: string, value: unknown) => {
        if (key.toLowerCase().includes('sql') || key === 'db.statement') {
          span.attributes[key] = this.sanitizeSqlStatement(String(value));
        } else {
          span.attributes[key] = redactSensitiveData(value);
        }
      },
      recordException: (err: Error) => {
        span.status = 'ERROR';
        span.attributes['exception.type'] = err.name;
        span.attributes['exception.message'] = redactSensitiveData(err.message);
      },
      end: () => {
        span.endTime = Date.now();
        this.inMemorySpans.push(span);
        if (this.inMemorySpans.length > this.maxSpans) {
          this.inMemorySpans.shift();
        }
      },
    };

    return span;
  }

  /**
   * Sanitizes SQL queries by replacing string and numeric literals with placeholders.
   */
  sanitizeSqlStatement(sql: string): string {
    return sql
      .replace(/'[^']*'/g, "'?'") // String literals
      .replace(/\b\d+\b/g, '?') // Numeric literals
      .replace(/--.*$/gm, '') // Comments
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Records a bounded Prometheus counter with strict low-cardinality label enforcement.
   * Rejects high-cardinality dynamic values (UUIDs, patient IDs, tokens).
   */
  recordCounter(name: string, labels: Record<string, string> = {}, value = 1): void {
    const sanitizedLabels: Record<string, string> = {};

    for (const [k, v] of Object.entries(labels)) {
      if (this.isHighCardinality(v)) {
        sanitizedLabels[k] = 'redacted_cardinality';
      } else {
        sanitizedLabels[k] = v.slice(0, 50).replace(/[^a-zA-Z0-9_\-]/g, '_');
      }
    }

    const labelKey = Object.entries(sanitizedLabels)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}="${v}"`)
      .join(',');

    const fullKey = labelKey ? `${name}{${labelKey}}` : name;
    const current = this.metricCounters.get(fullKey) ?? 0;
    this.metricCounters.set(fullKey, current + value);
  }

  /**
   * Checks whether a value represents unbounded or high cardinality.
   */
  isHighCardinality(value: string): boolean {
    if (!value || value.length > 64) return true;
    return HIGH_CARDINALITY_PATTERNS.some((pattern) => pattern.test(value));
  }

  getMetricsSummary(): Record<string, number> {
    return Object.fromEntries(this.metricCounters.entries());
  }

  getRecentSpans(limit = 50): Span[] {
    return this.inMemorySpans.slice(-limit);
  }
}
