import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { db } from '#db/connection'
import {
  edits,
  memos,
  projects,
  recurrenceRules,
  recurringTaskTemplates,
  taskChecklistItems,
  taskChecklists,
  taskComments,
  taskLinks,
  taskPages,
  tasks,
} from '#db/schema'
import { rewriteStoredTaskMentions } from '#services/task-mention-rewrite'
import { assertDefined, setupTestDb } from '#testing'

const hooks = vi.hoisted(
  (): {
    // Runs something between a body being read and being written.
    beforeParse: (text: string) => Promise<unknown>
    mentionPattern: RegExp | undefined
  } => ({
    beforeParse: () => Promise.resolve(),
    mentionPattern: undefined,
  }),
)

vi.mock('#lib/markdown-parser', async (importOriginal) => {
  const original = await importOriginal<typeof import('#lib/markdown-parser')>()
  return {
    ...original,
    parseMarkdown: async (text: string) => {
      await hooks.beforeParse(text)
      return original.parseMarkdown(text)
    },
  }
})

vi.mock('#constants/mention-pattern', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('#constants/mention-pattern')>()
  return {
    get MENTION_PATTERN() {
      return hooks.mentionPattern ?? original.MENTION_PATTERN
    },
  }
})

setupTestDb()

beforeEach(() => {
  hooks.beforeParse = () => Promise.resolve()
  hooks.mentionPattern = undefined
})

const CREATED = new Date('2030-01-01T00:00:00Z')
const BODY_UPDATED = new Date('2031-01-01T00:00:00Z')
const AFTER_BODY = new Date('2032-01-01T00:00:00Z')

async function insertTask(values: Partial<typeof tasks.$inferInsert> = {}) {
  const [task] = await db
    .insert(tasks)
    .values({
      title: 'Task',
      createdAt: CREATED,
      updatedAt: BODY_UPDATED,
      ...values,
    })
    .returning()
  assertDefined(task)
  return task
}

// Drops zero counts and the objects they leave empty.
function dropZeros(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value), (_key, v: unknown) =>
    v === 0 ||
    (typeof v === 'object' && v != null && Object.keys(v).length === 0)
      ? undefined
      : v,
  )
}

async function run({ apply } = { apply: true }) {
  const printed: unknown[] = []
  await rewriteStoredTaskMentions({
    apply,
    print: (result) => printed.push(result),
  })
  return printed.map(dropZeros)
}

async function descriptionOf(id: string) {
  const [task] = await db
    .select({ description: tasks.description })
    .from(tasks)
    .where(eq(tasks.id, id))
  return task?.description
}

function storedLinks() {
  return db
    .select({ from: taskLinks.sourceTaskId, to: taskLinks.targetTaskId })
    .from(taskLinks)
}

// `#<number>` in every column holding a Markdown body, plus an HTML page.
async function seedEveryColumn() {
  const target = await insertTask()
  const body = `#${String(target.number)}`
  const source = await insertTask({ description: body })
  const stamps = { updatedAt: BODY_UPDATED }
  await db
    .insert(projects)
    .values({ title: 'Project', description: body, ...stamps })
  const [rule] = await db
    .insert(recurrenceRules)
    .values({ type: 'daily' })
    .returning()
  assertDefined(rule)
  await db.insert(recurringTaskTemplates).values({
    title: 'Template',
    description: body,
    recurrenceRuleId: rule.id,
    anchorDate: '2031-01-01',
    ...stamps,
  })
  await db.insert(taskPages).values([
    { taskId: source.id, title: 'Markdown', content: body, ...stamps },
    {
      taskId: source.id,
      title: 'HTML',
      content: `<p>${body}</p>`,
      format: 'html',
      ...stamps,
    },
  ])
  await db
    .insert(taskComments)
    .values({ taskId: source.id, content: body, ...stamps })
  await db.insert(memos).values({ context: 'work', content: body, ...stamps })
  const [checklist] = await db
    .insert(taskChecklists)
    .values({ taskId: source.id })
    .returning()
  assertDefined(checklist)
  await db.insert(taskChecklistItems).values({
    checklistId: checklist.id,
    content: body,
    note: body,
    ...stamps,
  })
  return { source, target }
}

