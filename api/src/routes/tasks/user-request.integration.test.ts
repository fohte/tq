import type { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { asc, eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'

import { app } from '#app'
import { db } from '#db/connection'
import { labels, taskRelations } from '#db/schema'
import { callMcpTool, connectMcpClient } from '#routes/mcp/testing'
import { createLabel, createTask } from '#routes/tasks/testing'
import { jsonBody, setupTestDb } from '#testing'

setupTestDb()

let client: Client

beforeEach(async () => {
  client = await connectMcpClient()
})

afterEach(async () => {
  await client.close()
})

const ASK_USER =
  'If the user agreed to drop this request, ask the user to close the task in the web app.'
const errors = {
  notPlanned: `Tasks labeled "user-request" cannot be closed as not_planned by an LLM author. ${ASK_USER}`,
  duplicate: `Tasks labeled "user-request" can be closed as duplicate by an LLM author only when duplicateOfTaskId points to a todo task that also has the "user-request" label. ${ASK_USER}`,
  removeLabel: `An LLM author cannot remove the "user-request" label from a task. ${ASK_USER}`,
  deleteTask: `An LLM author cannot delete a task labeled "user-request". ${ASK_USER}`,
  changeLabel: `An LLM author cannot delete or rename the "user-request" label. ${ASK_USER}`,
}

async function send(
  method: string,
  path: string,
  body?: unknown,
  author = 'llm:example-agent',
) {
  const res = await app.request(path, {
    method,
    headers: { 'Content-Type': 'application/json', 'X-Author': author },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  return {
    status: res.status,
    body: res.status === 204 ? null : await jsonBody(res),
  }
}

const refused = (error: string) => ({ status: 400, body: { error } })

const createRequest = (title = 'Requested work') =>
  createTask(title, { labels: ['user-request'] })

async function snapshot() {
  return {
    tasks: (await send('GET', '/api/tasks?status=todo,completed')).body,
    labels: await db.select().from(labels).orderBy(asc(labels.name)),
    relations: await db.select().from(taskRelations),
  }
}

async function closedState(taskId: string) {
  const { body } = await send('GET', `/api/tasks/${taskId}`)
  const relations = await db
    .select({ targetTaskId: taskRelations.targetTaskId })
    .from(taskRelations)
    .where(eq(taskRelations.sourceTaskId, taskId))
  const { status, statusReason } = z
    .object({ status: z.string(), statusReason: z.string().nullable() })
    .parse(body)
  return {
    status,
    statusReason,
    duplicateOf: relations.map((r) => r.targetTaskId).sort(),
  }
}

const closeRoutes = [
  {
    route: 'POST /complete',
    close: (id: string, body: object, author?: string) =>
      send('POST', `/api/tasks/${id}/complete`, body, author),
  },
  {
    route: 'PATCH /status',
    close: (id: string, body: object, author?: string) =>
      send(
        'PATCH',
        `/api/tasks/${id}/status`,
        { status: 'completed', ...body },
        author,
      ),
  },
]

describe.each(closeRoutes)('closing a user-request task by $route', (r) => {
  it('refuses not_planned and disallowed duplicates without changes', async () => {
    const task = await createRequest()
    const unlabeled = await createTask('Unlabeled')
    const closed = await createRequest('Closed request')
    await send('POST', `/api/tasks/${closed.id}/complete`, {
      statusReason: 'completed',
    })
    const before = await snapshot()

    const results = []
    for (const body of [
      { statusReason: 'not_planned' },
      { statusReason: 'duplicate' },
      { statusReason: 'duplicate', duplicateOfTaskId: unlabeled.id },
      { statusReason: 'duplicate', duplicateOfTaskId: closed.id },
    ]) {
      results.push(await r.close(task.id, body))
    }

    expect(results).toEqual([
      refused(errors.notPlanned),
      refused(errors.duplicate),
      refused(errors.duplicate),
      refused(errors.duplicate),
    ])
    expect(await snapshot()).toEqual(before)
  })

  it('allows a duplicate of an open user-request task', async () => {
    const task = await createRequest()
    const target = await createRequest('Same request')

    const res = await r.close(task.id, {
      statusReason: 'duplicate',
      duplicateOfTaskId: target.number,
    })

    expect(res.status).toBe(200)
    expect(await closedState(task.id)).toEqual({
      status: 'completed',
      statusReason: 'duplicate',
      duplicateOf: [target.id],
    })
  })

  it.each(['human', 'service:example-worker'])(
    'allows not_planned by %s',
    async (author) => {
      const task = await createRequest()

      const res = await r.close(
        task.id,
        { statusReason: 'not_planned' },
        author,
      )

      expect(res.status).toBe(200)
    },
  )
})

describe('changing the reason of a closed user-request task', () => {
  const closeAs = (id: string, body: object) =>
    send('PATCH', `/api/tasks/${id}/status`, { status: 'completed', ...body })

  it('refuses not_planned and re-pointing to a disallowed target', async () => {
    const task = await createRequest()
    const target = await createRequest('Same request')
    const unlabeled = await createTask('Unlabeled')
    await closeAs(task.id, {
      statusReason: 'duplicate',
      duplicateOfTaskId: target.id,
    })
    const before = await snapshot()

    expect(await closeAs(task.id, { statusReason: 'not_planned' })).toEqual(
      refused(errors.notPlanned),
    )
    expect(
      await closeAs(task.id, {
        statusReason: 'duplicate',
        duplicateOfTaskId: unlabeled.id,
      }),
    ).toEqual(refused(errors.duplicate))
    expect(await snapshot()).toEqual(before)
  })

  it('allows re-pointing to another open user-request task', async () => {
    const task = await createRequest()
    const first = await createRequest('First')
    const second = await createRequest('Second')
    await closeAs(task.id, {
      statusReason: 'duplicate',
      duplicateOfTaskId: first.id,
    })

    await closeAs(task.id, {
      statusReason: 'duplicate',
      duplicateOfTaskId: second.id,
    })

    expect(await closedState(task.id)).toEqual({
      status: 'completed',
      statusReason: 'duplicate',
      duplicateOf: [first.id, second.id].sort(),
    })
  })
})

describe('other operations by an LLM author', () => {
  it('refuses removing the label and deleting the task or label', async () => {
    const task = await createRequest()
    const [label] = await db.select().from(labels)
    const labelPath = `/api/labels/${String(label?.id)}`
    const before = await snapshot()

    expect(
      await send('PATCH', `/api/tasks/${task.id}`, {
        title: 'Changed',
        labels: ['User-Request'],
      }),
    ).toEqual(refused(errors.removeLabel))
    expect(await send('DELETE', `/api/tasks/${task.id}`)).toEqual(
      refused(errors.deleteTask),
    )
    expect(await send('PATCH', labelPath, { name: 'renamed' })).toEqual(
      refused(errors.changeLabel),
    )
    expect(await send('DELETE', labelPath)).toEqual(refused(errors.changeLabel))
    expect(await snapshot()).toEqual(before)
  })

  it('refuses the same through MCP', async () => {
    const task = await createRequest()
    const [label] = await db.select().from(labels)
    const before = await snapshot()

    const toolError = (text: string) => ({
      isError: true,
      content: [{ type: 'text', text }],
    })
    expect(
      await callMcpTool(client, 'task_delete', { taskId: task.id }),
    ).toEqual(toolError(errors.deleteTask))
    expect(
      await callMcpTool(client, 'label_update', {
        id: label?.id,
        name: 'renamed',
        agent: 'example-agent',
      }),
    ).toEqual(toolError(errors.changeLabel))
    expect(
      await callMcpTool(client, 'label_delete', { id: label?.id }),
    ).toEqual(toolError(errors.changeLabel))
    expect(await snapshot()).toEqual(before)
  })

  it('refuses deleting the label even when no task has it', async () => {
    const label = await createLabel('user-request')

    expect(await send('DELETE', `/api/labels/${label.id}`)).toEqual(
      refused(errors.changeLabel),
    )
  })

  it('allows the operations that keep the request', async () => {
    const task = await createRequest()
    const [label] = await db.select().from(labels)
    const other = await createLabel('user-request/sub')
    const unrelated = await createTask('Unrelated')
    const taskPath = `/api/tasks/${task.id}`

    const results = [
      await send('PATCH', taskPath, { labels: ['user-request', 'extra'] }),
      await send('PATCH', `/api/labels/${String(label?.id)}`, {
        context: 'work',
      }),
      await send('POST', `${taskPath}/complete`, {
        statusReason: 'completed',
      }),
      await send('PATCH', `${taskPath}/status`, { status: 'todo' }),
      await send('PATCH', `/api/labels/${other.id}`, { name: 'renamed' }),
      await send('DELETE', `/api/labels/${other.id}`),
      await send('POST', `/api/tasks/${unrelated.id}/complete`, {
        statusReason: 'not_planned',
      }),
      await send('DELETE', `/api/tasks/${unrelated.id}`),
    ]

    expect(results.map((res) => res.status)).toEqual([
      200, 200, 200, 200, 200, 204, 200, 204,
    ])
  })
})

describe.each(['human', 'service:example-worker'])(
  'other operations by %s',
  (author) => {
    it('allows removing the label and deleting the task and label', async () => {
      const task = await createRequest()
      const [label] = await db.select().from(labels)
      const labelPath = `/api/labels/${String(label?.id)}`
      const taskPath = `/api/tasks/${task.id}`

      const results = [
        await send('PATCH', taskPath, { labels: [] }, author),
        await send('PATCH', taskPath, { labels: ['user-request'] }, author),
        await send('DELETE', taskPath, undefined, author),
        await send('PATCH', labelPath, { name: 'renamed' }, author),
        await send('DELETE', labelPath, undefined, author),
      ]

      expect(results.map((res) => res.status)).toEqual([
        200, 200, 204, 200, 204,
      ])
    })
  },
)
