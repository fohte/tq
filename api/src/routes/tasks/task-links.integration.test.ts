import { afterEach, describe, expect, it } from 'vitest'

import { app } from '#app'
import { APP_DOMAIN } from '#env'
import { type ChangeEvent, subscribeToChangeEvents } from '#lib/change-events'
import {
  callMcpTool,
  connectMcpClient,
  parseToolJson,
} from '#routes/mcp/testing'
import {
  createComment,
  createPage,
  createTask,
  type LinkedTaskResponse,
  type LinkSyncResponse,
  type TaskListItemResponse,
  type TaskResponse,
  toListItemResponse,
} from '#routes/tasks/testing'
import { jsonBody, passthroughSchema, setupTestDb } from '#testing'

setupTestDb()

let stopWatchingChanges: (() => void) | undefined

afterEach(() => {
  stopWatchingChanges?.()
  stopWatchingChanges = undefined
})

function normalizeChangeEvents(
  events: ChangeEvent[],
  taskIds: Map<string, string>,
) {
  const normalizeId = (id: string) => taskIds.get(id) ?? id
  return events.map((event) => ({
    ...event,
    id: event.id === null ? null : normalizeId(event.id),
    taskIds: event.taskIds?.map(normalizeId) ?? null,
  }))
}

function linkSummary(
  task: Pick<TaskResponse, 'id' | 'number' | 'title' | 'status'>,
): LinkedTaskResponse {
  return {
    id: task.id,
    number: task.number,
    title: task.title,
    status: task.status,
  }
}

// `getLinks` (the task-detail `links` field) renders the same row appearance
// as every other task list, so it returns the full list-item shape. None of
// the tasks linked in these tests have a parent or children of their own.
function linkedTaskDetail(
  task: Parameters<typeof toListItemResponse>[0],
  childCompletionCount: { completed: number; total: number } = {
    completed: 0,
    total: 0,
  },
  checklistCompletionCount: { completed: number; total: number } = {
    completed: 0,
    total: 0,
  },
): TaskListItemResponse {
  return toListItemResponse(task, {
    childCompletionCount,
    checklistCompletionCount,
  })
}

