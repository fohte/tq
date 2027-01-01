import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'

import { app } from '#app'
import { db } from '#db/connection'
import {
  taskGithubLinks,
  taskLinks,
  taskPages,
  taskRelations,
  tasks,
  taskWaits,
} from '#db/schema'
import { firstOrThrow } from '#lib/drizzle-utils'
import { createComment, createPage, createTask } from '#routes/tasks/testing'
import { jsonBody, setupTestDb } from '#testing'

setupTestDb()

interface Identified {
  id: string
}

interface DetailResponse {
  blockedBy: Identified[]
  blocking: Identified[]
  githubLinks: Identified[]
  pages: Identified[]
  waiting: { type: 'wait' | 'task' | 'github'; id: string }[]
  mentions: string[]
  commentCount: number
  createdBy: { kind: string; agent: string | null } | null
}

// Each test runs in one transaction, so `now()` never advances within it.
// Timestamps that decide an order are therefore written explicitly.
function day(n: number): Date {
  return new Date(Date.UTC(2020, 0, n))
}

async function getDetail(taskId: string) {
  const res = await app.request(`/api/tasks/${taskId}`)
  return jsonBody<DetailResponse>(res)
}

function pickAdditions(detail: DetailResponse) {
  const { waiting, mentions, commentCount, createdBy } = detail
  return { waiting, mentions, commentCount, createdBy }
}

function ids(items: Identified[]): string[] {
  return items.map((item) => item.id)
}

async function patchTask(
  taskId: string,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  const res = await app.request(`/api/tasks/${taskId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
  expect(res.status).toBe(200)
}

async function setBlockedAt(
  sourceId: string,
  targetId: string,
  createdAt: Date,
) {
  await db
    .update(taskRelations)
    .set({ createdAt })
    .where(
      and(
        eq(taskRelations.sourceTaskId, sourceId),
        eq(taskRelations.targetTaskId, targetId),
      ),
    )
}

async function setMentionedAt(
  sourceId: string,
  targetId: string,
  createdAt: Date,
) {
  await db
    .update(taskLinks)
    .set({ createdAt })
    .where(
      and(
        eq(taskLinks.sourceTaskId, sourceId),
        eq(taskLinks.targetTaskId, targetId),
      ),
    )
}

async function createGithubLink(
  taskId: string,
  number: number,
  role: 'subject' | 'blocker',
  createdAt: Date,
) {
  return firstOrThrow(
    await db
      .insert(taskGithubLinks)
      .values({
        taskId,
        owner: 'example-org',
        repo: 'example-repo',
        number,
        role,
        notifyEvents: ['closed'],
        kind: 'pull_request',
        url: `https://github.com/example-org/example-repo/pull/${String(number)}`,
        state: 'open',
        title: 'Example pull request',
        createdAt,
      })
      .returning(),
  )
}

async function createWait(
  taskId: string,
  createdAt: Date,
  values: {
    githubLinkId?: string
    resolvedAt?: Date
    acknowledgedAt?: Date
  } = {},
) {
  return firstOrThrow(
    await db
      .insert(taskWaits)
      .values({
        taskId,
        body: 'Example reply',
        followUpDate: '2020-02-01',
        createdAt,
        ...values,
      })
      .returning(),
  )
}

