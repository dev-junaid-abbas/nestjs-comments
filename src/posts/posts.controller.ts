// src/posts/posts.controller.ts
import { Controller, Get, Param, ParseIntPipe, UseInterceptors } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MetricsInterceptor } from '../metrics/metrics.interceptor';

@Controller('posts')
@UseInterceptors(MetricsInterceptor)
export class PostsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async findAll() {
    return this.prisma.post.findMany({
      orderBy: { commentCount: 'desc' },
      select: { id: true, title: true, commentCount: true, createdAt: true },
    });
  }

  @Get(':id')
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.prisma.post.findUnique({
      where: { id },
      select: { id: true, title: true, content: true, commentCount: true, createdAt: true },
    });
  }
}
