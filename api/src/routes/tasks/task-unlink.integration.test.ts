import { afterEach, describe, expect, it } from 'vitest'

import { app } from '#app'
import { type ChangeEvent, subscribeToChangeEvents } from '#lib/change-events'
import {
  createComment,
  createPage,
  createTask,
  type TaskResponse,
  TEST_UUID,
} from '#routes/tasks/testing'
import { jsonBody, setupTestDb } from '#testing'

setupTestDb()

let stopWatchingChanges: (() => void) | undefined

afterEach(() => {
  stopWatchingChanges?.()
  stopWatchingChanges = undefined
})

type Task = Awaited<ReturnType<typeof createTask>>

const mention = (...targets: Task[]) =>
  targets.map((t) => `tq-${String(t.number)}`).join(' ')

async function unlink(id: string | number, linkedId: string | number) {
  const res = await app.request(
    `/api/tasks/${String(id)}/links/${String(linkedId)}`,
    { method: 'DELETE' },
  )
  return res.status
}

async function patchDescription(task: Task, description: string) {
  const res = await app.request(`/api/tasks/${task.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description }),
  })
  const body = await jsonBody<TaskResponse>(res)
  return body.linkSync
}

async function linkedTitles(task: Task) {
  const res = await app.request(`/api/tasks/${task.id}`)
  const { links } = await jsonBody<TaskResponse>(res)
  return {
    outgoing: links?.outgoing.map((t) => t.title),
    incoming: links?.incoming.map((t) => t.title),
  }
}

const noLinks = { outgoing: [], incoming: [] }

async function observe(status: number, source: Task, target: Task) {
  return {
    status,
    source: await linkedTitles(source),
    target: await linkedTitles(target),
  }
}

async function withLinks(linkSync: TaskResponse['linkSync'], source: Task) {
  return { linkSync, links: await linkedTitles(source) }
}

describe('DELETE /api/tasks/:id/links/:linkedTaskId', () => {
  it.each([
    [
      'the description',
      (source: Task, text: string) => patchDescription(source, text),
    ],
    [
      'a page',
      (source: Task, text: string) => createPage(source.id, 'Notes', text),
    ],
    [
      'a comment',
      (source: Task, text: string) => createComment(source.id, text),
    ],
  ])('removes a link that came from %s', async (_, write) => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await write(source, mention(target))

    const status = await unlink(source.number, target.number)
    const result = await observe(status, source, target)

    expect(result).toEqual({ status: 204, source: noLinks, target: noLinks })
  })

  it.each([
    ['in one direction, naming the target first', false],
    ['in both directions', true],
  ])('removes a link made %s', async (_, mutual) => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchDescription(source, mention(target))
    if (mutual) await patchDescription(target, mention(source))

    const status = await unlink(target.id, source.id)
    await patchDescription(source, `${mention(target)} edited`)
    if (mutual) await patchDescription(target, `${mention(source)} edited`)
    const result = await observe(status, source, target)

    expect(result).toEqual({ status: 204, source: noLinks, target: noLinks })
  })

  it('keeps the link removed and unreported across later writes', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    const other = await createTask('Other')
    await patchDescription(source, mention(target, other))
    await unlink(source.id, target.id)

    const linkSync = await patchDescription(
      source,
      `${mention(target, other)} edited`,
    )
    await createPage(source.id, 'Notes', mention(target))
    await createComment(source.id, mention(target))

    const result = await withLinks(linkSync, source)

    expect(result).toEqual({
      linkSync: { added: [], unresolvedRefs: [] },
      links: { outgoing: ['Other'], incoming: [] },
    })
  })

  it('restores the link when every mention is removed and written again', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchDescription(source, mention(target))
    await unlink(source.id, target.id)

    await patchDescription(source, 'No mention')
    await patchDescription(source, mention(target))

    expect(await linkedTitles(source)).toEqual({
      outgoing: ['Target'],
      incoming: [],
    })
  })

  it('links a first mention from the side that had no link', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchDescription(source, mention(target))
    await unlink(source.id, target.id)

    await patchDescription(target, mention(source))

    expect(await linkedTitles(source)).toEqual({
      outgoing: [],
      incoming: ['Target'],
    })
  })

  it('publishes a change event for both tasks', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')
    await patchDescription(source, mention(target))
    const events: ChangeEvent[] = []
    stopWatchingChanges = subscribeToChangeEvents((event) => events.push(event))

    await unlink(source.id, target.id)

    expect(events).toEqual([
      {
        resource: 'task',
        id: source.id,
        origin: null,
        taskIds: [source.id, target.id],
      },
    ])
  })

  it('returns 404 when the tasks are not linked', async () => {
    const source = await createTask('Source')
    const target = await createTask('Target')

    expect(await unlink(source.id, target.id)).toBe(404)
  })

  it.each([
    ['the task', (id: string) => unlink(TEST_UUID, id)],
    ['the linked task', (id: string) => unlink(id, TEST_UUID)],
  ])('returns 404 when %s does not exist', async (_, request) => {
    const task = await createTask('Task')

    expect(await request(task.id)).toBe(404)
  })
})