describe('GET /api/tasks/:id related items', () => {
  it('keeps the time each blocker was added and returns the newest first', async () => {
    const first = await createTask('First blocker')
    const second = await createTask('Second blocker')
    const third = await createTask('Third blocker')
    const task = await createTask('Blocked task')
    await patchTask(task.id, { blockedBy: [first.id, second.id] })
    await setBlockedAt(task.id, first.id, day(2))
    await setBlockedAt(task.id, second.id, day(1))

    await patchTask(task.id, { blockedBy: [first.id, second.id, third.id] })
    const afterAdding = ids((await getDetail(task.id)).blockedBy)
    await patchTask(task.id, { blockedBy: [second.id, third.id] })
    const afterRemoving = ids((await getDetail(task.id)).blockedBy)
    const [retained] = await db
      .select({ createdAt: taskRelations.createdAt })
      .from(taskRelations)
      .where(eq(taskRelations.targetTaskId, second.id))

    expect(afterAdding).toEqual([third.id, first.id, second.id])
    expect(afterRemoving).toEqual([third.id, second.id])
    expect(retained).toEqual({ createdAt: day(1) })
  })

  it('returns the tasks this one blocks, newest first', async () => {
    const task = await createTask('Blocker')
    const newer = await createTask('Blocked later')
    const older = await createTask('Blocked earlier')
    await patchTask(newer.id, { blockedBy: [task.id] })
    await patchTask(older.id, { blockedBy: [task.id] })
    await setBlockedAt(newer.id, task.id, day(2))
    await setBlockedAt(older.id, task.id, day(1))

    expect(ids((await getDetail(task.id)).blocking)).toEqual([
      newer.id,
      older.id,
    ])
  })

  it('merges both mention directions, keeping the time of retained mentions', async () => {
    const p = await createTask('P')
    const q = await createTask('Q')
    const r = await createTask('R')
    const task = await createTask('Task')
    await patchTask(task.id, {
      description: `tq-${String(p.number)} tq-${String(q.number)}`,
    })
    await patchTask(r.id, { description: `tq-${String(task.number)}` })
    await patchTask(p.id, { description: `tq-${String(task.number)}` })
    await setMentionedAt(task.id, p.id, day(1))
    await setMentionedAt(task.id, q.id, day(2))
    await setMentionedAt(r.id, task.id, day(3))
    await setMentionedAt(p.id, task.id, day(4))

    await createComment(task.id, 'No mention here')

    expect((await getDetail(task.id)).mentions).toEqual([p.id, r.id, q.id])
  })

  it('returns pages with the most recently updated first', async () => {
    const task = await createTask('Task')
    const first = await createPage(task.id, 'First', '')
    const second = await createPage(task.id, 'Second', '')
    const third = await createPage(task.id, 'Third', '')
    for (const [page, updatedAt] of [
      [first, day(2)],
      [second, day(3)],
      [third, day(1)],
    ] as const) {
      await db
        .update(taskPages)
        .set({ updatedAt })
        .where(eq(taskPages.id, page.id))
    }

    expect(ids((await getDetail(task.id)).pages)).toEqual([
      second.id,
      first.id,
      third.id,
    ])
  })

  it('returns GitHub links with the most recently linked first', async () => {
    const task = await createTask('Task')
    const newer = await createGithubLink(task.id, 1, 'subject', day(2))
    const older = await createGithubLink(task.id, 2, 'subject', day(1))

    expect(ids((await getDetail(task.id)).githubLinks)).toEqual([
      newer.id,
      older.id,
    ])
  })

  it('lists what the task waits on until a resolved GitHub wait is acknowledged', async () => {
    const blocker = await createTask('Blocker')
    const task = await createTask('Task')
    await patchTask(task.id, { blockedBy: [blocker.id] })
    await setBlockedAt(task.id, blocker.id, day(2))
    const githubBlocker = await createGithubLink(task.id, 1, 'blocker', day(4))
    const openSubject = await createGithubLink(task.id, 2, 'subject', day(1))
    const resolvedSubject = await createGithubLink(
      task.id,
      3,
      'subject',
      day(1),
    )
    const acknowledgedSubject = await createGithubLink(
      task.id,
      4,
      'subject',
      day(1),
    )
    const openWait = await createWait(task.id, day(1))
    const openSubjectWait = await createWait(task.id, day(3), {
      githubLinkId: openSubject.id,
    })
    const resolvedSubjectWait = await createWait(task.id, day(5), {
      githubLinkId: resolvedSubject.id,
      resolvedAt: day(8),
    })
    await createWait(task.id, day(6), {
      githubLinkId: acknowledgedSubject.id,
      resolvedAt: day(8),
      acknowledgedAt: day(8),
    })
    const acknowledgedWait = await createWait(task.id, day(7), {
      resolvedAt: day(8),
      acknowledgedAt: day(8),
    })
    await createWait(task.id, day(9), { githubLinkId: githubBlocker.id })

    const before = (await getDetail(task.id)).waiting
    await app.request(
      `/api/tasks/${task.id}/waits/${resolvedSubjectWait.id}/acknowledge`,
      { method: 'POST' },
    )
    const after = (await getDetail(task.id)).waiting

    const remaining = [
      { type: 'github', id: githubBlocker.id },
      { type: 'wait', id: openSubjectWait.id },
      { type: 'task', id: blocker.id },
      { type: 'wait', id: openWait.id },
    ]
    expect(before).toEqual([
      { type: 'wait', id: acknowledgedWait.id },
      { type: 'wait', id: resolvedSubjectWait.id },
      ...remaining,
    ])
    expect(after).toEqual([
      { type: 'wait', id: acknowledgedWait.id },
      ...remaining,
    ])
  })

  it('returns the comment count and the creator, not the last editor', async () => {
    const res = await app.request('/api/tasks', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Author': 'llm:example-agent',
      },
      body: JSON.stringify({ title: 'Task' }),
    })
    const task = await jsonBody<Identified>(res)
    await patchTask(task.id, { title: 'Renamed' })
    await createComment(task.id, 'First')
    await createComment(task.id, 'Second')

    expect(pickAdditions(await getDetail(task.id))).toEqual({
      waiting: [],
      mentions: [],
      commentCount: 2,
      createdBy: { kind: 'llm', agent: 'example-agent' },
    })
  })

  it('returns empty values for a task with nothing related and no edit record', async () => {
    const task = firstOrThrow(
      await db.insert(tasks).values({ title: 'Task' }).returning(),
    )

    expect(pickAdditions(await getDetail(task.id))).toEqual({
      waiting: [],
      mentions: [],
      commentCount: 0,
      createdBy: null,
    })
  })
})
