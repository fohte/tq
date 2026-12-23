import { zValidator } from '@hono/zod-validator'
import { and, asc, desc, eq, getTableColumns } from 'drizzle-orm'
import { Hono } from 'hono'
import { createFactory } from 'hono/factory'

import { db } from '#db/connection'
import { taskComments } from '#db/schema'
import { setChangeEventTaskIds } from '#lib/change-events'
import { firstOrThrow } from '#lib/drizzle-utils'
import { type EditAuthorInfo, getCommentAuthors, recordEdit } from '#lib/edits'
import {
  getOutgoingTaskLinkIds,
  getTaskLinkChangeEventIds,
} from '#routes/tasks/change-event-task-ids'
import { toTaskLinkSyncResponse } from '#routes/tasks/link-sync-response'
import { findTaskByIdOrNumber, type TaskEnv } from '#routes/tasks/shared'
import {
  createCommentSchema,
  listCommentsQuerySchema,
  updateCommentSchema,
} from '#schemas/task-comment'
import { syncTaskLinks } from '#services/task-links'

const { content: commentContentColumn, ...commentRowColumns } =
  getTableColumns(taskComments)
void commentContentColumn

function commentRowToResponse(
  comment: Omit<typeof taskComments.$inferSelect, 'content'>,
  author: EditAuthorInfo | null,
) {
  return {
    id: comment.id,
    taskId: comment.taskId,
    createdAt: comment.createdAt.toISOString(),
    updatedAt: comment.updatedAt.toISOString(),
    author,
  }
}

function commentToResponse(
  comment: typeof taskComments.$inferSelect,
  author: EditAuthorInfo | null = null,
) {
  const { id, taskId, ...rest } = commentRowToResponse(comment, author)
  return { id, taskId, content: comment.content, ...rest }
}

function findTaskComment(taskId: string, commentId: string) {
  return db.query.taskComments.findFirst({
    where: and(eq(taskComments.id, commentId), eq(taskComments.taskId, taskId)),
  })
}

const factory = createFactory<TaskEnv, '/:taskId/comments'>()

const requireTask = factory.createMiddleware(async (c, next) => {
  const task = await findTaskByIdOrNumber(c.req.param('taskId'))
  if (!task) {
    return c.json({ error: 'Task not found' }, 404)
  }

  c.set('task', task)
  return next()
})

