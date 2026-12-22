import { z } from 'zod'

import { taskIdOrNumber } from '#lib/numeric-id'
import { encodePathSegment, pathSegmentSchema } from '#operations/path-segment'
import {
  defineOperation,
  requestJson,
  requestNoContent,
} from '#operations/types'
import { createCommentSchema, updateCommentSchema } from '#schemas/task-comment'

const listCommentsSchema = z.object({ taskId: taskIdOrNumber })
const commentRefSchema = z.object({
  taskId: taskIdOrNumber.describe(
    'The id (UUID) or number of the task the comment belongs to.',
  ),
  commentId: pathSegmentSchema('Comment ID').describe('The id of the comment.'),
})
const createCommentInputSchema = createCommentSchema.extend({
  taskId: taskIdOrNumber,
})
const commentIdSchema = pathSegmentSchema('Comment ID')
const updateCommentInputSchema = updateCommentSchema.extend({
  taskId: taskIdOrNumber,
  commentId: commentIdSchema,
})
const deleteCommentSchema = z.object({
  taskId: taskIdOrNumber,
  commentId: commentIdSchema,
})
export const commentOperations = [
  defineOperation(listCommentsSchema, {
    path: ['comment', 'list'],
    description: 'List comments for a task.',
    positionalArgs: ['taskId'],
    kind: 'read',
    routes: ['GET /api/tasks/:taskId/comments'],
    cli: {
      group: { description: 'Manage comments', order: 2 },
      output: {
        kind: 'list',
        omitKey: 'content',
        fullOption: '--full',
        fullDescription: 'Include full comment content in the output',
      },
    },
    run: (client, { taskId }) =>
      requestJson(
        client.api.tasks[':taskId'].comments.$get({
          param: { taskId: String(taskId) },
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
  defineOperation(deleteCommentSchema, {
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