async function patchTask(id: string, body: Record<string, unknown>) {
  const res = await app.request(`/api/tasks/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return jsonBody<TaskResponse>(res)
}

async function patchPage(
  taskId: string,
  pageId: string,
  body: Record<string, unknown>,
) {
  const res = await app.request(`/api/tasks/${taskId}/pages/${pageId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  expect(res.status).toBe(200)
}

async function patchComment(
  taskId: string,
  commentId: string,
  body: Record<string, unknown>,
) {
  const res = await app.request(`/api/tasks/${taskId}/comments/${commentId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  expect(res.status).toBe(200)
}

async function getLinks(id: string) {
  const res = await app.request(`/api/tasks/${id}`)
  expect(res.status).toBe(200)
  const body = await jsonBody<TaskResponse>(res)
  return body.links
}

describe('task mention links', () => {
  it('publishes the source and changed target task for a comment mention', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    const events: ChangeEvent[] = []
    stopWatchingChanges = subscribeToChangeEvents((event) => events.push(event))

    const res = await app.request(`/api/tasks/${source.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: `See tq-${String(target.number)}` }),
    })

    const snapshot = () => ({
      status: res.status,
      events: normalizeChangeEvents(
        events,
        new Map([
          [source.id, 'SOURCE_ID'],
          [target.id, 'TARGET_ID'],
        ]),
      ),
    })
    expect(snapshot()).toEqual({
      status: 201,
      events: [
        {
          resource: 'task',
          id: 'SOURCE_ID',
          origin: null,
          taskIds: ['SOURCE_ID', 'TARGET_ID'],
        },
      ],
    })
  })

  it('publishes the source and both targets when a description mention changes', async () => {
    const source = await createTask('Source')
    const previousTarget = await createTask('Previous target')
    const nextTarget = await createTask('Next target')
    await patchTask(source.id, {
      description: `See tq-${String(previousTarget.number)}`,
    })
    const events: ChangeEvent[] = []
    stopWatchingChanges = subscribeToChangeEvents((event) => events.push(event))

    const response = await app.request(`/api/tasks/${source.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: `See tq-${String(nextTarget.number)}`,
      }),
    })

    const snapshot = () => ({
      status: response.status,
      events: normalizeChangeEvents(
        events,
        new Map([
          [source.id, 'SOURCE_ID'],
          [previousTarget.id, 'PREVIOUS_TARGET_ID'],
          [nextTarget.id, 'NEXT_TARGET_ID'],
        ]),
      ),
    })
    expect(snapshot()).toEqual({
      status: 200,
      events: [
        {
          resource: 'task',
          id: 'SOURCE_ID',
          origin: null,
          taskIds: ['SOURCE_ID', 'PREVIOUS_TARGET_ID', 'NEXT_TARGET_ID'],
        },
      ],
    })
  })

  it("publishes the source and target when a comment's final mention is removed", async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    const comment = await createComment(
      source.id,
      `See tq-${String(target.number)}`,
    )
    const events: ChangeEvent[] = []
    stopWatchingChanges = subscribeToChangeEvents((event) => events.push(event))

    const response = await app.request(
      `/api/tasks/${source.id}/comments/${comment.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'No longer mentions a task' }),
      },
    )

    const snapshot = () => ({
      status: response.status,
      events: normalizeChangeEvents(
        events,
        new Map([
          [source.id, 'SOURCE_ID'],
          [target.id, 'TARGET_ID'],
        ]),
      ),
    })
    expect(snapshot()).toEqual({
      status: 200,
      events: [
        {
          resource: 'task',
          id: 'SOURCE_ID',
          origin: null,
          taskIds: ['SOURCE_ID', 'TARGET_ID'],
        },
      ],
    })
  })

  it('publishes the source and both targets when a page mention changes', async () => {
    const source = await createTask('Source')
    const previousTarget = await createTask('Previous target')
    const nextTarget = await createTask('Next target')
    const page = await createPage(
      source.id,
      'Related tasks',
      `See tq-${String(previousTarget.number)}`,
    )
    const events: ChangeEvent[] = []
    stopWatchingChanges = subscribeToChangeEvents((event) => events.push(event))

    const response = await app.request(
      `/api/tasks/${source.id}/pages/${page.id}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `See tq-${String(nextTarget.number)}`,
        }),
      },
    )

    const snapshot = () => ({
      status: response.status,
      events: normalizeChangeEvents(
        events,
        new Map([
          [source.id, 'SOURCE_ID'],
          [previousTarget.id, 'PREVIOUS_TARGET_ID'],
          [nextTarget.id, 'NEXT_TARGET_ID'],
        ]),
      ),
    })
    expect(snapshot()).toEqual({
      status: 200,
      events: [
        {
          resource: 'task',
          id: 'SOURCE_ID',
          origin: null,
          taskIds: ['SOURCE_ID', 'PREVIOUS_TARGET_ID', 'NEXT_TARGET_ID'],
        },
      ],
    })
  })

  it('links from a mention in the description', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    await patchTask(source.id, {
      description: `See tq-${String(target.number)}`,
    })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it.each([
    [
      'the description',
      (id: string, text: string) => patchTask(id, { description: text }),
    ],
    ['a page', (id: string, text: string) => createPage(id, 'Notes', text)],
    ['a comment', (id: string, text: string) => createComment(id, text)],
  ])('links from a `tq-N` mention in %s', async (_, write) => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    await write(source.id, `See tq-${String(target.number)}`)

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it("reflects a linked task's own labels and child-completion count", async () => {
    const source = await createTask('Source')
    const target = await createTask('Target', { labels: ['foo'] })
    await createTask('Child', { parentId: target.id })

    await patchTask(source.id, {
      description: `See tq-${String(target.number)}`,
    })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target, { completed: 0, total: 1 })],
      incoming: [],
    })
  })

  it("reflects a linked task's checklist completion count", async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    const checklistRes = await app.request(
      `/api/tasks/${target.id}/checklists`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Review' }),
      },
    )
    const checklist = await jsonBody<{ id: string }>(checklistRes)
    const firstItemRes = await app.request(
      `/api/checklists/${checklist.id}/items`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: 'Review changes' }),
      },
    )
    const firstItem = await jsonBody<{ id: string }>(firstItemRes)
    await app.request(`/api/checklists/${checklist.id}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: 'Confirm behavior' }),
    })
    await app.request(`/api/checklist-items/${firstItem.id}/check`, {
      method: 'POST',
    })

    await patchTask(source.id, {
      description: `See tq-${String(target.number)}`,
    })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [
        linkedTaskDetail(target, undefined, { completed: 1, total: 2 }),
      ],
      incoming: [],
    })
  })

  it('links from a numeric task URL in the description', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    await patchTask(source.id, {
      description: `See https://${APP_DOMAIN}/tasks/${String(target.number)}`,
    })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it('links from a uuid task URL in the description', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    await patchTask(source.id, {
      description: `See https://${APP_DOMAIN}/tasks/${target.id}`,
    })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it('collapses a task URL and a `tq-N` mention of the same task into a single link', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    await patchTask(source.id, {
      description: `tq-${String(target.number)} and https://${APP_DOMAIN}/tasks/${String(target.number)}`,
    })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it('makes the source visible as an incoming link on the target task', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    const updatedSource = await patchTask(source.id, {
      description: `See tq-${String(target.number)}`,
    })

    expect(await getLinks(target.id)).toEqual({
      outgoing: [],
      incoming: [linkedTaskDetail(updatedSource)],
    })
  })

  it('links from a mention in a page', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    await createPage(
      source.id,
      'Notes',
      `Related to tq-${String(target.number)}`,
    )

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it('does not link from a mention in an html-format page', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    await createPage(
      source.id,
      'Notes',
      `Related to tq-${String(target.number)}`,
      { format: 'html' },
    )

    expect(await getLinks(source.id)).toEqual({ outgoing: [], incoming: [] })
  })

  it('links from a mention in a comment', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    await createComment(source.id, `cc tq-${String(target.number)}`)

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it('removes the link once the mention is edited out of the description', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchTask(source.id, {
      description: `See tq-${String(target.number)}`,
    })

    await patchTask(source.id, { description: 'No longer mentions anyone' })

    expect(await getLinks(source.id)).toEqual({ outgoing: [], incoming: [] })
  })

  it('removes the link once the mentioning page is deleted', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    const page = await createPage(
      source.id,
      'Notes',
      `Related to tq-${String(target.number)}`,
    )

    const res = await app.request(`/api/tasks/${source.id}/pages/${page.id}`, {
      method: 'DELETE',
    })
    expect(res.status).toBe(204)

    expect(await getLinks(source.id)).toEqual({ outgoing: [], incoming: [] })
  })

  it('removes the link once the mentioning comment is deleted', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    const comment = await createComment(
      source.id,
      `cc tq-${String(target.number)}`,
    )

    const res = await app.request(
      `/api/tasks/${source.id}/comments/${comment.id}`,
      { method: 'DELETE' },
    )
    expect(res.status).toBe(204)

    expect(await getLinks(source.id)).toEqual({ outgoing: [], incoming: [] })
  })

  it('ignores a mention of the task itself', async () => {
    const source = await createTask('Source')

    await patchTask(source.id, {
      description: `Self reference tq-${String(source.number)}`,
    })

    expect(await getLinks(source.id)).toEqual({ outgoing: [], incoming: [] })
  })

  it('neither links nor reports a `#<number>` in a description, page, or comment', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    const text = `See #${String(target.number)}`

    const body = await patchTask(source.id, { description: text })
    await createPage(source.id, 'Notes', text)
    await createComment(source.id, text)

    const snapshot = async () => ({
      linkSync: body.linkSync,
      links: await getLinks(source.id),
    })
    expect(await snapshot()).toEqual({
      linkSync: { added: [], unresolvedRefs: [] },
      links: { outgoing: [], incoming: [] },
    })
  })

  it('ignores a mention of a task number that does not exist', async () => {
    const source = await createTask('Source')

    await patchTask(source.id, { description: 'See tq-999999999' })

    expect(await getLinks(source.id)).toEqual({ outgoing: [], incoming: [] })
  })

  it('collapses repeated mentions of the same task into a single link', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    await patchTask(source.id, {
      description: `tq-${String(target.number)} again, see tq-${String(target.number)}`,
    })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it('orders outgoing links by task number regardless of mention order', async () => {
    // Created in this order, so `lowerNumber.number < higherNumber.number`.
    const lowerNumber = await createTask('Lower number')
    const higherNumber = await createTask('Higher number')
    const source = await createTask('Source')
    await patchTask(source.id, {
      description: `See tq-${String(higherNumber.number)} and tq-${String(lowerNumber.number)}`,
    })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(lowerNumber), linkedTaskDetail(higherNumber)],
      incoming: [],
    })
  })

  it('keeps the link while the mention still exists in another field', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchTask(source.id, {
      description: `See tq-${String(target.number)}`,
    })
    await createPage(source.id, 'Notes', `Also tq-${String(target.number)}`)

    await patchTask(source.id, { description: 'No longer mentions anyone' })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it('does not let an unterminated backtick in one field mask a mention in the next field as code', async () => {
    // Each field is parsed on its own rather than joined into one string
    // first: an unmatched backtick ending the description would otherwise
    // pair up with the closing backtick in the page below, turning the page's
    // mention into the content of one inline code span spanning both fields
    // and masking it out.
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchTask(source.id, { description: 'see `' })
    await createPage(
      source.id,
      'Notes',
      `code tq-${String(target.number)} more\``,
    )

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it('removes the link once the mention is gone from every field', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchTask(source.id, {
      description: `See tq-${String(target.number)}`,
    })
    const page = await createPage(
      source.id,
      'Notes',
      `Also tq-${String(target.number)}`,
    )
    await patchTask(source.id, { description: 'No longer mentions anyone' })

    await patchPage(source.id, page.id, { content: 'Not anymore either' })

    expect(await getLinks(source.id)).toEqual({ outgoing: [], incoming: [] })
  })

  it('reflects edits to a comment mention', async () => {
    const source = await createTask('Source')
    const targetA = await createTask('Target A')
    const targetB = await createTask('Target B')
    const comment = await createComment(
      source.id,
      `cc tq-${String(targetA.number)}`,
    )

    await patchComment(source.id, comment.id, {
      content: `cc tq-${String(targetB.number)}`,
    })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(targetB)],
      incoming: [],
    })
  })

  it('removes both outgoing and incoming links when the source task is deleted', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchTask(source.id, {
      description: `See tq-${String(target.number)}`,
    })

    const res = await app.request(`/api/tasks/${source.id}`, {
      method: 'DELETE',
    })
    expect(res.status).toBe(204)

    expect(await getLinks(target.id)).toEqual({ outgoing: [], incoming: [] })
  })

  it('removes both outgoing and incoming links when the target task is deleted', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchTask(source.id, {
      description: `See tq-${String(target.number)}`,
    })

    const res = await app.request(`/api/tasks/${target.id}`, {
      method: 'DELETE',
    })
    expect(res.status).toBe(204)

    expect(await getLinks(source.id)).toEqual({ outgoing: [], incoming: [] })
  })

  it('links a task created with a mention already in its description', async () => {
    const target = await createTask('Target')

    const source = await createTask('Source', {
      description: `See tq-${String(target.number)}`,
    })

    expect(await getLinks(source.id)).toEqual({
      outgoing: [linkedTaskDetail(target)],
      incoming: [],
    })
  })

  it('is visible through the MCP task_get tool, matching REST', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchTask(source.id, {
      description: `See tq-${String(target.number)}`,
    })

    const client = await connectMcpClient()
    try {
      const result = await callMcpTool(client, 'task_get', {
        taskId: source.id,
      })
      const data = passthroughSchema<TaskResponse>().parse(
        parseToolJson(result),
      )

      expect(data.links).toEqual({
        outgoing: [linkedTaskDetail(target)],
        incoming: [],
      })
    } finally {
      await client.close()
    }
  })
})