async function storedState() {
  const at = { updatedAt: true } as const
  return {
    tasks: await db.query.tasks.findMany({
      columns: { description: true, ...at },
      orderBy: tasks.number,
    }),
    projects: await db.query.projects.findMany({
      columns: { description: true, ...at },
    }),
    templates: await db.query.recurringTaskTemplates.findMany({
      columns: { description: true, ...at },
    }),
    pages: await db.query.taskPages.findMany({
      columns: { content: true, ...at },
      orderBy: taskPages.format,
    }),
    comments: await db.query.taskComments.findMany({
      columns: { content: true, ...at },
    }),
    memos: await db.query.memos.findMany({
      columns: { content: true, ...at },
    }),
    checklistItems: await db.query.taskChecklistItems.findMany({
      columns: { content: true, note: true, ...at },
    }),
    edits: await db.select().from(edits),
    links: await storedLinks(),
  }
}

function expectedState(
  body: string,
  htmlBody: string,
  links: { from: string; to: string }[],
) {
  const at = { updatedAt: BODY_UPDATED }
  return {
    tasks: [
      { description: null, ...at },
      { description: body, ...at },
    ],
    projects: [{ description: body, ...at }],
    templates: [{ description: body, ...at }],
    pages: [
      { content: `<p>${htmlBody}</p>`, ...at },
      { content: body, ...at },
    ],
    comments: [{ content: body, ...at }],
    memos: [{ content: body, ...at }],
    checklistItems: [{ content: body, note: body, ...at }],
    edits: [],
    links,
  }
}

const ONE = { bodies: 1, refs: 1 }
const TWO = { bodies: 1, refs: 2 }
const EVERY_COLUMN = {
  'tasks.description': ONE,
  'projects.description': ONE,
  'recurring_task_templates.description': ONE,
  'task_pages.content': ONE,
  'task_comments.content': ONE,
  'memos.content': ONE,
  'task_checklist_items.content': ONE,
  'task_checklist_items.note': ONE,
}

