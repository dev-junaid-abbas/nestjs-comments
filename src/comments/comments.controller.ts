// src/comments/comments.controller.ts
import {
  Controller, Get, Post, Body, Param, Query,
  ParseIntPipe, HttpCode, HttpStatus, UseInterceptors,
} from '@nestjs/common';
import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { MetricsInterceptor } from '../metrics/metrics.interceptor';

@Controller('posts/:postId')
@UseInterceptors(MetricsInterceptor)
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  // POST /posts/1/comments
  // Body: { "content": "Great post!", "userId": 42 }
  @Post('comments')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Param('postId', ParseIntPipe) postId: number,
    @Body() dto: CreateCommentDto,
  ) {
    return this.commentsService.create(postId, dto);
  }

  // GET /posts/1/comments?cursor=500&limit=20
  // Returns up to `limit` comments older than `cursor` (cursor-based pagination)
  @Get('comments')
  async findAll(
    @Param('postId', ParseIntPipe) postId: number,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ) {
    return this.commentsService.findByPost(
      postId,
      cursor ? parseInt(cursor) : undefined,
      limit ? Math.min(parseInt(limit), 100) : 20,
    );
  }

  // GET /posts/1/stats — returns post title + comment count (from denormalized counter)
  @Get('stats')
  async stats(@Param('postId', ParseIntPipe) postId: number) {
    return this.commentsService.getPostStats(postId);
  }
}