describe('linkSync on write responses', () => {
  it('reports resolved and unresolved refs in the PATCH response', async () => {
    const target = await createTask('Target')
    const source = await createTask('Source')

    const body = await patchTask(source.id, {
      description: `See tq-${String(target.number)} and tq-999999999`,
    })

    expect(body.linkSync).toEqual({
      added: [linkSummary(target)],
      unresolvedRefs: [
        {
          kind: 'number',
          value: 999999999,
          sources: [{ kind: 'description' }],
        },
      ],
    })
  })

  it('does not report existing links when a page adds no mention', async () => {
    const target = await createTask('Target')
    const source = await createTask('Source', {
      description: `See tq-${String(target.number)}`,
    })
    const events: ChangeEvent[] = []
    stopWatchingChanges = subscribeToChangeEvents((event) => events.push(event))

    const response = await app.request(`/api/tasks/${source.id}/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Notes', content: 'No task references' }),
    })
    const body = await jsonBody<{ id: string; linkSync: LinkSyncResponse }>(
      response,
    )

    const getActual = async () => ({
      status: response.status,
      linkSync: body.linkSync,
      links: await getLinks(source.id),
      events: normalizeChangeEvents(
        events,
        new Map([
          [source.id, 'SOURCE_ID'],
          [target.id, 'TARGET_ID'],
        ]),
      ),
    })

    expect(await getActual()).toEqual({
      status: 201,
      linkSync: { added: [], unresolvedRefs: [] },
      links: {
        outgoing: [linkedTaskDetail(target)],
        incoming: [],
      },
      events: [
        {
          resource: 'task',
          id: 'SOURCE_ID',
          origin: null,
          taskIds: ['SOURCE_ID'],
        },
      ],
    })
  })

  it('reports only new links when a page adds another mention', async () => {
    const existingTarget = await createTask('Existing target')
    const newTarget = await createTask('New target')
    const source = await createTask('Source', {
      description: `See tq-${String(existingTarget.number)}`,
    })

    const response = await app.request(`/api/tasks/${source.id}/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Notes',
        content: `See tq-${String(newTarget.number)}`,
      }),
    })
    const body = await jsonBody<{ linkSync: LinkSyncResponse }>(response)

    const getActual = async () => ({
      status: response.status,
      linkSync: body.linkSync,
      links: await getLinks(source.id),
    })

    expect(await getActual()).toEqual({
      status: 201,
      linkSync: { added: [linkSummary(newTarget)], unresolvedRefs: [] },
      links: {
        outgoing: [
          linkedTaskDetail(existingTarget),
          linkedTaskDetail(newTarget),
        ],
        incoming: [],
      },
    })
  })

  it('reports the page as the source of an unresolved ref found in a page', async () => {
    const source = await createTask('Source')

    const res = await app.request(`/api/tasks/${source.id}/pages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Notes', content: 'See tq-999999999' }),
    })
    expect(res.status).toBe(201)
    const body = await jsonBody<{ id: string; linkSync: LinkSyncResponse }>(res)

    expect(body.linkSync).toEqual({
      added: [],
      unresolvedRefs: [
        {
          kind: 'number',
          value: 999999999,
          sources: [{ kind: 'page', id: body.id, title: 'Notes' }],
        },
      ],
    })
  })

  it('reports every field an unresolved ref appears in', async () => {
    const source = await createTask('Source')
    const page = await createPage(source.id, 'Notes', 'See tq-999999999')

    const body = await patchTask(source.id, {
      description: 'Also tq-999999999',
    })

    expect(body.linkSync).toEqual({
      added: [],
      unresolvedRefs: [
        {
          kind: 'number',
          value: 999999999,
          sources: [
            { kind: 'description' },
            { kind: 'page', id: page.id, title: 'Notes' },
          ],
        },
      ],
    })
  })

  it('includes the resolved link in a comment creation response', async () => {
    const target = await createTask('Target')
    const source = await createTask('Source')

    const res = await app.request(`/api/tasks/${source.id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content: `cc tq-${String(target.number)}` }),
    })
    expect(res.status).toBe(201)
    const body = await jsonBody<{ linkSync: LinkSyncResponse }>(res)

    expect(body.linkSync).toEqual({
      added: [linkSummary(target)],
      unresolvedRefs: [],
    })
  })

  it('accepts a number too long to be a task number without reporting it', async () => {
    const source = await createTask('Source')

    const res = await app.request(`/api/tasks/${source.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: 'See tq-20300102030405',
      }),
    })
    const body = await jsonBody<TaskResponse>(res)

    const snapshot = () => ({ status: res.status, linkSync: body.linkSync })
    expect(snapshot()).toEqual({
      status: 200,
      linkSync: { added: [], unresolvedRefs: [] },
    })
  })

  it('omits linkSync from the PATCH response when the patch does not touch description', async () => {
    const source = await createTask('Source')

    const body = await patchTask(source.id, { title: 'New title' })

    expect('linkSync' in body).toBe(false)
  })

  it('omits linkSync from a page PATCH response when the patch does not touch content', async () => {
    const source = await createTask('Source')
    const page = await createPage(source.id, 'Notes', 'Body')

    const res = await app.request(`/api/tasks/${source.id}/pages/${page.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'New title' }),
    })
    expect(res.status).toBe(200)
    const body = await jsonBody<Record<string, unknown>>(res)

    expect('linkSync' in body).toBe(false)
  })
})
