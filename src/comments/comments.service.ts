// src/comments/comments.service.ts
//
// KEY DESIGN DECISIONS FOR SCALE:
//
// 1. Denormalized counter: Post.commentCount is updated via an atomic
//    increment — no expensive COUNT(*) queries when fetching a post.
//
// 2. Cursor-based pagination: instead of OFFSET (which gets slower as pages
//    grow), we use the last comment's ID as a cursor. Page 5000 is as fast
//    as page 1.
//
// 3. Write batching: under extreme load (e.g. viral post), we buffer comment
//    inserts for 100ms and flush them together in a single transaction.
//    This reduces DB round-trips from N to 1 for burst traffic.
//
// 4. DB query timing: every query is wrapped with a Prometheus histogram
//    so you can see slow queries in Grafana.

import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MetricsService } from '../metrics/metrics.service';
import { CreateCommentDto } from './dto/create-comment.dto';

interface PendingComment {
  content: string;
  userId: number;
  postId: number;
  resolve: (value: any) => void;
  reject: (reason: any) => void;
}

@Injectable()
export class CommentsService {
  private readonly logger = new Logger(CommentsService.name);

  // Write buffer for batching inserts under high load
  private writeBuffer: PendingComment[] = [];
  private flushTimer: NodeJS.Timeout | null = null;
  private readonly BATCH_WINDOW_MS = 100;  // collect for 100ms then flush
  private readonly MAX_BATCH_SIZE = 500;   // never exceed 500 per transaction

  constructor(
    private readonly prisma: PrismaService,
    private readonly metrics: MetricsService,
  ) {}

  // ─── CREATE (with write batching) ────────────────────────────────────────

  async create(postId: number, dto: CreateCommentDto): Promise<any> {
    return new Promise((resolve, reject) => {
      this.writeBuffer.push({ ...dto, postId, resolve, reject });

      // If buffer is full, flush immediately (don't wait for timer)
      if (this.writeBuffer.length >= this.MAX_BATCH_SIZE) {
        this.flush();
        return;
      }

      // Otherwise schedule a flush after BATCH_WINDOW_MS
      if (!this.flushTimer) {
        this.flushTimer = setTimeout(() => this.flush(), this.BATCH_WINDOW_MS);
      }
    });
  }

  private async flush() {
    if (this.flushTimer) {
      clearTimeout(this.flushTimer);
      this.flushTimer = null;
    }

    const batch = this.writeBuffer.splice(0, this.MAX_BATCH_SIZE);
    if (batch.length === 0) return;

    this.logger.log(`Flushing batch of ${batch.length} comments`);

    const dbTimer = this.metrics.dbQueryDuration.startTimer({ operation: 'batch_insert' });

    try {
      // Group by postId so we can update each post's counter once
      const byPost = batch.reduce<Record<number, PendingComment[]>>((acc, c) => {
        (acc[c.postId] = acc[c.postId] || []).push(c);
        return acc;
      }, {});

      // Single transaction: insert all comments + increment counters
      const results = await this.prisma.$transaction(async (tx) => {
        const created = await tx.comment.createManyAndReturn({
          data: batch.map(({ content, userId, postId }) => ({ content, userId, postId })),
        });

        // Atomic increment of commentCount per post (no read-modify-write race)
        await Promise.all(
          Object.entries(byPost).map(([postId, items]) =>
            tx.post.update({
              where: { id: Number(postId) },
              data: { commentCount: { increment: items.length } },
            }),
          ),
        );

        return created;
      });

      dbTimer();

      // Resolve each promise with its corresponding comment
      batch.forEach((pending, i) => {
        this.metrics.commentsCreated.inc({ postId: String(pending.postId) });
        pending.resolve(results[i]);
      });
    } catch (err) {
      dbTimer();
      this.logger.error(`Batch flush failed: ${err.message}`);
      batch.forEach((pending) => {
        this.metrics.commentErrors.inc({ reason: 'db_error' });
        pending.reject(err);
      });
    }
  }

  // ─── READ (cursor-based pagination) ──────────────────────────────────────

  async findByPost(postId: number, cursor?: number, limit = 20): Promise<any> {
    const dbTimer = this.metrics.dbQueryDuration.startTimer({ operation: 'find_comments' });

    try {
      const comments = await this.prisma.comment.findMany({
        where: { postId },
        orderBy: { id: 'desc' },
        take: limit,
        // Cursor pagination: skip everything after the cursor ID
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        select: {
          id: true,
          content: true,
          createdAt: true,
          user: { select: { id: true, username: true } },
        },
      });

      dbTimer();

      const nextCursor = comments.length === limit ? comments[comments.length - 1].id : null;
      return { comments, nextCursor, count: comments.length };
    } catch (err) {
      dbTimer();
      throw err;
    }
  }

  // ─── STATS ───────────────────────────────────────────────────────────────

  async getPostStats(postId: number): Promise<any> {
    const post = await this.prisma.post.findUnique({
      where: { id: postId },
      select: { id: true, title: true, commentCount: true },
    });
    if (!post) throw new NotFoundException(`Post ${postId} not found`);
    return post;
  }
}
