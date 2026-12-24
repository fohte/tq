import { z } from 'zod'

import { taskIdOrNumber } from '#lib/numeric-id'
import { encodePathSegment, pathSegmentSchema } from '#operations/path-segment'
import {
  defineOperation,
  requestJson,
  requestNoContent,
} from '#operations/types'
import {
  createCommentSchema,
  listCommentsQuerySchema,
  updateCommentSchema,
} from '#schemas/task-comment'

const listCommentsSchema = z.object({
  taskId: taskIdOrNumber,
  limit: listCommentsQuerySchema.shape.limit.describe(
    'Maximum number of comments to return (1-100 or unlimited). Defaults to unlimited.',
  ),
  offset: listCommentsQuerySchema.shape.offset.describe(
    'Number of comments to skip, for pagination.',
  ),
  order: listCommentsQuerySchema.shape.order.describe(
    'Sort direction by creation time. Defaults to asc (oldest first).',
  ),
  full: z.boolean().optional().describe('Include each comment content.'),
})
const createCommentInputSchema = createCommentSchema.extend({
  taskId: taskIdOrNumber,
})
const commentIdSchema = pathSegmentSchema('Comment ID').describe(
  'The id of the comment.',
)
const commentRefSchema = z.object({
  taskId: taskIdOrNumber.describe(
    'The id (UUID) or number of the task the comment belongs to.',
  ),
  commentId: commentIdSchema,
})
const updateCommentInputSchema = updateCommentSchema.extend(
  commentRefSchema.shape,
)
export const commentOperations = [
  defineOperation(listCommentsSchema, {
    path: ['comment', 'list'],
    description:
      'List comments for a task. Comment content is omitted by default; set full to include it, or read one comment with comment_get (CLI: comment get).',
    positionalArgs: ['taskId'],
    kind: 'read',
    routes: ['GET /api/tasks/:taskId/comments'],
    cli: {
      group: { description: 'Manage comments', order: 2 },
      output: {
        kind: 'list',
        fullOption: '--full',
        fullDescription: 'Include full comment content in the output',
        fullField: 'full',
      },
    },
    run: (client, { taskId, limit, offset, order, full }) =>
      requestJson(
        client.api.tasks[':taskId'].comments.$get({
          param: { taskId: String(taskId) },
          query: {
            view: full === true ? 'full' : 'row',
            ...(limit === undefined ? {} : { limit: String(limit) }),
            ...(offset === undefined ? {} : { offset: String(offset) }),
            ...(order === undefined ? {} : { order }),
          },
        }),
      ),
  }),
  defineOperation(commentRefSchema, {
    path: ['comment', 'get'],
    description: 'Get a single comment with its full content by id.',
    positionalArgs: ['taskId', 'commentId'],
    kind: 'read',
    routes: ['GET /api/tasks/:taskId/comments/:commentId'],
    cli: {
      output: {
        kind: 'json',
        fileOutput: {
          kind: 'content',
          option: {
            name: 'output',
            description:
              'Write the comment content to a file instead of stdout',
          },
          field: 'content',
        },
      },
    },
    run: (client, { taskId, commentId }) =>
      requestJson(
        client.api.tasks[':taskId'].comments[':commentId'].$get({
          param: {
            taskId: String(taskId),
            commentId: encodePathSegment(commentId),
          },
        }),
      ),
  }),
  defineOperation(createCommentInputSchema, {
    path: ['comment', 'create'],
    description: 'Add a comment to a task.',
    positionalArgs: ['taskId'],
    kind: 'write',
    attribution: 'agent',
    routes: ['POST /api/tasks/:taskId/comments'],
    cli: {
      contentInput: { field: 'content' },
      output: { kind: 'json-with-link-sync' },
    },
    run: (client, { taskId, content }) =>
      requestJson(
        client.api.tasks[':taskId'].comments.$post({
          param: { taskId: String(taskId) },
          json: { content },
        }),
      ),
  }),
  defineOperation(updateCommentInputSchema, {
    path: ['comment', 'update'],
    description: 'Update the content of an existing comment.',
    positionalArgs: ['taskId', 'commentId'],
    kind: 'write',
    attribution: 'agent',
    routes: ['PATCH /api/tasks/:taskId/comments/:commentId'],
    cli: {
      contentInput: { field: 'content' },
      output: { kind: 'json-with-link-sync' },
    },
    run: (client, { taskId, commentId, content }) =>
      requestJson(
        client.api.tasks[':taskId'].comments[':commentId'].$patch({
          param: {
            taskId: String(taskId),
            commentId: encodePathSegment(commentId),
          },
          json: { content },
        }),
      ),
  }),
  defineOperation(commentRefSchema, {
    path: ['comment', 'delete'],
    description: 'Delete a comment from a task.',
    positionalArgs: ['taskId', 'commentId'],
    kind: 'delete',
    routes: ['DELETE /api/tasks/:taskId/comments/:commentId'],
    cli: { output: { kind: 'json' } },
    run: (client, { taskId, commentId }) =>
      requestNoContent(
        client.api.tasks[':taskId'].comments[':commentId'].$delete({
          param: {
            taskId: String(taskId),
            commentId: encodePathSegment(commentId),
          },
        }),
      ).map(() => ({ deleted: true, taskId: String(taskId), commentId })),
  }),
] as const