describe('rewriteStoredTaskMentions', () => {
  // `12` and `34` are existing tasks, `56` one created after the body was last
  // updated, and `99` none.
  it.each<[string, string, object]>([
    ['see #12.', 'see tq-12.', ONE],
    ['課題 #12を', '課題 tq-12を', ONE],
    ['_#12_ and **#12**', '_tq-12_ and **tq-12**', TWO],
    ['(#12, #34)', '(tq-12, tq-34)', TWO],
    ['tq #12 and TQ  #34', 'tq-12 and tq-34', TWO],
    ['_tq #12_', '_tq-12_', ONE],
    ['\\#12', 'tq-12', ONE],
    ['tq \\#12', 'tq-12', ONE],
    ['\\\\#12', '\\\\tq-12', ONE],
    ['## #12 の件', '## tq-12 の件', ONE],
    // A tracker label counts only within the same block.
    ['## Related issues\n\n- #12', '## Related issues\n\n- tq-12', ONE],
    [
      '- [ ] #12\n\n| a |\n| - |\n| #34 |',
      '- [ ] tq-12\n\n| a |\n| - |\n| tq-34 |',
      TWO,
    ],
    [
      'PR #12, #34',
      'PR #12, tq-34',
      { ...ONE, skippedRefs: { otherTracker: 1 } },
    ],
    [
      'see #12 and /#12',
      'see tq-12 and /#12',
      { ...ONE, skippedRefs: { wouldStopReferring: 1 } },
    ],
    ['`#12`\n\n```\n#12\n```', '`#12`\n\n```\n#12\n```', {}],
    ['[#12](https://example.com/)', '[#12](https://example.com/)', {}],
    ['&#12; &#47;', '&#12; &#47;', {}],
    [
      'PR #12\n\nIssue #12\n\npull request #12\n\nPRs #12\n\nissues #12\n\nPull Requests #12',
      'PR #12\n\nIssue #12\n\npull request #12\n\nPRs #12\n\nissues #12\n\nPull Requests #12',
      { skippedRefs: { otherTracker: 6 } },
    ],
    ['**PR** #12', '**PR** #12', { skippedRefs: { otherTracker: 1 } }],
    [
      'acme/my-app #12, acme/tq #12',
      'acme/my-app #12, acme/tq #12',
      { skippedRefs: { otherTracker: 2 } },
    ],
    [
      '/#12 a-#12 #12-foo https://example.com/?q=#12',
      '/#12 a-#12 #12-foo https://example.com/?q=#12',
      { skippedRefs: { wouldStopReferring: 4 } },
    ],
    // Formatting next to a number can change: the first `**` pair is literal
    // text before the rewrite and bold after it, the second the other way round.
    ['これは**#12**です #34', 'これは**tq-12**です tq-34', TWO],
    ['**完了。**#12', '**完了。**tq-12', ONE],
    ['#99', '#99', { skippedRefs: { noSuchTask: 1 } }],
    ['#56', '#56', { skippedRefs: { taskNewerThanBody: 1 } }],
    [
      '[#12]\n\n[#12]: https://example.com/',
      '[#12]\n\n[#12]: https://example.com/',
      { skippedRefs: { unverifiable: 2 } },
    ],
  ])('rewrites %j to %j', async (body, expected, counts) => {
    const first = await insertTask()
    const second = await insertTask()
    const newer = await insertTask({ createdAt: AFTER_BODY })
    const numbers: Record<string, number> = {
      '12': first.number,
      '34': second.number,
      '56': newer.number,
      '99': newer.number + 1000,
    }
    const fill = (text: string) =>
      text.replace(/(?<!\d)(12|34|56|99)(?!\d)/g, (n) => String(numbers[n]))
    const source = await insertTask({ description: fill(body) })

    const [report] = await run()

    expect(await descriptionOf(source.id)).toBe(fill(expected))
    expect(report).toEqual(
      dropZeros({ mode: 'apply', columns: { 'tasks.description': counts } }),
    )
  })

  it('rewrites every Markdown body, keeping timestamps, edits and HTML pages', async () => {
    const { source, target } = await seedEveryColumn()

    expect(await run()).toEqual([
      { mode: 'apply', columns: EVERY_COLUMN },
      { resyncedTasks: 2 },
    ])
    expect(await storedState()).toEqual(
      expectedState(
        `tq-${String(target.number)}`,
        `#${String(target.number)}`,
        [{ from: source.id, to: target.id }],
      ),
    )
  })

  it('rewrites the same once `#<number>` is no longer a reference', async () => {
    hooks.mentionPattern = /(?<![\w/-])tq-(\d{1,9})(?!\w)/gi
    const { source, target } = await seedEveryColumn()

    expect(await run()).toEqual([
      { mode: 'apply', columns: EVERY_COLUMN },
      { resyncedTasks: 2 },
    ])
    expect(await storedState()).toEqual(
      expectedState(
        `tq-${String(target.number)}`,
        `#${String(target.number)}`,
        [{ from: source.id, to: target.id }],
      ),
    )
  })

  it('only counts without `apply`', async () => {
    const { target } = await seedEveryColumn()
    const body = `#${String(target.number)}`

    expect(await run({ apply: false })).toEqual([
      { mode: 'dry-run', columns: EVERY_COLUMN },
    ])
    expect(await storedState()).toEqual(expectedState(body, body, []))
  })

  it('changes nothing on a second run', async () => {
    const { source, target } = await seedEveryColumn()
    await run()

    expect(await run()).toEqual([{ mode: 'apply' }, { resyncedTasks: 2 }])
    expect(await storedState()).toEqual(
      expectedState(
        `tq-${String(target.number)}`,
        `#${String(target.number)}`,
        [{ from: source.id, to: target.id }],
      ),
    )
  })

  it('resyncs links even when there is nothing to rewrite', async () => {
    const target = await insertTask()
    const source = await insertTask({
      description: `tq-${String(target.number)}`,
    })

    expect(await run()).toEqual([{ mode: 'apply' }, { resyncedTasks: 2 }])
    expect(await storedLinks()).toEqual([{ from: source.id, to: target.id }])
  })

  it('keeps an edit made while it runs', async () => {
    const target = await insertTask()
    const source = await insertTask({
      description: `#${String(target.number)}`,
    })
    const edited = `edited #${String(target.number)}`
    hooks.beforeParse = async () => {
      hooks.beforeParse = () => Promise.resolve()
      await db
        .update(tasks)
        .set({ description: edited })
        .where(eq(tasks.id, source.id))
    }

    expect(await run()).toEqual([
      { mode: 'apply', columns: { 'tasks.description': { conflicted: 1 } } },
      { resyncedTasks: 2 },
    ])
    expect(await descriptionOf(source.id)).toBe(edited)
  })

  it('finishes the rest when run again after failing midway', async () => {
    const target = await insertTask()
    const mention = `#${String(target.number)}`
    const source = await insertTask({ description: mention })
    await db.insert(taskComments).values({
      taskId: source.id,
      content: `flaky ${mention}`,
      updatedAt: BODY_UPDATED,
    })
    hooks.beforeParse = (text) =>
      text.startsWith('flaky')
        ? Promise.reject(new Error('boom'))
        : Promise.resolve()

    expect(await run().catch(String)).toBe('Error: boom')
    expect(await descriptionOf(source.id)).toBe(`tq-${String(target.number)}`)

    hooks.beforeParse = () => Promise.resolve()

    expect(await run()).toEqual([
      { mode: 'apply', columns: { 'task_comments.content': ONE } },
      { resyncedTasks: 2 },
    ])
    expect(await storedLinks()).toEqual([{ from: source.id, to: target.id }])
  })
})
