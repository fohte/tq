import { z } from 'zod'

import { MAX_MARKDOWN_CONTENT_LENGTH } from '#constants/content-length'
import { listTasksQuerySchema } from '#schemas/task'

export const listCommentsQuerySchema = z.object({
  view: z.enum(['row', 'full']).optional(),
  order: z.enum(['asc', 'desc']).optional(),
  limit: listTasksQuerySchema.shape.limit.optional(),
  offset: listTasksQuerySchema.shape.offset,
})

export const createCommentSchema = z.object({
  content: z.string().min(1).max(MAX_MARKDOWN_CONTENT_LENGTH),
})

export const updateCommentSchema = z.object({
  content: z.string().min(1).max(MAX_MARKDOWN_CONTENT_LENGTH),
})
