// src/metrics/metrics.service.ts
import { Injectable } from '@nestjs/common';
import * as client from 'prom-client';

@Injectable()
export class MetricsService {
  private readonly registry: client.Registry;

  // Track every HTTP request's duration by route + status
  readonly httpDuration: client.Histogram<string>;

  // Count total comments created
  readonly commentsCreated: client.Counter<string>;

  // Track how long DB queries take
  readonly dbQueryDuration: client.Histogram<string>;

  // Current active connections (gauge goes up and down)
  readonly activeConnections: client.Gauge<string>;

  // Comment creation errors
  readonly commentErrors: client.Counter<string>;

  constructor() {
    this.registry = new client.Registry();

    // Collect default Node.js metrics (CPU, memory, event loop lag, etc.)
    client.collectDefaultMetrics({ register: this.registry });

    this.httpDuration = new client.Histogram({
      name: 'http_request_duration_ms',
      help: 'Duration of HTTP requests in ms',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2000],
      registers: [this.registry],
    });

    this.commentsCreated = new client.Counter({
      name: 'comments_created_total',
      help: 'Total number of comments created',
      labelNames: ['postId'],
      registers: [this.registry],
    });

    this.dbQueryDuration = new client.Histogram({
      name: 'db_query_duration_ms',
      help: 'Duration of database queries in ms',
      labelNames: ['operation'],
      buckets: [1, 5, 10, 25, 50, 100, 250, 500],
      registers: [this.registry],
    });

    this.activeConnections = new client.Gauge({
      name: 'active_http_connections',
      help: 'Number of currently active HTTP connections',
      registers: [this.registry],
    });

    this.commentErrors = new client.Counter({
      name: 'comment_errors_total',
      help: 'Total number of comment creation errors',
      labelNames: ['reason'],
      registers: [this.registry],
    });
  }

  async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  get contentType(): string {
    return this.registry.contentType;
  }
}
