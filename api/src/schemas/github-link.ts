import { z } from 'zod'

import { taskResponseSchema } from '#schemas/task-response'

export const githubLinkLookupQuerySchema = z.object({
  url: z.string().min(1),
})

export const githubLinkLookupResponseSchema = z.object({
  task: taskResponseSchema.nullable(),
})
