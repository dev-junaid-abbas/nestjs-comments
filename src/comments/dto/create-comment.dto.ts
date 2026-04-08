// src/comments/dto/create-comment.dto.ts
import { IsInt, IsString, MaxLength, MinLength, Min } from 'class-validator';

export class CreateCommentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  content: string;

  @IsInt()
  @Min(1)
  userId: number;
}
