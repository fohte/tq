import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import { app } from '#app'
import { db } from '#db/connection'
import { taskComments } from '#db/schema'
import { withoutLinkSync } from '#routes/tasks/testing'
import { createTaskCommentResponseSchema } from '#schemas/task-response'
import {
  assertDefined,
  captureDbQueries,
  jsonBody,
  setupTestDb,
} from '#testing'

setupTestDb()

const TEST_UUID = '550e8400-e29b-41d4-a716-446655440000'

interface CommentResponse {
  id: string
  taskId: string
  content: string
  createdAt: string
  updatedAt: string
  author: {
    kind: 'human' | 'llm' | 'service' | 'system'
    agent: string | null
  } | null
  linkSync?: unknown
}

describe('task comments API', () => {
  describe('POST /api/tasks/:taskId/comments', () => {
    it('creates a comment on a task', async () => {
      const task = await createTask('My task')

      const res = await app.request(`/api/tasks/${task.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'First comment' }),
      })

      expect(res.status).toBe(201)
      const body = await jsonBody<CommentResponse>(res)
      expect(body.content).toBe('First comment')
      expect(body.taskId).toBe(task.id)
      expect(body.id).toBeDefined()
    })

    it('responds with the documented comment shape', async () => {
      const task = await createTask('My task')

      const res = await app.request(`/api/tasks/${task.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'First comment' }),
      })
      const body = await jsonBody<CommentResponse>(res)

      const getActual = () => ({
        status: res.status,
        body: createTaskCommentResponseSchema.parse(body),
      })
      expect(getActual()).toEqual({ status: 201, body })
    })

    it('returns 404 for non-existent task', async () => {
      const res = await app.request(`/api/tasks/${TEST_UUID}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Comment' }),
      })

      expect(res.status).toBe(404)
    })

    it('returns 400 for empty content', async () => {
      const task = await createTask('My task')

      const res = await app.request(`/api/tasks/${task.id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: '' }),
      })

      expect(res.status).toBe(400)
    })
  })

  describe('GET /api/tasks/:taskId/comments', () => {
    it('returns empty list when no comments exist', async () => {
      const task = await createTask('My task')

      const res = await app.request(`/api/tasks/${task.id}/comments`)

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual([])
    })

    it('returns comments in chronological order', async () => {
      const task = await createTask('My task')

      await createCommentAt(task.id, 'Second', '2026-01-02T00:00:00.000Z')
      await createCommentAt(task.id, 'Third', '2026-01-03T00:00:00.000Z')
      await createCommentAt(task.id, 'First', '2026-01-01T00:00:00.000Z')

      const res = await app.request(`/api/tasks/${task.id}/comments`)

      expect(res.status).toBe(200)
      const body = await jsonBody<CommentResponse[]>(res)
      expect(body).toHaveLength(3)
      expect(body.map((c) => c.content)).toEqual(['First', 'Second', 'Third'])
    })

    it('returns 404 for non-existent task', async () => {
      const res = await app.request(`/api/tasks/${TEST_UUID}/comments`)

      expect(res.status).toBe(404)
    })

    it('accepts the task number in place of the UUID', async () => {
      const task = await createTask('My task')
      const comment = await createComment(task.id, 'A comment')

      const res = await app.request(
        `/api/tasks/${String(task.number)}/comments`,
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<CommentResponse[]>(res)
      expect(body).toEqual([withoutLinkSync(comment)])
    })

    it('does not return comments from other tasks', async () => {
      const task1 = await createTask('Task 1')
      const task2 = await createTask('Task 2')

      await createComment(task1.id, 'Comment on task 1')
      await createComment(task2.id, 'Comment on task 2')

      const res = await app.request(`/api/tasks/${task1.id}/comments`)

      expect(res.status).toBe(200)
      const body = await jsonBody<CommentResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].content).toBe('Comment on task 1')
    })

    it('reports each comment author independently', async () => {
      const task = await createTask('My task')
      const humanComment = await createCommentAt(
        task.id,
        'From a human',
        '2026-01-01T00:00:00.000Z',
      )
      const llmComment = await createCommentAt(
        task.id,
        'From an llm',
        '2026-01-02T00:00:00.000Z',
        { 'X-Author': 'llm:claude-opus-5' },
      )

      const res = await app.request(`/api/tasks/${task.id}/comments`)

      expect(res.status).toBe(200)
      expect(await jsonBody<CommentResponse[]>(res)).toEqual([
        {
          ...withoutLinkSync(humanComment),
          author: { kind: 'human', agent: null },
        },
        {
          ...withoutLinkSync(llmComment),
          author: { kind: 'llm', agent: 'claude-opus-5' },
        },
      ])
    })
  })

  describe('GET /api/tasks/:taskId/comments with a query', () => {
    async function createCommentsAtSameTime(taskId: string) {
      const createdAt = new Date('2026-01-02T03:04:05.000Z')
      await db.insert(taskComments).values(
        ['c', 'a', 'e', 'b', 'd'].map((id) => ({
          id,
          taskId,
          content: `Comment ${id}`,
          createdAt,
        })),
      )
    }

    async function listIds(taskId: string, query: string) {
      const res = await app.request(`/api/tasks/${taskId}/comments?${query}`)
      const body = await jsonBody<CommentResponse[]>(res)
      return body.map((c) => c.id)
    }

    it('returns the newest comments first and continues from offset', async () => {
      const task = await createTask('My task')
      await createCommentAt(task.id, 'First', '2026-01-01T00:00:00.000Z')
      await createCommentAt(task.id, 'Second', '2026-01-02T00:00:00.000Z')
      await createCommentAt(task.id, 'Third', '2026-01-03T00:00:00.000Z')

      const pages = await Promise.all(
        [0, 2].map(async (offset) => {
          const res = await app.request(
            `/api/tasks/${task.id}/comments?order=desc&limit=2&offset=${String(offset)}`,
          )
          const body = await jsonBody<CommentResponse[]>(res)
          return body.map((c) => c.content)
        }),
      )

      expect(pages).toEqual([['Third', 'Second'], ['First']])
    })

    it.each([
      {
        view: 'full',
        order: 'asc',
        expected: [['a', 'b'], ['c', 'd'], ['e']],
      },
      {
        view: 'full',
        order: 'desc',
        expected: [['e', 'd'], ['c', 'b'], ['a']],
      },
      {
        view: 'row',
        order: 'desc',
        expected: [['e', 'd'], ['c', 'b'], ['a']],
      },
    ])(
      'pages through comments created at the same time in $order order with view=$view',
      async ({ view, order, expected }) => {
        const task = await createTask('My task')
        await createCommentsAtSameTime(task.id)

        const pages = await Promise.all(
          [0, 2, 4].map((offset) =>
            listIds(
              task.id,
              `view=${view}&order=${order}&limit=2&offset=${String(offset)}`,
            ),
          ),
        )

        expect(pages).toEqual(expected)
      },
    )

    it('returns every comment when limit is unlimited', async () => {
      const task = await createTask('My task')
      await createCommentsAtSameTime(task.id)

      expect(await listIds(task.id, 'limit=unlimited')).toEqual([
        'a',
        'b',
        'c',
        'd',
        'e',
      ])
    })

    it('neither reads nor returns content with view=row', async () => {
      const task = await createTask('My task')
      const comment = await createComment(task.id, 'A comment')

      const { result: res, queries } = await captureDbQueries(async () =>
        app.request(`/api/tasks/${task.id}/comments?view=row`),
      )

      const body: unknown = await res.json()
      const readContent = queries.some(({ query }) =>
        query.includes('"task_comments"."content"'),
      )
      expect(rowViewSnapshot(body, readContent)).toEqual({
        body: [
          {
            id: comment.id,
            taskId: task.id,
            createdAt: comment.createdAt,
            updatedAt: comment.updatedAt,
            author: { kind: 'human', agent: null },
          },
        ],
        readContent: false,
      })
    })

    it.each([
      'limit=0',
      'limit=101',
      'limit=1.5',
      'offset=-1',
      'order=newest',
      'view=summary',
    ])('returns 400 for %s', async (query) => {
      const task = await createTask('My task')

      const res = await app.request(`/api/tasks/${task.id}/comments?${query}`)

      expect(res.status).toBe(400)
    })
  })

  describe('GET /api/tasks/:taskId/comments/:commentId', () => {
    it('accepts the task number and UUID', async () => {
      const task = await createTask('My task')
      await createComment(task.id, 'Another comment')
      const comment = await createComment(task.id, 'Requested comment', {
        'X-Author': 'llm:example-agent',
      })

      const responses = await Promise.all([
        app.request(`/api/tasks/${String(task.number)}/comments/${comment.id}`),
        app.request(`/api/tasks/${task.id}/comments/${comment.id}`),
      ])
      const actual = await Promise.all(
        responses.map((res) => responseSnapshot<CommentResponse>(res)),
      )
      expect(actual).toEqual([
        {
          status: 200,
          body: {
            ...withoutLinkSync(comment),
            author: { kind: 'llm', agent: 'example-agent' },
          },
        },
        {
          status: 200,
          body: {
            ...withoutLinkSync(comment),
            author: { kind: 'llm', agent: 'example-agent' },
          },
        },
      ])
    })

    it('returns 404 for a non-existent task', async () => {
      const res = await app.request(
        `/api/tasks/${TEST_UUID}/comments/${TEST_UUID}`,
      )

      expect(await responseSnapshot(res)).toEqual({
        status: 404,
        body: { error: 'Task not found' },
      })
    })

    it('returns 404 for a non-existent comment', async () => {
      const task = await createTask('My task')

      const res = await app.request(
        `/api/tasks/${task.id}/comments/${TEST_UUID}`,
      )

      expect(await responseSnapshot(res)).toEqual({
        status: 404,
        body: { error: 'Comment not found' },
      })
    })

    it('returns 404 when the comment belongs to another task', async () => {
      const task1 = await createTask('Task 1')
      const task2 = await createTask('Task 2')
      const comment = await createComment(task1.id, 'Comment on task 1')

      const res = await app.request(
        `/api/tasks/${task2.id}/comments/${comment.id}`,
      )

      expect(await responseSnapshot(res)).toEqual({
        status: 404,
        body: { error: 'Comment not found' },
      })
    })
  })

  describe('PATCH /api/tasks/:taskId/comments/:commentId', () => {
    it('updates a comment', async () => {
      const task = await createTask('My task')
      const comment = await createComment(task.id, 'Original')

      const res = await app.request(
        `/api/tasks/${task.id}/comments/${comment.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: 'Updated' }),
        },
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<CommentResponse>(res)
      expect(body.content).toBe('Updated')
    })

    it('returns 404 for non-existent comment', async () => {
      const task = await createTask('My task')

      const res = await app.request(
        `/api/tasks/${task.id}/comments/${TEST_UUID}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: 'Updated' }),
        },
      )

      expect(res.status).toBe(404)
    })

    it('returns 404 when comment belongs to a different task', async () => {
      const task1 = await createTask('Task 1')
      const task2 = await createTask('Task 2')
      const comment = await createComment(task1.id, 'Comment on task 1')

      const res = await app.request(
        `/api/tasks/${task2.id}/comments/${comment.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: 'Updated' }),
        },
      )

      expect(res.status).toBe(404)
    })
  })

  describe('DELETE /api/tasks/:taskId/comments/:commentId', () => {
    it('deletes a comment', async () => {
      const task = await createTask('My task')
      const comment = await createComment(task.id, 'To delete')

      const res = await app.request(
        `/api/tasks/${task.id}/comments/${comment.id}`,
        { method: 'DELETE' },
      )

      expect(res.status).toBe(204)

      const listRes = await app.request(`/api/tasks/${task.id}/comments`)
      expect(await jsonBody<CommentResponse[]>(listRes)).toEqual([])
    })

    it('returns 404 for non-existent comment', async () => {
      const task = await createTask('My task')

      const res = await app.request(
        `/api/tasks/${task.id}/comments/${TEST_UUID}`,
        { method: 'DELETE' },
      )

      expect(res.status).toBe(404)
    })
  })
})

async function createTask(title: string) {
  const res = await app.request('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  })
  if (res.status !== 201) {
    throw new Error(
      `Failed to create task: ${String(res.status)} ${await res.text()}`,
    )
  }
  return jsonBody<{ id: string; number: number }>(res)
}

async function responseSnapshot<T = unknown>(res: Response) {
  return { status: res.status, body: await jsonBody<T>(res) }
}

async function createComment(
  taskId: string,
  content: string,
  headers: Record<string, string> = {},
) {
  const res = await app.request(`/api/tasks/${taskId}/comments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ content }),
  })
  if (res.status !== 201) {
    throw new Error(
      `Failed to create comment: ${String(res.status)} ${await res.text()}`,
    )
  }
  return jsonBody<CommentResponse>(res)
}

function rowViewSnapshot(body: unknown, readContent: boolean) {
  return { body, readContent }
}

// Each test runs in one transaction, so `now()` gives every comment the same
// creation time.
async function createCommentAt(
  taskId: string,
  content: string,
  createdAt: string,
  headers: Record<string, string> = {},
) {
  const comment = await createComment(taskId, content, headers)
  await db
    .update(taskComments)
    .set({ createdAt: new Date(createdAt) })
    .where(eq(taskComments.id, comment.id))
  return { ...comment, createdAt }
}
