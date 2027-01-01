import type { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { app } from '#app'
import {
  callMcpTool,
  connectMcpClient,
  parseToolJson,
} from '#routes/mcp/testing'
import {
  createTask,
  type TaskResponse,
  withoutLinkSync,
} from '#routes/tasks/testing'
import { jsonBody, passthroughSchema, setupTestDb } from '#testing'

setupTestDb()

// These tests confirm that data written through an MCP write tool is visible,
// in the same shape, through the plain REST routes the web UI reads from —
// not the MCP read tools (read-tools.integration.test.ts) and not the write
// tool's own response (write-tools.integration.test.ts).

let client: Client

beforeEach(async () => {
  client = await connectMcpClient()
})

afterEach(async () => {
  await client.close()
})

function taskCustomFieldValuesSnapshot<Value>(value: Value): Value {
  return value
}

describe('REST/MCP parity', () => {
  it('a task created via task_create is visible through GET /api/tasks/:id', async () => {
    const created = await callMcpTool(client, 'task_create', {
      title: 'Write and read back',
      context: 'work',
    })
    const data = passthroughSchema<TaskResponse>().parse(parseToolJson(created))

    const res = await app.request(`/api/tasks/${data.id}`)
    expect(res.status).toBe(200)

    expect(await jsonBody(res)).toEqual({
      ...withoutLinkSync(data),
      titleAuthor: { kind: 'llm', agent: 'mcp' },
      descriptionAuthor: { kind: 'llm', agent: 'mcp' },
      createdBy: { kind: 'llm', agent: 'mcp' },
      commentCount: 0,
      waiting: [],
      mentions: [],
      childCompletionCount: { total: 0, completed: 0 },
      checklistCompletionCount: { total: 0, completed: 0 },
      checklists: [],
      pages: [],
      timeBlocks: [],
      links: { outgoing: [], incoming: [] },
      labels: [],
      parentNumber: null,
      parentTitle: null,
      duplicateOfNumber: null,
      duplicateOfTask: null,
      githubBlockers: [],
      blockedByGithubRefs: [],
      blockedBy: [],
      blocking: [],
    })
  })

  it('a task created via task_create with an explicit agent is attributed to that agent through GET /api/tasks/:id', async () => {
    const created = await callMcpTool(client, 'task_create', {
      title: 'Attributed via MCP',
      agent: 'claude-opus-5',
    })
    const data = passthroughSchema<TaskResponse>().parse(parseToolJson(created))

    const res = await app.request(`/api/tasks/${data.id}`)
    expect(res.status).toBe(200)

    expect(await jsonBody(res)).toEqual({
      ...withoutLinkSync(data),
      titleAuthor: { kind: 'llm', agent: 'claude-opus-5' },
      descriptionAuthor: { kind: 'llm', agent: 'claude-opus-5' },
      createdBy: { kind: 'llm', agent: 'claude-opus-5' },
      commentCount: 0,
      waiting: [],
      mentions: [],
      childCompletionCount: { total: 0, completed: 0 },
      checklistCompletionCount: { total: 0, completed: 0 },
      checklists: [],
      pages: [],
      timeBlocks: [],
      links: { outgoing: [], incoming: [] },
      labels: [],
      parentNumber: null,
      parentTitle: null,
      duplicateOfNumber: null,
      duplicateOfTask: null,
      githubBlockers: [],
      blockedByGithubRefs: [],
      blockedBy: [],
      blocking: [],
    })
  })

  it('a task created via task_create is visible through GET /api/tasks (list)', async () => {
    const created = await callMcpTool(client, 'task_create', {
      title: 'Listed via MCP',
      context: 'work',
    })
    const data = passthroughSchema<TaskResponse>().parse(parseToolJson(created))

    const res = await app.request(
      '/api/tasks?view=full&status=all&limit=unlimited&context=work',
    )
    expect(res.status).toBe(200)

    expect(await jsonBody<unknown[]>(res)).toEqual([
      {
        ...withoutLinkSync(data),
        hasUnresolvedWait: false,
        parentNumber: null,
        duplicateOfNumber: null,
        blockedByNumbers: [],
        blockedByGithubRefs: [],
        labels: [],
        childCompletionCount: { total: 0, completed: 0 },
        checklistCompletionCount: { total: 0, completed: 0 },
      },
    ])
  })

  it('a title updated via task_update is visible through GET /api/tasks/:id', async () => {
    const task = await createTask('Original title')

    const updated = await callMcpTool(client, 'task_update', {
      taskId: task.id,
      title: 'Updated via MCP',
    })
    const data = passthroughSchema<TaskResponse>().parse(parseToolJson(updated))

    const res = await app.request(`/api/tasks/${task.id}`)
    expect(res.status).toBe(200)

    expect(await jsonBody(res)).toEqual({
      ...data,
      titleAuthor: { kind: 'llm', agent: 'mcp' },
      descriptionAuthor: { kind: 'human', agent: null },
      createdBy: { kind: 'human', agent: null },
      commentCount: 0,
      waiting: [],
      mentions: [],
      childCompletionCount: { total: 0, completed: 0 },
      checklistCompletionCount: { total: 0, completed: 0 },
      checklists: [],
      pages: [],
      timeBlocks: [],
      links: { outgoing: [], incoming: [] },
      labels: [],
      parentNumber: null,
      parentTitle: null,
      duplicateOfNumber: null,
      duplicateOfTask: null,
      githubBlockers: [],
      blockedByGithubRefs: [],
      blockedBy: [],
      blocking: [],
    })
  })

  it('labels replaced via task_update, including newly created ones, are visible through GET /api/tasks/:id', async () => {
    const task = await createTask('Needs a label', { labels: ['urgent'] })

    const updated = await callMcpTool(client, 'task_update', {
      taskId: task.id,
      labels: ['urgent', 'new-label'],
    })
    const data = passthroughSchema<TaskResponse>().parse(parseToolJson(updated))

    const res = await app.request(`/api/tasks/${task.id}`)
    expect(res.status).toBe(200)

    const body = await jsonBody<TaskResponse>(res)
    body.labels = body.labels.toSorted()

    expect(body).toEqual({
      ...data,
      titleAuthor: { kind: 'human', agent: null },
      descriptionAuthor: { kind: 'human', agent: null },
      createdBy: { kind: 'human', agent: null },
      commentCount: 0,
      waiting: [],
      mentions: [],
      childCompletionCount: { total: 0, completed: 0 },
      checklistCompletionCount: { total: 0, completed: 0 },
      checklists: [],
      pages: [],
      timeBlocks: [],
      links: { outgoing: [], incoming: [] },
      labels: data.labels.toSorted(),
      parentNumber: null,
      parentTitle: null,
      duplicateOfNumber: null,
      duplicateOfTask: null,
      githubBlockers: [],
      blockedByGithubRefs: [],
      blockedBy: [],
      blocking: [],
    })
  })

  it('setting a task to completed via task_complete is visible through GET /api/tasks/:id', async () => {
    const task = await createTask('Complete via MCP')

    const completed = await callMcpTool(client, 'task_complete', {
      taskId: task.id,
      statusReason: 'completed',
    })
    const data = passthroughSchema<TaskResponse>().parse(
      parseToolJson(completed),
    )

    const res = await app.request(`/api/tasks/${task.id}`)
    expect(res.status).toBe(200)

    expect(await jsonBody(res)).toEqual({
      ...data,
      titleAuthor: { kind: 'human', agent: null },
      descriptionAuthor: { kind: 'human', agent: null },
      createdBy: { kind: 'human', agent: null },
      commentCount: 0,
      waiting: [],
      mentions: [],
      childCompletionCount: { total: 0, completed: 0 },
      checklistCompletionCount: { total: 0, completed: 0 },
      checklists: [],
      pages: [],
      timeBlocks: [],
      links: { outgoing: [], incoming: [] },
      labels: [],
      parentNumber: null,
      parentTitle: null,
      duplicateOfNumber: null,
      duplicateOfTask: null,
      githubBlockers: [],
      blockedByGithubRefs: [],
      blockedBy: [],
      blocking: [],
    })
  })

  it('creates, updates, and clears custom field values through MCP tools', async () => {
    const projectResponse = await app.request('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'MCP Sample Observatory' }),
    })
    const project = await jsonBody<{ id: string }>(projectResponse)
    const fieldResponse = await app.request(
      `/api/projects/${project.id}/fields`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Signal Phase',
          options: ['Early Arc', 'Late Arc'],
        }),
      },
    )
    const field = await jsonBody<{
      id: string
      name: string
      options: Array<{ id: string; name: string }>
    }>(fieldResponse)
    const [firstOption, secondOption] = field.options
    if (firstOption == null || secondOption == null) {
      throw new Error('Test field options were not created')
    }

    const createResult = await callMcpTool(client, 'task_create', {
      title: 'Observe a signal',
      projectId: project.id,
      fieldValues: { [field.name]: firstOption.name },
    })
    const created = passthroughSchema<TaskResponse>().parse(
      parseToolJson(createResult),
    )
    const updateResult = await callMcpTool(client, 'task_update', {
      taskId: created.id,
      fieldValues: { [field.id]: secondOption.id },
    })
    const updated = passthroughSchema<TaskResponse>().parse(
      parseToolJson(updateResult),
    )
    const detailResponse = await app.request(`/api/tasks/${created.id}`)
    const detail = await jsonBody<TaskResponse>(detailResponse)
    const clearResult = await callMcpTool(client, 'task_update', {
      taskId: created.id,
      fieldValues: { [field.id]: null },
    })
    const cleared = passthroughSchema<TaskResponse>().parse(
      parseToolJson(clearResult),
    )
    const listResponse = await app.request(
      '/api/tasks?view=full&context=all&status=all&limit=unlimited',
    )
    const list =
      await jsonBody<Array<TaskResponse & { fieldValues: unknown[] }>>(
        listResponse,
      )
    const expectedSelectedValue = [
      {
        fieldId: field.id,
        fieldName: field.name,
        optionId: secondOption.id,
        optionName: secondOption.name,
      },
    ]
    expect(
      taskCustomFieldValuesSnapshot({
        statuses: [
          projectResponse.status,
          fieldResponse.status,
          detailResponse.status,
          listResponse.status,
        ],
        createdValues: created.fieldValues,
        updatedValues: updated.fieldValues,
        detailValues: detail.fieldValues,
        clearedValues: cleared.fieldValues,
        listedValues: list.find((task) => task.id === created.id)?.fieldValues,
      }),
    ).toEqual({
      statuses: [201, 201, 200, 200],
      createdValues: [
        {
          fieldId: field.id,
          fieldName: field.name,
          optionId: firstOption.id,
          optionName: firstOption.name,
        },
      ],
      updatedValues: expectedSelectedValue,
      detailValues: expectedSelectedValue,
      clearedValues: [],
      listedValues: [],
    })
  })
})
