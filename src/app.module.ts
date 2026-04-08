// src/app.module.ts
import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './prisma/prisma.module';
import { CommentsModule } from './comments/comments.module';
import { PostsModule } from './posts/posts.module';
import { MetricsModule } from './metrics/metrics.module';

@Module({
  imports: [
    // Rate limiting: max 200 requests per 10 seconds per IP
    ThrottlerModule.forRoot([{ ttl: 10000, limit: 200 }]),
    PrismaModule,
    CommentsModule,
    PostsModule,
    MetricsModule,
  ],
})
export class AppModule {}
