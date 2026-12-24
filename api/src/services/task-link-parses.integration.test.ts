import { eq } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'

import { db } from '#db/connection'
import { taskComments, taskLinkParses, taskPages, tasks } from '#db/schema'
import { createComment, createPage, createTask } from '#routes/tasks/testing'
import { extractMentionedTaskRefs } from '#services/task-link-references'
import { syncTaskLinks } from '#services/task-links'
import { setupTestDb } from '#testing'

vi.mock('#services/task-link-references', { spy: true })

setupTestDb()

const parsedBodies = () =>
  vi
    .mocked(extractMentionedTaskRefs)
    .mock.calls.map(([content]) => content)
    .sort()

const summary = ({
  id,
  number,
  title,
}: Awaited<ReturnType<typeof createTask>>) => ({
  id,
  number,
  title,
  status: 'todo' as const,
})

describe('stored link parse results', () => {
  it('parses only the written body and still reports refs from the others', async () => {
    const inDescription = await createTask('in description')
    const inComment = await createTask('in comment')
    const source = await createTask('source', {
      description: `tq-${String(inDescription.number)}`,
    })
    const page = await createPage(source.id, 'notes', 'tq-999999')
    vi.mocked(extractMentionedTaskRefs).mockClear()

    const content = `tq-${String(inComment.number)}`
    await createComment(source.id, content)
    // A second sync with nothing changed parses nothing more.
    const result = await syncTaskLinks(source.id)

    expect(parsedBodies()).toEqual([content])
    expect(result).toEqual({
      outgoing: [summary(inDescription), summary(inComment)],
      added: [],
      unresolvedRefs: [
        {
          kind: 'number',
          value: 999999,
          sources: [{ kind: 'page', id: page.id, title: 'notes' }],
        },
      ],
    })
  })

  it('links every body of a task that has no stored results yet', async () => {
    const target = await createTask('target')
    const source = await createTask('source')
    await createComment(source.id, `tq-${String(target.number)}`)
    await db.delete(taskLinkParses).where(eq(taskLinkParses.taskId, source.id))

    expect(await syncTaskLinks(source.id)).toEqual({
      outgoing: [summary(target)],
      added: [],
      unresolvedRefs: [],
    })
  })

  it('parses bodies that were rewritten without updating the stored results', async () => {
    const targets = [
      await createTask('a'),
      await createTask('b'),
      await createTask('c'),
    ]
    const [a, b, c] = targets.map((t) => `tq-${String(t.number)}`)
    const source = await createTask('source', { description: 'none' })
    const page = await createPage(source.id, 'notes', 'none')
    const comment = await createComment(source.id, 'none')

    await db
      .update(tasks)
      .set({ description: a })
      .where(eq(tasks.id, source.id))
    await db
      .update(taskPages)
      .set({ content: b })
      .where(eq(taskPages.id, page.id))
    await db
      .update(taskComments)
      .set({ content: c })
      .where(eq(taskComments.id, comment.id))
    vi.mocked(extractMentionedTaskRefs).mockClear()

    const result = await syncTaskLinks(source.id)

    expect(parsedBodies()).toEqual([a, b, c].sort())
    expect(result).toEqual({
      outgoing: targets.map(summary),
      added: targets.map(summary),
      unresolvedRefs: [],
    })
  })
})