export const taskCommentsApp = new Hono<TaskEnv>()
  .use('/:taskId/comments/*', requireTask)
  .get(
    '/:taskId/comments',
    zValidator('query', listCommentsQuerySchema),
    async (c) => {
      const taskId = c.get('task').id
      const {
        view = 'full',
        order = 'asc',
        limit,
        offset,
      } = c.req.valid('query')
      const direction = order === 'desc' ? desc : asc

      const paginate = <
        Query extends {
          limit: (limit: number) => Query
          offset: (offset: number) => Query
        },
      >(
        query: Query,
      ) => {
        if (typeof limit === 'number') query = query.limit(limit)
        if (offset !== undefined) query = query.offset(offset)
        return query
      }
      const where = eq(taskComments.taskId, taskId)
      // The id breaks ties so that pages never overlap or skip comments.
      const orderBy = [
        direction(taskComments.createdAt),
        direction(taskComments.id),
      ]

      if (view === 'row') {
        const rows = await paginate(
          db
            .select(commentRowColumns)
            .from(taskComments)
            .where(where)
            .orderBy(...orderBy)
            .$dynamic(),
        )
        const authors = await getCommentAuthors(rows.map((row) => row.id))

        return c.json(
          rows.map((row) =>
            commentRowToResponse(row, authors.get(row.id) ?? null),
          ),
          200,
        )
      }

      const comments = await paginate(
        db
          .select()
          .from(taskComments)
          .where(where)
          .orderBy(...orderBy)
          .$dynamic(),
      )
      const authors = await getCommentAuthors(comments.map((c) => c.id))

      return c.json(
        comments.map((c) => commentToResponse(c, authors.get(c.id) ?? null)),
        200,
      )
    },
  )
  .get('/:taskId/comments/:commentId', async (c) => {
    const taskId = c.get('task').id
    const commentId = c.req.param('commentId')

    const comment = await findTaskComment(taskId, commentId)
    if (!comment) {
      return c.json({ error: 'Comment not found' }, 404)
    }

    const authors = await getCommentAuthors([commentId])

    return c.json(
      commentToResponse(comment, authors.get(commentId) ?? null),
      200,
    )
  })
  .post(
    '/:taskId/comments',
    zValidator('json', createCommentSchema),
    async (c) => {
      const taskId = c.get('task').id
      const previousTaskLinkIds = await getOutgoingTaskLinkIds(taskId)
      const input = c.req.valid('json')
      const author = c.get('author')

      const comment = await db.transaction(async (tx) => {
        const comment = firstOrThrow(
          await tx
            .insert(taskComments)
            .values({
              taskId,
              content: input.content,
            })
            .returning(),
        )

        await recordEdit(
          tx,
          { taskId, commentId: comment.id },
          { action: 'create' },
          author,
        )

        return comment
      })

      const linkSync = await syncTaskLinks(taskId)
      setChangeEventTaskIds(
        c,
        getTaskLinkChangeEventIds(
          taskId,
          previousTaskLinkIds,
          linkSync.outgoing.map(({ id }) => id),
          false,
        ),
      )

      return c.json(
        {
          ...commentToResponse(comment, author),
          linkSync: toTaskLinkSyncResponse(linkSync),
        },
        201,
      )
    },
  )
  .patch(
    '/:taskId/comments/:commentId',
    zValidator('json', updateCommentSchema),
    async (c) => {
      const taskId = c.get('task').id
      const previousTaskLinkIds = await getOutgoingTaskLinkIds(taskId)
      const commentId = c.req.param('commentId')
      const author = c.get('author')

      const existing = await findTaskComment(taskId, commentId)
      if (!existing) {
        return c.json({ error: 'Comment not found' }, 404)
      }

      const input = c.req.valid('json')
      const contentChanged = input.content !== existing.content

      const updated = await db.transaction(async (tx) => {
        const updated = firstOrThrow(
          await tx
            .update(taskComments)
            .set({ content: input.content, updatedAt: new Date() })
            .where(eq(taskComments.id, commentId))
            .returning(),
        )

        if (contentChanged) {
          await recordEdit(
            tx,
            { taskId, commentId },
            { action: 'update', field: 'content' },
            author,
          )
        }

        return updated
      })

      const linkSync = await syncTaskLinks(taskId)
      setChangeEventTaskIds(
        c,
        getTaskLinkChangeEventIds(
          taskId,
          previousTaskLinkIds,
          linkSync.outgoing.map(({ id }) => id),
          false,
        ),
      )

      const authors = await getCommentAuthors([commentId])

      return c.json(
        {
          ...commentToResponse(updated, authors.get(commentId) ?? null),
          linkSync: toTaskLinkSyncResponse(linkSync),
        },
        200,
      )
    },
  )
  .delete('/:taskId/comments/:commentId', async (c) => {
    const taskId = c.get('task').id
    const previousTaskLinkIds = await getOutgoingTaskLinkIds(taskId)
    const commentId = c.req.param('commentId')

    const existing = await findTaskComment(taskId, commentId)
    if (!existing) {
      return c.json({ error: 'Comment not found' }, 404)
    }

    await db.delete(taskComments).where(eq(taskComments.id, commentId))

    const linkSync = await syncTaskLinks(taskId)
    setChangeEventTaskIds(
      c,
      getTaskLinkChangeEventIds(
        taskId,
        previousTaskLinkIds,
        linkSync.outgoing.map(({ id }) => id),
        false,
      ),
    )

    return c.body(null, 204)
  })
