// src/metrics/metrics.interceptor.ts
// This interceptor wraps EVERY request automatically — you don't have to add
// anything to each controller. NestJS applies it globally in app.module.ts.

import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { MetricsService } from './metrics.service';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();

    const start = Date.now();
    this.metrics.activeConnections.inc();

    return next.handle().pipe(
      tap({
        next: () => {
          const duration = Date.now() - start;
          this.metrics.httpDuration.observe(
            {
              method: req.method,
              route: req.route?.path || req.path,
              status_code: String(res.statusCode),
            },
            duration,
          );
          this.metrics.activeConnections.dec();
        },
        error: () => {
          this.metrics.activeConnections.dec();
        },
      }),
    );
  }
}
