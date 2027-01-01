import { and, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import { app } from '#app'
import { db } from '#db/connection'
import { dbContext } from '#db/context'
import * as schema from '#db/schema'
import {
  edits,
  recurrenceRules,
  recurringTaskTemplates,
  taskDescriptionTemplates,
  taskGithubLinks,
  taskQueueItems,
  taskQueues,
  taskRelations,
  tasks,
} from '#db/schema'
import { DATABASE_URL } from '#env'
import {
  mockGithubIssueResponse,
  upsertGithubToken,
} from '#integrations/github/testing'
import { type ChangeEvent, subscribeToChangeEvents } from '#lib/change-events'
import { firstOrThrow } from '#lib/drizzle-utils'
import { makeDescriptionTemplate } from '#routes/tasks/description-template-test-fixtures'
import {
  createComment,
  createLabel,
  createPage,
  createRecurringTask,
  createTask,
  TaskListItemResponse,
  TaskResponse,
  TEST_UUID,
  TimeBlockResponse,
  toListItemResponse,
  toListRowResponse,
  withoutLinkSync,
} from '#routes/tasks/testing'
import { createTaskResponseSchema } from '#schemas/task-response'
import { lockTaskGithubLinks } from '#services/task-github-blockers'
import {
  assertDefined,
  captureDbQueries,
  jsonBody,
  setupTestDb,
} from '#testing'

setupTestDb()

let stopWatchingChanges: (() => void) | undefined

afterEach(() => {
  stopWatchingChanges?.()
  stopWatchingChanges = undefined
  vi.useRealTimers()
})

function setStatus(taskId: string, status: string) {
  return app.request(`/api/tasks/${taskId}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  })
}

function setProjectId(taskId: string, projectId: string) {
  return app.request(`/api/tasks/${taskId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectId }),
  })
}

function setBlockedBy(taskId: string, blockedBy: string[]) {
  return app.request(`/api/tasks/${taskId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ blockedBy }),
  })
}

function deferred() {
  let resolve!: () => void
  const promise = new Promise<void>((resolvePromise) => {
    resolve = resolvePromise
  })
  return { promise, resolve }
}

async function waitForApplicationLockWait(
  monitorClient: ReturnType<typeof postgres>,
  backendPid: number,
): Promise<void> {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const [activity] = await monitorClient`
      SELECT EXISTS (
        SELECT 1
        FROM pg_stat_activity
        WHERE pid = ${backendPid}
          AND state = 'active'
          AND wait_event_type = 'Lock'
      ) AS waiting
    `
    if (activity?.['waiting'] === true) return
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
  throw new Error(`Database lock wait did not start: ${String(backendPid)}`)
}

async function createProject(title: string) {
  const res = await app.request('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  })
  expect(res.status).toBe(201)
  return jsonBody<{ id: string }>(res)
}

function normalizeTimeBlock(block: TimeBlockResponse) {
  return {
    ...block,
    id: 'ID',
    taskId: 'TASK',
    createdAt: 'TIMESTAMP',
    updatedAt: 'TIMESTAMP',
  }
}

type TaskResponseShape = {
  id: string
  number: number
  createdAt: string
  updatedAt: string
  fieldValues: unknown
}

type NormalizedTask<T extends TaskResponseShape> = Omit<
  T,
  'id' | 'number' | 'createdAt' | 'updatedAt'
> & {
  id: 'ID'
  number: -1
  createdAt: 'TIMESTAMP'
  updatedAt: 'TIMESTAMP'
}

// Generic (rather than `TaskResponse`-typed) so it also accepts the
// zod-inferred return type of `createTask`/`createTask`-derived PATCH
// responses, whose optional fields are typed as `T | undefined` and would
// otherwise conflict with `TaskResponse`'s plain optional fields under
// `exactOptionalPropertyTypes`.
function normalizeTask<T extends TaskResponseShape>(
  task: T,
): NormalizedTask<T> {
  return {
    ...task,
    id: 'ID',
    number: -1,
    createdAt: 'TIMESTAMP',
    updatedAt: 'TIMESTAMP',
  }
}

function normalizeTaskResponsePair<
  Raw extends TaskResponseShape,
  Parsed extends TaskResponseShape,
>(
  raw: Raw,
  parsed: Parsed,
): { raw: NormalizedTask<Raw>; parsed: NormalizedTask<Parsed> } {
  return {
    raw: normalizeTask(raw),
    parsed: normalizeTask(parsed),
  }
}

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

function normalizeTaskListItem(
  task: TaskListItemResponse & { ancestorOnly?: boolean },
) {
  const { ancestorOnly, ...fields } = task
  return {
    ...normalizeTask(fields),
    parentId: fields.parentId === null ? null : 'PARENT_ID',
    parentNumber: fields.parentNumber === null ? null : -1,
    ancestorOnly: ancestorOnly ?? false,
  }
}

function normalizeDetailedTaskListItem(task: TaskListItemResponse) {
  return {
    ...normalizeTaskListItem(task),
    duplicateOfNumber: task.duplicateOfNumber === null ? null : -1,
    blockedByNumbers: task.blockedByNumbers.map(() => -1),
  }
}

function normalizeTaskDetail(task: TaskResponse) {
  return {
    ...normalizeTask(task),
    parentId: task.parentId === null ? null : 'PARENT_ID',
    parentNumber: task.parentNumber == null ? task.parentNumber : -1,
    duplicateOfNumber:
      task.duplicateOfNumber == null ? task.duplicateOfNumber : -1,
    links: {
      outgoing: (task.links?.outgoing ?? []).map(normalizeDetailedTaskListItem),
      incoming: (task.links?.incoming ?? []).map(normalizeDetailedTaskListItem),
    },
    duplicateOfTask:
      task.duplicateOfTask == null
        ? null
        : normalizeDetailedTaskListItem(task.duplicateOfTask),
    blockedBy: (task.blockedBy ?? []).map(normalizeDetailedTaskListItem),
    blocking: (task.blocking ?? []).map(normalizeDetailedTaskListItem),
  }
}

function relatedTaskResponseSnapshot(status: number, body: TaskResponse) {
  return {
    status,
    body: normalizeTaskDetail(body),
  }
}

function relatedTaskQueryCountSnapshot(currentCount: number) {
  const previousCount = 21
  return {
    previousCount,
    currentCount,
    decreased: currentCount < previousCount,
  }
}

function dueOrderResponseSnapshot(
  status: number,
  body: TaskListItemResponse[],
) {
  return responseSnapshot(
    status,
    body.map((task) => task.id),
  )
}

function dueOrderResponsesSnapshot(
  defaultStatus: number,
  defaultBody: TaskListItemResponse[],
  ascendingStatus: number,
  ascendingBody: TaskListItemResponse[],
) {
  return [
    dueOrderResponseSnapshot(defaultStatus, defaultBody),
    dueOrderResponseSnapshot(ascendingStatus, ascendingBody),
  ]
}

async function createTaskWithAllRelations() {
  const task = await createTask('Task with relations')
  const duplicateTarget = await createTask('Related task')
  const incomingTask = await createTask('Incoming task')

  await app.request(`/api/tasks/${task.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      description: `See tq-${String(duplicateTarget.number)}`,
    }),
  })
  await app.request(`/api/tasks/${incomingTask.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ description: `See tq-${String(task.number)}` }),
  })
  await setBlockedBy(task.id, [duplicateTarget.id])
  const incomingTaskAfterPatch = await jsonBody<TaskResponse>(
    await setBlockedBy(incomingTask.id, [task.id]),
  )

  const duplicateTargetAfterComplete = await jsonBody<TaskResponse>(
    await app.request(`/api/tasks/${duplicateTarget.id}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ statusReason: 'not_planned' }),
    }),
  )
  const completedTask = await jsonBody<TaskResponse>(
    await app.request(`/api/tasks/${task.id}/complete`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        statusReason: 'duplicate',
        duplicateOfTaskId: duplicateTarget.id,
      }),
    }),
  )

  return {
    task,
    duplicateTarget,
    incomingTask,
    incomingTaskAfterPatch,
    duplicateTargetAfterComplete,
    completedTask,
  }
}

function expectedTaskWithAllRelations({
  completedTask,
  duplicateTargetAfterComplete,
  incomingTaskAfterPatch,
}: Awaited<ReturnType<typeof createTaskWithAllRelations>>) {
  const incomingTaskDetail = toListItemResponse(incomingTaskAfterPatch, {
    blockedByNumbers: [completedTask.number],
  })
  const duplicateTargetDetail = toListItemResponse(duplicateTargetAfterComplete)

  return {
    ...withoutLinkSync(completedTask),
    titleAuthor: { kind: 'human', agent: null },
    descriptionAuthor: { kind: 'human', agent: null },
    createdBy: { kind: 'human', agent: null },
    commentCount: 0,
    waiting: [{ type: 'task', id: duplicateTargetAfterComplete.id }],
    mentions: [incomingTaskAfterPatch.id, duplicateTargetAfterComplete.id],
    parentNumber: null,
    parentTitle: null,
    childCompletionCount: { total: 0, completed: 0 },
    pages: [],
    timeBlocks: [],
    links: {
      outgoing: [duplicateTargetDetail],
      incoming: [incomingTaskDetail],
    },
    labels: [],
    duplicateOfNumber: duplicateTargetAfterComplete.number,
    duplicateOfTask: duplicateTargetDetail,
    blockedBy: [duplicateTargetDetail],
    blocking: [incomingTaskDetail],
    githubBlockers: [],
    blockedByGithubRefs: [],
    checklistCompletionCount: { total: 0, completed: 0 },
    checklists: [],
  }
}

function expectedTaskListItem(
  task: Parameters<typeof toListItemResponse>[0],
  parentNumber: number | null,
  childCompletionCount = { completed: 0, total: 0 },
) {
  return normalizeTaskListItem({
    ...toListItemResponse(task, { childCompletionCount }),
    parentNumber,
  })
}

function normalizeTaskListItems(tasks: TaskListItemResponse[]) {
  return tasks
    .map(normalizeTaskListItem)
    .toSorted((left, right) => left.title.localeCompare(right.title))
}

function responseSnapshot<T>(status: number, body: T) {
  return { status, body }
}

function rowListResultSnapshot<T>(
  status: number,
  body: T,
  selectedDescription: boolean | undefined,
) {
  return {
    response: responseSnapshot(status, body),
    selectedDescription,
  }
}

function taskConventionSnapshot(
  ...entries: (readonly [string, unknown])[]
): Record<string, unknown> {
  return Object.fromEntries<unknown>(entries)
}

async function taskResponseSnapshot(res: Response) {
  return responseSnapshot(
    res.status,
    normalizeTask(await jsonBody<TaskResponse>(res)),
  )
}

function createdTaskResponse(
  title: string,
  description: string | null,
  priority: -1 | 0 | 1 | 2 | null = null,
): { status: number; body: TaskResponse } {
  return responseSnapshot(201, {
    id: 'ID',
    number: -1,
    title,
    description,
    status: 'todo',
    statusReason: null,
    context: 'personal',
    priority,
    labels: [],
    fieldValues: [],
    startDate: null,
    dueDate: null,
    remindAt: null,
    parentId: null,
    projectId: null,
    recurrenceRuleId: null,
    recurrenceRule: null,
    templateId: null,
    occurrenceDate: null,
    githubLinks: [],
    blockedByGithubRefs: [],
    createdAt: 'TIMESTAMP',
    updatedAt: 'TIMESTAMP',
    linkSync: { added: [], unresolvedRefs: [] },
  })
}

function updatedTaskResponse(
  title: string,
  description: string | null,
  includeLinkSync = true,
  priority: -1 | 0 | 1 | 2 | null = null,
) {
  const createdResponse = createdTaskResponse(title, description, priority)
  return responseSnapshot(
    200,
    includeLinkSync
      ? createdResponse.body
      : withoutLinkSync(createdResponse.body),
  )
}

async function insertDescriptionTemplate(
  template: Parameters<typeof makeDescriptionTemplate>[0],
) {
  await db
    .insert(taskDescriptionTemplates)
    .values(makeDescriptionTemplate(template))
}

function createLlmTask(body: Record<string, unknown>) {
  return app.request('/api/tasks', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Author': 'llm:agent',
    },
    body: JSON.stringify(body),
  })
}

function updateLlmTask(taskId: string, body: Record<string, unknown>) {
  return app.request(`/api/tasks/${taskId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      'X-Author': 'llm:agent',
    },
    body: JSON.stringify(body),
  })
}

// Simulates a legacy task where recurrenceRuleId is owned directly without a template.
async function attachLegacyRecurrenceRule(
  taskId: string,
  rule: {
    type: 'daily' | 'weekly' | 'monthly' | 'custom'
    interval: number
  },
) {
  const insertedRule = firstOrThrow(
    await db.insert(recurrenceRules).values(rule).returning(),
  )
  await db
    .update(tasks)
    .set({ recurrenceRuleId: insertedRule.id })
    .where(eq(tasks.id, taskId))
  return insertedRule
}

function normalizeRecurringTask<
  T extends TaskResponseShape & {
    recurrenceRule: { id: string } | null
    templateId: string | null
  },
>(
  task: T,
): Omit<NormalizedTask<T>, 'recurrenceRule' | 'templateId'> & {
  recurrenceRule: { id: 'RULE_ID' } | null
  templateId: 'TEMPLATE_ID' | null
} {
  return {
    ...normalizeTask(task),
    recurrenceRule:
      task.recurrenceRule != null
        ? { ...task.recurrenceRule, id: 'RULE_ID' }
        : null,
    templateId: task.templateId != null ? 'TEMPLATE_ID' : null,
  }
}

function normalizeTemplate(
  template: typeof recurringTaskTemplates.$inferSelect,
) {
  return {
    ...template,
    id: 'ID',
    createdAt: 'TIMESTAMP',
    updatedAt: 'TIMESTAMP',
  }
}

async function titleSnapshot(
  status: number,
  task: Pick<TaskResponse, 'id' | 'title' | 'occurrenceDate' | 'templateId'>,
  templateTitle: string | null,
) {
  const titleEdits = await db
    .select({ id: edits.id })
    .from(edits)
    .where(and(eq(edits.taskId, task.id), eq(edits.field, 'title')))

  return {
    status,
    title: task.title,
    occurrenceDate: task.occurrenceDate,
    hasTemplate: task.templateId !== null,
    templateTitle,
    titleEditCount: titleEdits.length,
  }
}

describe('tasks CRUD API', () => {
  describe('change event task IDs', () => {
    it('includes the created task and its parent', async () => {
      const parent = await createTask('Parent')
      const events: ChangeEvent[] = []
      stopWatchingChanges = subscribeToChangeEvents((event) =>
        events.push(event),
      )

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Child', parentId: parent.id }),
      })
      const child = await jsonBody<TaskResponse>(res)

      const snapshot = () => ({
        status: res.status,
        events: normalizeChangeEvents(
          events,
          new Map([
            [child.id, 'CHILD_ID'],
            [parent.id, 'PARENT_ID'],
          ]),
        ),
      })
      expect(snapshot()).toEqual({
        status: 201,
        events: [
          {
            resource: 'task',
            id: null,
            origin: null,
            taskIds: ['CHILD_ID', 'PARENT_ID'],
          },
        ],
      })
    })

    it('includes the task and parent when a child status changes', async () => {
      const parent = await createTask('Parent')
      const child = await createTask('Child', { parentId: parent.id })
      const events: ChangeEvent[] = []
      stopWatchingChanges = subscribeToChangeEvents((event) =>
        events.push(event),
      )

      const res = await setStatus(child.id, 'completed')

      const snapshot = () => ({
        status: res.status,
        events: normalizeChangeEvents(
          events,
          new Map([
            [child.id, 'CHILD_ID'],
            [parent.id, 'PARENT_ID'],
          ]),
        ),
      })
      expect(snapshot()).toEqual({
        status: 200,
        events: [
          {
            resource: 'task',
            id: 'CHILD_ID',
            origin: null,
            taskIds: ['CHILD_ID', 'PARENT_ID'],
          },
        ],
      })
    })

    it('includes both parents when a task is moved', async () => {
      const previousParent = await createTask('Previous parent')
      const nextParent = await createTask('Next parent')
      const task = await createTask('Task', { parentId: previousParent.id })
      const events: ChangeEvent[] = []
      stopWatchingChanges = subscribeToChangeEvents((event) =>
        events.push(event),
      )

      const res = await app.request(`/api/tasks/${task.id}/parent`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ parentId: nextParent.id }),
      })

      const snapshot = () => ({
        status: res.status,
        events: normalizeChangeEvents(
          events,
          new Map([
            [task.id, 'TASK_ID'],
            [previousParent.id, 'PREVIOUS_PARENT_ID'],
            [nextParent.id, 'NEXT_PARENT_ID'],
          ]),
        ),
      })
      expect(snapshot()).toEqual({
        status: 200,
        events: [
          {
            resource: 'task',
            id: 'TASK_ID',
            origin: null,
            taskIds: ['TASK_ID', 'PREVIOUS_PARENT_ID', 'NEXT_PARENT_ID'],
          },
        ],
      })
    })

    it('includes reparented children and the former parent when deleting a task', async () => {
      const grandparent = await createTask('Grandparent')
      const parent = await createTask('Parent', { parentId: grandparent.id })
      const child = await createTask('Child', { parentId: parent.id })
      const events: ChangeEvent[] = []
      stopWatchingChanges = subscribeToChangeEvents((event) =>
        events.push(event),
      )

      const res = await app.request(`/api/tasks/${parent.id}`, {
        method: 'DELETE',
      })

      const snapshot = () => ({
        status: res.status,
        events: normalizeChangeEvents(
          events,
          new Map([
            [parent.id, 'PARENT_ID'],
            [grandparent.id, 'GRANDPARENT_ID'],
            [child.id, 'CHILD_ID'],
          ]),
        ),
      })
      expect(snapshot()).toEqual({
        status: 204,
        events: [
          {
            resource: 'task',
            id: 'PARENT_ID',
            origin: null,
            taskIds: ['PARENT_ID', 'GRANDPARENT_ID', 'CHILD_ID'],
          },
        ],
      })
    })

    it('includes old and new blocker tasks when blockedBy changes', async () => {
      const source = await createTask('Source')
      const previousBlocker = await createTask('Previous blocker')
      const nextBlocker = await createTask('Next blocker')
      await setBlockedBy(source.id, [previousBlocker.id])
      const events: ChangeEvent[] = []
      stopWatchingChanges = subscribeToChangeEvents((event) =>
        events.push(event),
      )

      const res = await setBlockedBy(source.id, [nextBlocker.id])

      const snapshot = () => ({
        status: res.status,
        events: normalizeChangeEvents(
          events,
          new Map([
            [source.id, 'SOURCE_ID'],
            [previousBlocker.id, 'PREVIOUS_BLOCKER_ID'],
            [nextBlocker.id, 'NEXT_BLOCKER_ID'],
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
            taskIds: ['SOURCE_ID', 'PREVIOUS_BLOCKER_ID', 'NEXT_BLOCKER_ID'],
          },
        ],
      })
    })
  })

  describe('POST /api/tasks', () => {
    it.each([
      { field: 'startDate', value: '' },
      { field: 'startDate', value: '2026-02-31' },
      { field: 'dueDate', value: '' },
      { field: 'dueDate', value: '2026-02-31' },
    ])('returns 400 for $field "$value"', async ({ field, value }) => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Invalid date', [field]: value }),
      })

      expect(res.status).toBe(400)
    })

    it('creates a task with only title', async () => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Buy groceries' }),
      })

      expect(res.status).toBe(201)
      const rawBody = await jsonBody<TaskResponse>(res)
      const body = createTaskResponseSchema.parse(rawBody)
      const normalizedExpectedResponse = {
        id: 'ID',
        number: -1,
        title: 'Buy groceries',
        description: null,
        status: 'todo',
        statusReason: null,
        context: 'personal',
        priority: null,
        labels: [],
        fieldValues: [],
        startDate: null,
        dueDate: null,
        remindAt: null,
        parentId: null,
        projectId: null,
        recurrenceRuleId: null,
        recurrenceRule: null,
        templateId: null,
        occurrenceDate: null,
        githubLinks: [],
        blockedByGithubRefs: [],
        createdAt: 'TIMESTAMP',
        updatedAt: 'TIMESTAMP',
        linkSync: { added: [], unresolvedRefs: [] },
      }
      expect(normalizeTaskResponsePair(rawBody, body)).toEqual({
        raw: normalizedExpectedResponse,
        parsed: normalizedExpectedResponse,
      })
    })

    it('creates task and GitHub blockers from mixed ids and URLs', async () => {
      const blocker = await createTask('Internal blocker')
      const url = 'https://github.com/example-owner/example-repo/pull/17'
      await upsertGithubToken('valid-token')
      mockGithubIssueResponse({
        title: 'External blocker',
        html_url: url,
      })

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Blocked task',
          blockedBy: [String(blocker.number), url],
        }),
      })
      const body = await jsonBody<TaskResponse>(res)
      const schemaBody = createTaskResponseSchema.parse(body)
      const relations = await db
        .select({ targetTaskId: taskRelations.targetTaskId })
        .from(taskRelations)
        .where(eq(taskRelations.sourceTaskId, body.id))
      const githubBlockers = await db
        .select({
          owner: taskGithubLinks.owner,
          repo: taskGithubLinks.repo,
          number: taskGithubLinks.number,
          role: taskGithubLinks.role,
          notifyEvents: taskGithubLinks.notifyEvents,
          state: taskGithubLinks.state,
          title: taskGithubLinks.title,
        })
        .from(taskGithubLinks)
        .where(eq(taskGithubLinks.taskId, body.id))

      const getActual = () => ({
        status: res.status,
        targetTaskIds: relations.map(({ targetTaskId }) => targetTaskId),
        githubBlockers,
        responseGithubLinks: body.githubLinks,
        responseGithubRefs: body.blockedByGithubRefs,
        schemaGithubRefs: schemaBody.blockedByGithubRefs,
      })
      expect(getActual()).toEqual({
        status: 201,
        targetTaskIds: [blocker.id],
        githubBlockers: [
          {
            owner: 'example-owner',
            repo: 'example-repo',
            number: 17,
            role: 'blocker',
            notifyEvents: ['closed'],
            state: 'open',
            title: 'External blocker',
          },
        ],
        responseGithubLinks: [],
        responseGithubRefs: [
          {
            owner: 'example-owner',
            repo: 'example-repo',
            number: 17,
            url,
          },
        ],
        schemaGithubRefs: [
          {
            owner: 'example-owner',
            repo: 'example-repo',
            number: 17,
            url,
          },
        ],
      })
    })

    it('creates an LLM task when no description template is configured', async () => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Author': 'llm:agent',
        },
        body: JSON.stringify({
          title: 'Unstructured task',
          description: 'A short note.',
        }),
      })

      const body = await jsonBody<TaskResponse>(res)
      const updatedDescription = 'A replacement note.'
      const updateRes = await updateLlmTask(body.id, {
        description: updatedDescription,
      })
      const savedTask = firstOrThrow(
        await db
          .select({
            description: tasks.description,
            descriptionTemplateId: tasks.descriptionTemplateId,
          })
          .from(tasks)
          .where(eq(tasks.id, body.id)),
      )

      expect(
        taskConventionSnapshot(
          ['response', responseSnapshot(res.status, normalizeTask(body))],
          ['update', await taskResponseSnapshot(updateRes)],
          ['savedDescription', savedTask.description],
          ['descriptionTemplateId', savedTask.descriptionTemplateId],
        ),
      ).toEqual({
        response: createdTaskResponse('Unstructured task', 'A short note.'),
        update: updatedTaskResponse('Unstructured task', updatedDescription),
        savedDescription: updatedDescription,
        descriptionTemplateId: null,
      })
    })

    it('does not use a non-default template when no template is selected', async () => {
      await insertDescriptionTemplate({
        name: 'optional-plan',
        whenToUse: 'Use for optional work',
        body: '## Goal',
        guide: 'Describe the goal.',
      })

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Author': 'llm:agent',
        },
        body: JSON.stringify({
          title: 'Unstructured task',
          description: 'A short note.',
        }),
      })

      const body = await jsonBody<TaskResponse>(res)
      const savedTask = firstOrThrow(
        await db
          .select({ descriptionTemplateId: tasks.descriptionTemplateId })
          .from(tasks)
          .where(eq(tasks.id, body.id)),
      )

      expect(
        taskConventionSnapshot(
          ['response', responseSnapshot(res.status, normalizeTask(body))],
          ['descriptionTemplateId', savedTask.descriptionTemplateId],
        ),
      ).toEqual({
        response: createdTaskResponse('Unstructured task', 'A short note.'),
        descriptionTemplateId: null,
      })
    })

    it('validates an LLM description against the default template', async () => {
      const guide =
        '## Goal\nState why this is needed.\n\n## Steps\nDescribe the changes.\n\n## Result\nExplain how to verify completion.'
      await insertDescriptionTemplate({
        name: 'sample-plan',
        whenToUse: 'Use for planned work',
        body: '## Goal\n\n## Steps\n\n## Result',
        guide,
        isDefault: true,
      })

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Author': 'llm:agent',
        },
        body: JSON.stringify({
          title: 'Structured task',
          description: '## Goal\nExplain the goal.\n\n## Steps\n- [ ]',
        }),
      })

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<Record<string, unknown>>(res),
        ),
      ).toEqual({
        status: 400,
        body: {
          error:
            'Missing sections: ## Result.\n' +
            'Empty sections: ## Steps.\n' +
            `Guide:\n${guide}\n` +
            'Fill the sections and retry task creation.',
          missingSections: ['## Result'],
          emptySections: ['## Steps'],
          guide,
        },
      })
    })

    it('uses an explicitly selected template instead of the default', async () => {
      await insertDescriptionTemplate({
        name: 'default-plan',
        whenToUse: 'Use for default work',
        body: '## Default',
        guide: 'Describe the default section.',
        isDefault: true,
      })
      await insertDescriptionTemplate({
        name: 'focused-plan',
        whenToUse: 'Use for focused work',
        body: '## Goal',
        guide: 'Describe the goal.',
      })

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Author': 'llm:agent',
        },
        body: JSON.stringify({
          title: 'Focused task',
          description: '## Goal\n- [ ] Explain the goal',
          template: 'focused-plan',
        }),
      })

      const body = await jsonBody<TaskResponse>(res)
      const selectedTemplate = firstOrThrow(
        await db
          .select({ id: taskDescriptionTemplates.id })
          .from(taskDescriptionTemplates)
          .where(eq(taskDescriptionTemplates.name, 'focused-plan')),
      )
      const savedTask = firstOrThrow(
        await db
          .select({ descriptionTemplateId: tasks.descriptionTemplateId })
          .from(tasks)
          .where(eq(tasks.id, body.id)),
      )

      expect(
        taskConventionSnapshot(
          ['response', responseSnapshot(res.status, normalizeTask(body))],
          ['descriptionTemplateId', savedTask.descriptionTemplateId],
        ),
      ).toEqual({
        response: createdTaskResponse(
          'Focused task',
          '## Goal\n- [ ] Explain the goal',
        ),
        descriptionTemplateId: selectedTemplate.id,
      })
    })

    it('accepts code examples as section content', async () => {
      await insertDescriptionTemplate({
        name: 'command-plan',
        whenToUse: 'Use when a task needs a command example',
        body: '## Verification',
        guide: 'Include a command that verifies the result.',
      })

      const description = '## Verification\n\n```sh\ncheck-result\n```'
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Author': 'llm:agent',
        },
        body: JSON.stringify({
          title: 'Command task',
          description,
          template: 'command-plan',
        }),
      })

      expect(await taskResponseSnapshot(res)).toEqual(
        createdTaskResponse('Command task', description),
      )
    })

    it('does not count headings inside code fences as description sections', async () => {
      const guide = 'Explain how to verify completion.'
      await insertDescriptionTemplate({
        name: 'verification-plan',
        whenToUse: 'Use when work needs a verification step',
        body: '## Goal\n\n## Result',
        guide,
      })

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Author': 'llm:agent',
        },
        body: JSON.stringify({
          title: 'Fenced heading task',
          description:
            '## Goal\nExplain the goal.\n\n```md\n## Result\nComplete.\n```',
          template: 'verification-plan',
        }),
      })

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<Record<string, unknown>>(res),
        ),
      ).toEqual({
        status: 400,
        body: {
          error:
            'Missing sections: ## Result.\n' +
            `Guide:\n${guide}\n` +
            'Fill the sections and retry task creation.',
          missingSections: ['## Result'],
          emptySections: [],
          guide,
        },
      })
    })

    it('returns available templates when an LLM names an unknown template', async () => {
      await insertDescriptionTemplate({
        name: 'first-plan',
        whenToUse: 'Use for an initial plan',
        body: '## Goal',
        guide: 'Describe the goal.',
      })
      await insertDescriptionTemplate({
        name: 'second-plan',
        whenToUse: 'Use for a follow-up plan',
        body: '## Result',
        guide: 'Describe the result.',
        isDefault: true,
      })

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Author': 'llm:agent',
        },
        body: JSON.stringify({
          title: 'Unmatched task',
          template: 'missing-plan',
        }),
      })

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<Record<string, unknown>>(res),
        ),
      ).toEqual({
        status: 400,
        body: {
          error:
            'Unknown description template "missing-plan".\n' +
            'Available description templates:\n' +
            '- second-plan (use when: Use for a follow-up plan)\n' +
            '- first-plan (use when: Use for an initial plan)',
          templates: [
            { name: 'second-plan', whenToUse: 'Use for a follow-up plan' },
            { name: 'first-plan', whenToUse: 'Use for an initial plan' },
          ],
        },
      })
    })

    it('explains when no templates are configured for an unknown template', async () => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Author': 'llm:agent',
        },
        body: JSON.stringify({
          title: 'Unconfigured template task',
          template: 'missing-plan',
        }),
      })

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<Record<string, unknown>>(res),
        ),
      ).toEqual({
        status: 400,
        body: {
          error:
            'Unknown description template "missing-plan".\n' +
            'No description templates are configured.',
          templates: [],
        },
      })
    })

    it('does not validate descriptions from human authors', async () => {
      await insertDescriptionTemplate({
        name: 'human-plan',
        whenToUse: 'Use for structured tasks',
        body: '## Goal',
        guide: 'Describe the goal.',
      })

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Human task',
          description: 'No template sections are present.',
          template: 'human-plan',
        }),
      })

      const body = await jsonBody<TaskResponse>(res)
      const savedTask = firstOrThrow(
        await db
          .select({ descriptionTemplateId: tasks.descriptionTemplateId })
          .from(tasks)
          .where(eq(tasks.id, body.id)),
      )

      expect(
        taskConventionSnapshot(
          ['response', responseSnapshot(res.status, normalizeTask(body))],
          ['descriptionTemplateId', savedTask.descriptionTemplateId],
        ),
      ).toEqual({
        response: createdTaskResponse(
          'Human task',
          'No template sections are present.',
        ),
        descriptionTemplateId: null,
      })
    })

    it('creates a task with all optional fields', async () => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Deploy app',
          description: 'Deploy to production',
          startDate: '2026-03-20',
          dueDate: '2026-03-25',
          context: 'work',
        }),
      })

      expect(res.status).toBe(201)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.title).toBe('Deploy app')
      expect(body.description).toBe('Deploy to production')
      expect(body.startDate).toBe('2026-03-20')
      expect(body.dueDate).toBe('2026-03-25')
      expect(body.context).toBe('work')
    })

    it('creates and updates a task priority', async () => {
      const created = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Priority task', priority: 2 }),
      })
      const createdBody = await jsonBody<TaskResponse>(created.clone())
      const updated = await app.request(`/api/tasks/${createdBody.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ priority: -1 }),
      })

      expect(
        await Promise.all([
          taskResponseSnapshot(created),
          taskResponseSnapshot(updated),
        ]),
      ).toEqual([
        createdTaskResponse('Priority task', null, 2),
        updatedTaskResponse('Priority task', null, false, -1),
      ])
    })

    it('defaults priority to null when unspecified', async () => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Untriaged by default' }),
      })

      expect(res.status).toBe(201)
      const body = await jsonBody<TaskResponse>(res)
      expect(normalizeTask(body)).toEqual({
        id: 'ID',
        number: -1,
        title: 'Untriaged by default',
        description: null,
        status: 'todo',
        statusReason: null,
        context: 'personal',
        priority: null,
        labels: [],
        fieldValues: [],
        startDate: null,
        dueDate: null,
        remindAt: null,
        parentId: null,
        projectId: null,
        recurrenceRuleId: null,
        recurrenceRule: null,
        templateId: null,
        occurrenceDate: null,
        githubLinks: [],
        blockedByGithubRefs: [],
        createdAt: 'TIMESTAMP',
        updatedAt: 'TIMESTAMP',
        linkSync: { added: [], unresolvedRefs: [] },
      })
    })

    it('returns 400 for empty title', async () => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: '' }),
      })

      expect(res.status).toBe(400)
    })

    it('returns 404 for non-existent parentId', async () => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Child task',
          parentId: TEST_UUID,
        }),
      })

      expect(res.status).toBe(404)
    })

    it('creates a task with parentId given as a task number', async () => {
      const parent = await createTask('Parent')

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Child task',
          parentId: String(parent.number),
        }),
      })

      expect(res.status).toBe(201)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.parentId).toBe(parent.id)
    })

    it('creates any label names that do not exist yet and attaches all of them', async () => {
      await createLabel('foo')

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Labeled task',
          labels: ['foo', 'new-label'],
        }),
      })
      expect(res.status).toBe(201)
      const body = await jsonBody<TaskResponse>(res)
      const sortedLabels = body.labels.toSorted()
      expect(sortedLabels).toEqual(['foo', 'new-label'])
    })

    it.each(['dev/', '/tq', 'dev//tq'])(
      'returns 400 for a label name with an empty path segment (%s)',
      async (name) => {
        const res = await app.request('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Task', labels: [name] }),
        })

        expect(res.status).toBe(400)
      },
    )

    it('creates a label with a hierarchical path name', async () => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Task', labels: ['dev/tq'] }),
      })

      expect(res.status).toBe(201)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.labels).toEqual(['dev/tq'])
    })

    it('creates a new label with the creating task context', async () => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Work task',
          context: 'work',
          labels: ['new-label'],
        }),
      })
      expect(res.status).toBe(201)

      const labelsRes = await app.request('/api/labels')
      const body =
        await jsonBody<{ name: string; context: string }[]>(labelsRes)
      expect(body.map(({ name, context }) => ({ name, context }))).toEqual([
        { name: 'new-label', context: 'work' },
      ])
    })

    it('leaves an existing label context unchanged when attached to a task in a different context', async () => {
      await createLabel('existing')

      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Work task',
          context: 'work',
          labels: ['existing'],
        }),
      })
      expect(res.status).toBe(201)

      const labelsRes = await app.request('/api/labels')
      const body =
        await jsonBody<{ name: string; context: string }[]>(labelsRes)
      expect(body.map(({ name, context }) => ({ name, context }))).toEqual([
        { name: 'existing', context: 'personal' },
      ])
    })

    it('returns an empty labels array when no labels are given', async () => {
      const res = await app.request('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Unlabeled task' }),
      })

      expect(res.status).toBe(201)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.labels).toEqual([])
    })
  })

  describe('GET /api/tasks', () => {
    it('rejects requests that omit any required list filter', async () => {
      const responses = await Promise.all([
        app.request('/api/tasks?view=full&status=all&limit=unlimited'),
        app.request('/api/tasks?view=full&context=all&limit=unlimited'),
        app.request('/api/tasks?view=full&context=all&status=all'),
        app.request('/api/tasks?context=all&status=all&limit=unlimited'),
      ])

      expect(responses.map((response) => response.status)).toEqual([
        400, 400, 400, 400,
      ])
    })

    it('omits description from row responses', async () => {
      const task = await createTask('Task with a description', {
        description: 'Task body',
      })

      const { result: response, queries } = await captureDbQueries(async () =>
        app.request(
          '/api/tasks?view=row&context=all&status=all&limit=unlimited',
        ),
      )
      const body =
        await jsonBody<Omit<TaskListItemResponse, 'description'>[]>(response)
      const expectedItem = toListRowResponse(task)
      const taskListQuery = queries.find(({ query }) =>
        query.includes('"parent_task"'),
      )

      expect(
        rowListResultSnapshot(
          response.status,
          body,
          taskListQuery?.query.includes('"tasks"."description"'),
        ),
      ).toEqual({
        response: { status: 200, body: [expectedItem] },
        selectedDescription: false,
      })
    })

    it('returns empty list when no tasks exist', async () => {
      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited',
      )

      expect(res.status).toBe(200)
      expect(await res.json()).toEqual([])
    })

    it('returns all tasks', async () => {
      await createTask('Task A')
      await createTask('Task B')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited',
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(2)
    })

    it('returns more than 100 tasks when limit is unlimited', async () => {
      const createdTasks: Awaited<ReturnType<typeof createTask>>[] = []
      for (let index = 0; index < 101; index += 1) {
        createdTasks.push(await createTask(`Task ${String(index + 1)}`))
      }

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited',
      )
      const body = await jsonBody<TaskListItemResponse[]>(res)

      expect(
        responseSnapshot(res.status, normalizeTaskListItems(body)),
      ).toEqual({
        status: 200,
        body: createdTasks
          .toSorted((left, right) => left.title.localeCompare(right.title))
          .map((task) => expectedTaskListItem(task, null)),
      })
    }, 15_000)

    it('filters by parentId', async () => {
      const parent = await createTask('Parent')
      const child1 = await createTask('Child 1', { parentId: parent.id })
      const child2 = await createTask('Child 2', { parentId: parent.id })
      await createTask('Orphan')

      const [uuidRes, numberRes] = await Promise.all([
        app.request(
          `/api/tasks?view=full&context=all&status=all&limit=unlimited&parentId=${parent.id}`,
        ),
        app.request(
          `/api/tasks?view=full&context=all&status=all&limit=unlimited&parentId=${String(parent.number)}`,
        ),
      ])
      const [uuidBody, numberBody] = await Promise.all([
        jsonBody<TaskListItemResponse[]>(uuidRes),
        jsonBody<TaskListItemResponse[]>(numberRes),
      ])

      const getOutput = () => ({
        byUuid: responseSnapshot(
          uuidRes.status,
          normalizeTaskListItems(uuidBody),
        ),
        byNumber: responseSnapshot(
          numberRes.status,
          normalizeTaskListItems(numberBody),
        ),
      })

      expect(getOutput()).toEqual({
        byUuid: {
          status: 200,
          body: [
            expectedTaskListItem(child1, parent.number),
            expectedTaskListItem(child2, parent.number),
          ].toSorted((left, right) => left.title.localeCompare(right.title)),
        },
        byNumber: {
          status: 200,
          body: [
            expectedTaskListItem(child1, parent.number),
            expectedTaskListItem(child2, parent.number),
          ].toSorted((left, right) => left.title.localeCompare(right.title)),
        },
      })
    })

    it('returns no tasks when parentId is an unknown task number', async () => {
      const parent = await createTask('Parent')
      await createTask('Child', { parentId: parent.id })

      const res = await app.request(
        `/api/tasks?view=full&context=all&status=all&limit=unlimited&parentId=${String(parent.number + 100_000)}`,
      )

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<TaskListItemResponse[]>(res),
        ),
      ).toEqual({ status: 200, body: [] })
    })

    it('returns no tasks when parentId exceeds the task-number range', async () => {
      const parent = await createTask('Parent')
      await createTask('Child', { parentId: parent.id })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&parentId=2147483648',
      )

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<TaskListItemResponse[]>(res),
        ),
      ).toEqual({ status: 200, body: [] })
    })

    it('filters by templateId', async () => {
      const templateTask = await createRecurringTask('Recurring', {
        type: 'daily',
        interval: 1,
      })
      assertDefined(templateTask.templateId)
      await createTask('Plain')

      const res = await app.request(
        `/api/tasks?view=full&context=all&status=all&limit=unlimited&templateId=${templateTask.templateId}`,
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id)).toEqual([templateTask.id])
    })

    it('excludes tasks with a parent when parentId is "root"', async () => {
      const parent = await createTask('Parent')
      await createTask('Child', { parentId: parent.id })
      await createTask('Orphan')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&parentId=root',
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.title)).toEqual(['Parent', 'Orphan'])
    })

    it('returns tasks whose parent does not match the other filters as roots', async () => {
      const completedParent = await createTask('Completed parent')
      await setStatus(completedParent.id, 'completed')
      await createTask('Todo under completed parent', {
        parentId: completedParent.id,
      })
      const completedIntermediate = await createTask('Completed intermediate', {
        parentId: completedParent.id,
      })
      await setStatus(completedIntermediate.id, 'completed')
      await createTask('Todo under completed intermediate', {
        parentId: completedIntermediate.id,
      })

      const matchingParent = await createTask('Todo parent')
      await createTask('Todo under matching parent', {
        parentId: matchingParent.id,
      })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&parentId=root&q=is%3Atodo',
      )

      expect(
        responseSnapshot(
          res.status,
          (await jsonBody<TaskListItemResponse[]>(res))
            .map((task) => task.title)
            .toSorted(),
        ),
      ).toEqual({
        status: 200,
        body: [
          'Todo parent',
          'Todo under completed intermediate',
          'Todo under completed parent',
        ],
      })
    })

    it('filters by status', async () => {
      const taskA = await createTask('Task A')
      await createTask('Task B')

      await app.request(`/api/tasks/${taskA.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      })

      const res = await app.request(
        '/api/tasks?view=full&context=all&limit=unlimited&status=todo',
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].title).toBe('Task B')
    })

    it('includes each task labels in the response', async () => {
      await createLabel('urgent')
      await createLabel('bug')
      const taskA = await createTask('Task A', { labels: ['urgent', 'bug'] })
      const taskB = await createTask('Task B', { labels: ['urgent'] })
      const taskC = await createTask('Task C')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited',
      )
      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      const byId = new Map(body.map((t) => [t.id, t.labels.toSorted()]))
      const labelsByTask = [taskA, taskB, taskC].map((t) => byId.get(t.id))

      expect(labelsByTask).toEqual([['bug', 'urgent'], ['urgent'], []])
    })

    it('sorts by createdAt ascending by default', async () => {
      const taskA = await createTask('Task A')
      const taskB = await createTask('Task B')

      // `createdAt` defaults to Postgres's `now()`, which is frozen at this
      // test's transaction start (see setupTestDb), so both creates above
      // share the exact same timestamp and `ORDER BY created_at` has no real
      // tiebreaker, making its result an unspecified tie-break rather than a
      // genuine test of createdAt ordering. Force distinct `createdAt`
      // values directly so the assertion exercises the real sort key
      // deterministically.
      await db
        .update(tasks)
        .set({ createdAt: new Date('2020-01-01T00:00:00.000Z') })
        .where(eq(tasks.id, taskA.id))
      await db
        .update(tasks)
        .set({ createdAt: new Date('2020-01-02T00:00:00.000Z') })
        .where(eq(tasks.id, taskB.id))

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited',
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map(normalizeTask)).toEqual([
        {
          ...normalizeTask(withoutLinkSync(taskA)),
          hasUnresolvedWait: false,
          parentNumber: null,
          duplicateOfNumber: null,
          blockedByNumbers: [],
          blockedByGithubRefs: [],
          childCompletionCount: { completed: 0, total: 0 },
          checklistCompletionCount: { completed: 0, total: 0 },
        },
        {
          ...normalizeTask(withoutLinkSync(taskB)),
          hasUnresolvedWait: false,
          parentNumber: null,
          duplicateOfNumber: null,
          blockedByNumbers: [],
          blockedByGithubRefs: [],
          childCompletionCount: { completed: 0, total: 0 },
          checklistCompletionCount: { completed: 0, total: 0 },
        },
      ])
    })

    it('breaks createdAt ties by task number so limit/offset paging has no duplicates or gaps', async () => {
      const taskA = await createTask('Task A')
      const taskB = await createTask('Task B')
      const taskC = await createTask('Task C')

      // All three share one now()-derived createdAt (see setupTestDb), so
      // this exercises the tiebreaker itself rather than createdAt ordering.
      const page1 = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=2&offset=0',
      )
      const page2 = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=2&offset=2',
      )

      expect(page1.status).toBe(200)
      expect(page2.status).toBe(200)
      const ids1 = (await jsonBody<TaskListItemResponse[]>(page1)).map(
        (t) => t.id,
      )
      const ids2 = (await jsonBody<TaskListItemResponse[]>(page2)).map(
        (t) => t.id,
      )
      expect(ids1).toEqual([taskA.id, taskB.id])
      expect(ids2).toEqual([taskC.id])
    })

    it('sorts by updatedAt descending when sortBy=updated', async () => {
      const taskA = await createTask('Task A')
      const taskB = await createTask('Task B')
      const taskC = await createTask('Task C')

      // `createdAt`/`updatedAt` both default to Postgres's `now()`, which is
      // frozen at this test's transaction start (see setupTestDb), so all
      // three creates above share the exact same timestamp. Give each task a
      // distinct `updatedAt` via a PATCH under a fake clock (PATCH sets
      // `updatedAt: new Date()` in application code, unlike the DB-side
      // default) so `ORDER BY updated_at DESC` has no ties to break
      // arbitrarily — three distinct values also mean the resulting order
      // ([B, C, A]) can't coincide with plain creation order ([A, B, C]) or
      // its reverse.
      const patchWithFakeTime = async (
        task: { id: string; title: string },
        time: string,
      ) => {
        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(new Date(time))
        const res = await app.request(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: `${task.title} (updated)` }),
        })
        vi.useRealTimers()
        expect(res.status).toBe(200)
        return jsonBody<TaskResponse>(res)
      }

      const patchedTaskA = await patchWithFakeTime(
        taskA,
        '2030-01-01T00:00:00.000Z',
      )
      const patchedTaskC = await patchWithFakeTime(
        taskC,
        '2030-01-02T00:00:00.000Z',
      )
      const patchedTaskB = await patchWithFakeTime(
        taskB,
        '2030-01-03T00:00:00.000Z',
      )

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&sortBy=updated',
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map(normalizeTask)).toEqual([
        {
          ...normalizeTask(patchedTaskB),
          hasUnresolvedWait: false,
          parentNumber: null,
          duplicateOfNumber: null,
          blockedByNumbers: [],
          blockedByGithubRefs: [],
          childCompletionCount: { completed: 0, total: 0 },
          checklistCompletionCount: { completed: 0, total: 0 },
        },
        {
          ...normalizeTask(patchedTaskC),
          hasUnresolvedWait: false,
          parentNumber: null,
          duplicateOfNumber: null,
          blockedByNumbers: [],
          blockedByGithubRefs: [],
          childCompletionCount: { completed: 0, total: 0 },
          checklistCompletionCount: { completed: 0, total: 0 },
        },
        {
          ...normalizeTask(patchedTaskA),
          hasUnresolvedWait: false,
          parentNumber: null,
          duplicateOfNumber: null,
          blockedByNumbers: [],
          blockedByGithubRefs: [],
          childCompletionCount: { completed: 0, total: 0 },
          checklistCompletionCount: { completed: 0, total: 0 },
        },
      ])
    })
  })

  describe('GET /api/tasks with date filters', () => {
    it.each(
      ['dateFrom', 'dateTo', 'dueTo', 'candidatesOn'].flatMap((param) => [
        { param, value: '' },
        { param, value: '2026-02-31' },
      ]),
    )('returns 400 for $param "$value"', async ({ param, value }) => {
      const res = await app.request(
        `/api/tasks?view=full&status=all&context=all&limit=unlimited&${param}=${value}`,
      )

      expect(res.status).toBe(400)
    })

    it('matches inclusive date range overlaps and date-only tasks', async () => {
      const rangeSpansFilter = await createTask('Range spans filter', {
        startDate: '2026-03-10',
        dueDate: '2026-03-25',
      })
      const endsAtRangeStart = await createTask('Ends at range start', {
        startDate: '2026-03-14',
        dueDate: '2026-03-16',
      })
      const startsAtRangeEnd = await createTask('Starts at range end', {
        startDate: '2026-03-19',
        dueDate: '2026-03-22',
      })
      const dueDateInside = await createTask('Due date inside', {
        dueDate: '2026-03-18',
      })
      const startDateInside = await createTask('Start date inside', {
        startDate: '2026-03-17',
      })
      const reversedStartDateInside = await createTask(
        'Reversed start date inside',
        { startDate: '2026-03-18', dueDate: '2026-03-10' },
      )
      const reversedDueDateInside = await createTask(
        'Reversed due date inside',
        { startDate: '2026-03-22', dueDate: '2026-03-18' },
      )
      await createTask('Range before filter', {
        startDate: '2026-03-10',
        dueDate: '2026-03-15',
      })
      await createTask('Range after filter', {
        startDate: '2026-03-20',
        dueDate: '2026-03-25',
      })
      await createTask('Reversed range outside filter', {
        startDate: '2026-03-22',
        dueDate: '2026-03-10',
      })
      await createTask('No task dates')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&dateFrom=2026-03-16&dateTo=2026-03-19',
      )

      expect(
        (await jsonBody<TaskListItemResponse[]>(res))
          .map(({ id }) => id)
          .toSorted(),
      ).toEqual(
        [
          rangeSpansFilter.id,
          endsAtRangeStart.id,
          startsAtRangeEnd.id,
          dueDateInside.id,
          startDateInside.id,
          reversedStartDateInside.id,
          reversedDueDateInside.id,
        ].toSorted(),
      )
    })

    it('matches task date ranges that reach dateFrom', async () => {
      const rangeReachesBoundary = await createTask(
        'Range reaches lower bound',
        {
          startDate: '2026-03-10',
          dueDate: '2026-03-16',
        },
      )
      const rangeAfterBoundary = await createTask('Range after lower bound', {
        startDate: '2026-03-20',
        dueDate: '2026-03-25',
      })
      const startDateAfterBoundary = await createTask(
        'Start after lower bound',
        { startDate: '2026-03-16' },
      )
      await createTask('Range before lower bound', {
        startDate: '2026-03-10',
        dueDate: '2026-03-15',
      })
      await createTask('Due before lower bound', {
        dueDate: '2026-03-15',
      })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&dateFrom=2026-03-16',
      )

      expect(
        (await jsonBody<TaskListItemResponse[]>(res))
          .map(({ id }) => id)
          .toSorted(),
      ).toEqual(
        [
          rangeReachesBoundary.id,
          rangeAfterBoundary.id,
          startDateAfterBoundary.id,
        ].toSorted(),
      )
    })

    it('matches task date ranges that begin by dateTo', async () => {
      const rangeSpansBoundary = await createTask('Range spans upper bound', {
        startDate: '2026-03-10',
        dueDate: '2026-03-25',
      })
      const rangeBeforeBoundary = await createTask('Range before upper bound', {
        startDate: '2026-03-10',
        dueDate: '2026-03-19',
      })
      const startDateAtBoundary = await createTask('Start at upper bound', {
        startDate: '2026-03-19',
      })
      await createTask('Range after upper bound', {
        startDate: '2026-03-20',
        dueDate: '2026-03-25',
      })
      await createTask('Start after upper bound', {
        startDate: '2026-03-20',
      })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&dateTo=2026-03-19',
      )

      expect(
        (await jsonBody<TaskListItemResponse[]>(res))
          .map(({ id }) => id)
          .toSorted(),
      ).toEqual(
        [
          rangeSpansBoundary.id,
          rangeBeforeBoundary.id,
          startDateAtBoundary.id,
        ].toSorted(),
      )
    })

    it('includes tasks due on or before dueTo', async () => {
      const beforeBoundary = await createTask('Due before boundary', {
        dueDate: '2026-03-17',
      })
      const onBoundary = await createTask('Due on boundary', {
        dueDate: '2026-03-18',
      })
      await createTask('Due after boundary', { dueDate: '2026-03-19' })
      await createTask('No due date')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&dueTo=2026-03-18',
      )

      expect(
        (await jsonBody<TaskListItemResponse[]>(res))
          .map(({ id }) => id)
          .toSorted(),
      ).toEqual([beforeBoundary.id, onBoundary.id].toSorted())
    })

    it('filters candidates across queue periods and later days in the week', async () => {
      const dueCandidate = await createTask('Due candidate', {
        dueDate: '2026-03-17',
      })
      const startCandidate = await createTask('Start candidate', {
        startDate: '2026-03-18',
      })
      const activeCandidate = await createTask('Active candidate', {
        priority: 0,
      })
      const priorityCandidate = await createTask('Priority candidate', {
        startDate: '2026-03-19',
        priority: 0,
      })
      const dueOnCandidateDate = await createTask('Due on candidate date', {
        dueDate: '2026-03-18',
      })
      const completedCandidate = await createTask('Completed candidate', {
        dueDate: '2026-03-16',
      })
      await setStatus(completedCandidate.id, 'completed')

      const dayQueued = await createTask('Day queued', {
        dueDate: '2026-03-17',
      })
      const laterDayQueued = await createTask('Later day queued', {
        dueDate: '2026-03-17',
      })
      const weekQueued = await createTask('Week queued', {
        dueDate: '2026-03-17',
      })
      const monthQueued = await createTask('Month queued', {
        dueDate: '2026-03-17',
      })
      const staticQueued = await createTask('Static queued', {
        dueDate: '2026-03-17',
      })
      const otherWeekQueued = await createTask('Other week queued', {
        dueDate: '2026-03-17',
      })
      await createTask('Not a candidate', {
        startDate: '2026-03-19',
        dueDate: '2026-03-20',
        priority: -1,
      })

      const queues = await db.select().from(taskQueues)
      const dayQueue = firstOrThrow(queues.filter(({ key }) => key === 'day'))
      const weekQueue = firstOrThrow(queues.filter(({ key }) => key === 'week'))
      const monthQueue = firstOrThrow(
        await db
          .insert(taskQueues)
          .values({ key: 'monthly-test', name: 'Monthly', periodUnit: 'month' })
          .returning(),
      )
      const staticQueue = firstOrThrow(
        await db
          .insert(taskQueues)
          .values({ key: 'static-test', name: 'Static', periodUnit: null })
          .returning(),
      )
      await db.insert(taskQueueItems).values([
        {
          queueId: dayQueue.id,
          periodStart: '2026-03-18',
          taskId: dayQueued.id,
        },
        {
          queueId: dayQueue.id,
          periodStart: '2026-03-19',
          taskId: laterDayQueued.id,
        },
        {
          queueId: weekQueue.id,
          periodStart: '2026-03-16',
          taskId: weekQueued.id,
        },
        {
          queueId: monthQueue.id,
          periodStart: '2026-03-01',
          taskId: monthQueued.id,
        },
        {
          queueId: staticQueue.id,
          periodStart: null,
          taskId: staticQueued.id,
        },
        {
          queueId: weekQueue.id,
          periodStart: '2026-03-09',
          taskId: otherWeekQueued.id,
        },
      ])

      const [allRes, todoRes] = await Promise.all([
        app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited&candidatesOn=2026-03-18',
        ),
        app.request(
          '/api/tasks?view=full&context=all&status=todo&limit=unlimited&candidatesOn=2026-03-18',
        ),
      ])
      const [allTasks, todoTasks] = await Promise.all([
        jsonBody<TaskListItemResponse[]>(allRes),
        jsonBody<TaskListItemResponse[]>(todoRes),
      ])

      const actualOutput = `${allTasks
        .map(({ id }) => id)
        .toSorted()
        .join('\n')}\n---\n${todoTasks
        .map(({ id }) => id)
        .toSorted()
        .join('\n')}`
      const expectedOutput = `${[
        dueCandidate.id,
        startCandidate.id,
        activeCandidate.id,
        priorityCandidate.id,
        dueOnCandidateDate.id,
        completedCandidate.id,
        otherWeekQueued.id,
      ]
        .toSorted()
        .join('\n')}\n---\n${[
        dueCandidate.id,
        startCandidate.id,
        activeCandidate.id,
        priorityCandidate.id,
        dueOnCandidateDate.id,
        otherWeekQueued.id,
      ]
        .toSorted()
        .join('\n')}`

      expect(actualOutput).toBe(expectedOutput)
    })
  })

  describe('GET /api/tasks with extended predicates', () => {
    async function createProjectFieldSearchFixture() {
      const reviewProject = await createProject('Review workflow')
      const orbitProject = await createProject('Orbit workflow')
      const emptyProject = await createProject('Unconfigured workflow')

      async function createField(
        projectId: string,
        name: string,
        options: string[],
      ) {
        const response = await app.request(
          `/api/projects/${projectId}/fields`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, options }),
          },
        )
        return jsonBody<{
          id: string
          options: Array<{ id: string; name: string }>
        }>(response)
      }

      async function createProjectTask(
        projectId: string,
        title: string,
        fieldValues?: Record<string, string>,
      ) {
        const response = await app.request('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            projectId,
            ...(fieldValues == null ? {} : { fieldValues }),
          }),
        })
        return jsonBody<TaskResponse>(response)
      }

      const reviewField = await createField(reviewProject.id, 'Review stage', [
        'Draft',
        'Approved',
      ])
      const orbitField = await createField(orbitProject.id, 'Review stage', [
        'Draft',
        'Approved',
      ])
      const modeField = await createField(reviewProject.id, 'Orbit mode', [
        'Quiet',
        'Active',
      ])
      const draftOption = reviewField.options.find(
        ({ name }) => name === 'Draft',
      )
      const approvedOption = reviewField.options.find(
        ({ name }) => name === 'Approved',
      )
      const quietOption = modeField.options.find(({ name }) => name === 'Quiet')
      const activeOption = modeField.options.find(
        ({ name }) => name === 'Active',
      )
      const orbitDraftOption = orbitField.options.find(
        ({ name }) => name === 'Draft',
      )
      if (
        draftOption == null ||
        approvedOption == null ||
        quietOption == null ||
        activeOption == null ||
        orbitDraftOption == null
      ) {
        throw new Error('Test field options were not created')
      }

      const draftQuiet = await createProjectTask(
        reviewProject.id,
        'Draft with quiet mode',
        {
          [reviewField.id]: draftOption.id,
          [modeField.id]: quietOption.id,
        },
      )
      const draftActive = await createProjectTask(
        reviewProject.id,
        'Draft with active mode',
        {
          [reviewField.id]: draftOption.id,
          [modeField.id]: activeOption.id,
        },
      )
      await createProjectTask(reviewProject.id, 'Approved with quiet mode', {
        [reviewField.id]: approvedOption.id,
        [modeField.id]: quietOption.id,
      })
      const reviewUnset = await createProjectTask(
        reviewProject.id,
        'Review value unset',
      )
      const orbitDraft = await createProjectTask(
        orbitProject.id,
        'Orbit project draft',
        { [orbitField.id]: orbitDraftOption.id },
      )
      const orbitUnset = await createProjectTask(
        orbitProject.id,
        'Orbit project unset',
      )
      await createProjectTask(emptyProject.id, 'No matching field exists')

      return {
        draftIds: [draftActive.id, draftQuiet.id, orbitDraft.id],
        unsetIds: [orbitUnset.id, reviewUnset.id],
        draftQuietId: draftQuiet.id,
        async query(query: string) {
          const response = await app.request(
            '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
              encodeURIComponent(query),
          )
          const body = await jsonBody<TaskListItemResponse[]>(response)
          return {
            status: response.status,
            ids: body.map(({ id }) => id).toSorted(),
          }
        },
      }
    }

    it('filters by free text via q', async () => {
      await createTask('Deploy to production')
      await createTask('Buy groceries')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('deploy'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].title).toBe('Deploy to production')
    })

    it('matches a task whose title contains all words regardless of order', async () => {
      const task = await createTask('foo と bar を統合する')
      await createTask('Unrelated task')

      // Query words are in the opposite order from how they appear in the
      // title, so this exercises order-independence rather than
      // coincidentally passing under an order-dependent match too.
      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('bar foo'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id)).toEqual([task.id])
    })

    it('matches a task when each word is found in a different field', async () => {
      const task = await createTask('overflow handling', {
        description: 'needs suppression tuning',
      })
      await createTask('overflow only')
      await createTask('suppression only')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('overflow suppression'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id)).toEqual([task.id])
    })

    it('matches a word found only in a page instead of title/description', async () => {
      const task = await createTask('overflow handling')
      await createPage(task.id, 'Notes', 'needs suppression tuning')
      await createTask('overflow only')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('overflow suppression'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id)).toEqual([task.id])
    })

    it('does not match a task containing only one of the words', async () => {
      await createTask('overflow only')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('overflow suppression'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toEqual([])
    })

    it('matches by substring for whitespace-less Japanese text', async () => {
      const task = await createTask('デプロイ手順を確認する')
      await createTask('Unrelated task')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('デプロイ手順'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id)).toEqual([task.id])
    })

    it('ignores words in q past the per-query word cap', async () => {
      const words = Array.from({ length: 20 }, (_, i) => `keyword${String(i)}`)
      const task = await createTask(words.join(' '))

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent([...words, 'excess'].join(' ')),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id)).toEqual([task.id])
    })

    it('matches a full task number via q', async () => {
      const task = await createTask('Some unrelated title')
      await createTask('Another task')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent(String(task.number)),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].id).toBe(task.id)
    })

    it('matches a task number prefix via q', async () => {
      // Force a 2+ digit number so `prefix` below is genuinely shorter than
      // the full number - this guards against regressing from a
      // LIKE-based prefix match to an exact-match comparison.
      let task: Awaited<ReturnType<typeof createTask>>
      do {
        task = await createTask('Some unrelated title')
      } while (task.number < 10)

      const prefix = String(task.number).slice(0, -1)
      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent(prefix),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].id).toBe(task.id)
    })

    it('matches a hash-prefixed task number via q', async () => {
      const task = await createTask('Some unrelated title')
      await createTask('Another task')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent(`#${String(task.number)}`),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].id).toBe(task.id)
    })

    it('lets a parsed q prefix win over the explicit status param', async () => {
      await createTask('Todo task')
      const completedTask = await createTask('Completed task')
      await setStatus(completedTask.id, 'completed')

      const res = await app.request(
        '/api/tasks?view=full&context=all&limit=unlimited&status=todo&q=' +
          encodeURIComponent('is:completed'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].id).toBe(completedTask.id)
    })

    it('filters by label', async () => {
      await createLabel('urgent')
      const labeledTask = await createTask('Labeled', { labels: ['urgent'] })
      await createTask('Unlabeled')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&label=urgent',
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].id).toBe(labeledTask.id)
    })

    it('label filter matches descendant labels but not siblings with a shared string prefix', async () => {
      const exactMatch = await createTask('Exact match', { labels: ['dev'] })
      const descendantMatch = await createTask('Descendant match', {
        labels: ['dev/tq'],
      })
      await createTask('Unrelated prefix', { labels: ['development'] })
      await createTask('Unlabeled')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&label=dev',
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id).toSorted()).toEqual(
        [exactMatch.id, descendantMatch.id].toSorted(),
      )
    })

    it('matches field values by project-specific field and option names', async () => {
      const fixture = await createProjectFieldSearchFixture()

      expect(await fixture.query('field:"Review stage=Draft"')).toEqual({
        status: 200,
        ids: fixture.draftIds.toSorted(),
      })
    })

    it('matches unset values only where the project has that field', async () => {
      const fixture = await createProjectFieldSearchFixture()

      expect(await fixture.query('field:"Review stage="')).toEqual({
        status: 200,
        ids: fixture.unsetIds.toSorted(),
      })
    })

    it('combines different project field filters with AND', async () => {
      const fixture = await createProjectFieldSearchFixture()

      expect(
        await fixture.query(
          'field:"Review stage=Draft" field:"Orbit mode=Quiet"',
        ),
      ).toEqual({ status: 200, ids: [fixture.draftQuietId] })
    })

    it('uses the last filter for a repeated project field name', async () => {
      const fixture = await createProjectFieldSearchFixture()

      expect(
        await fixture.query(
          'field:"Review stage=Approved" field:"Review stage=Draft"',
        ),
      ).toEqual({
        status: 200,
        ids: fixture.draftIds.toSorted(),
      })
    })

    it('filters by hasDue', async () => {
      await createTask('With due date', { dueDate: '2026-03-25' })
      const withoutDue = await createTask('Without due date')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&hasDue=false',
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].id).toBe(withoutDue.id)
    })

    it('filters by context: prefix in q parameter', async () => {
      await createTask('Work task', { context: 'work' })
      await createTask('Personal task')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('context:work'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].title).toBe('Work task')
    })

    it('filters by priority: prefix in q parameter', async () => {
      const someday = await createTask('Someday task', { priority: -1 })
      await createTask('Active task')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('priority:-1'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(normalizeTaskListItems(body)).toEqual([
        expectedTaskListItem(someday, null),
      ])
    })

    it('treats unknown property tokens as free text in q parameter', async () => {
      await createTask('Active task')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('retired:active'),
      )
      const body = await jsonBody<TaskListItemResponse[]>(res)

      expect(
        responseSnapshot(res.status, normalizeTaskListItems(body)),
      ).toEqual({ status: 200, body: [] })
    })

    it('filters tasks by priority query parameter', async () => {
      const inbox = await createTask('Inbox task')
      const priorityTwo = await createTask('Priority two task', {
        priority: 2,
      })
      const response = await Promise.all([
        app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited&priority=none',
        ),
        app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited&priority=2',
        ),
      ])
      const bodies = await Promise.all(
        response.map((item) => jsonBody<TaskListItemResponse[]>(item)),
      )

      expect(
        response.map((item, index) =>
          responseSnapshot(
            item.status,
            normalizeTaskListItems(bodies[index] ?? []),
          ),
        ),
      ).toEqual([
        responseSnapshot(200, [expectedTaskListItem(inbox, null)]),
        responseSnapshot(200, [expectedTaskListItem(priorityTwo, null)]),
      ])
    })

    it('filters by reason:not_planned in q parameter', async () => {
      const notPlanned = await createTask('Not planned task')
      await app.request(`/api/tasks/${notPlanned.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statusReason: 'not_planned' }),
      })
      const duplicate = await createTask('Duplicate task')
      await app.request(`/api/tasks/${duplicate.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statusReason: 'duplicate' }),
      })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('reason:not_planned'),
      )
      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].title).toBe('Not planned task')
    })

    it('filters by reason:duplicate in q parameter', async () => {
      const notPlanned = await createTask('Not planned task')
      await app.request(`/api/tasks/${notPlanned.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statusReason: 'not_planned' }),
      })
      const duplicate = await createTask('Duplicate task')
      await app.request(`/api/tasks/${duplicate.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ statusReason: 'duplicate' }),
      })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('reason:duplicate'),
      )
      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].title).toBe('Duplicate task')
    })

    it('filters by has:pages prefix in q parameter', async () => {
      const task = await createTask('Has pages')
      await createTask('No pages')
      await createPage(task.id, 'Page', 'content')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('has:pages'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].title).toBe('Has pages')
    })

    it('filters by has:comments prefix in q parameter', async () => {
      const task = await createTask('Has comments')
      await createTask('No comments')
      await createComment(task.id, 'A comment')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('has:comments'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].title).toBe('Has comments')
    })

    it('excludes a task with an incomplete child from has:no-children', async () => {
      const parent = await createTask('Has incomplete child')
      await createTask('Child', { parentId: parent.id })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('has:no-children'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.title)).toEqual(['Child'])
    })

    it('includes a task whose only children are completed in has:no-children', async () => {
      const parent = await createTask('Has only completed children')
      const child = await createTask('Completed child', {
        parentId: parent.id,
      })
      await setStatus(child.id, 'completed')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('has:no-children'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.title)).toEqual([
        'Has only completed children',
        'Completed child',
      ])
    })

    it('returns only the task with an unresolved blocker for has:blockers', async () => {
      const blocker = await createTask('Blocker')
      const task = await createTask('Blocked')
      await setBlockedBy(task.id, [blocker.id])

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('has:blockers'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.title)).toEqual(['Blocked'])
    })

    it('excludes a task with an unresolved blocker from has:no-blockers', async () => {
      const blocker = await createTask('Blocker')
      const task = await createTask('Blocked')
      await setBlockedBy(task.id, [blocker.id])

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('has:no-blockers'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.title)).toEqual(['Blocker'])
    })

    it('includes a task whose only blocker is completed in has:no-blockers', async () => {
      const blocker = await createTask('Completed blocker')
      const task = await createTask('Blocked by completed')
      await setBlockedBy(task.id, [blocker.id])
      await setStatus(blocker.id, 'completed')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('has:no-blockers'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.title)).toEqual([
        'Completed blocker',
        'Blocked by completed',
      ])
    })

    it('does not treat a duplicate_of relation as a blocker for has:blockers', async () => {
      const original = await createTask('Original')
      const dup = await createTask('Duplicate')
      await app.request(`/api/tasks/${dup.id}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          statusReason: 'duplicate',
          duplicateOfTaskId: original.id,
        }),
      })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('has:blockers'),
      )

      expect(res.status).toBe(200)
      expect(await jsonBody<TaskListItemResponse[]>(res)).toEqual([])
    })

    it('filters by parent: prefix in q parameter', async () => {
      const parent = await createTask('Parent')
      const child = await createTask('Child', { parentId: parent.id })
      await createTask('Orphan')

      const [uuidRes, numberRes] = await Promise.all([
        app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
            encodeURIComponent(`parent:${parent.id}`),
        ),
        app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
            encodeURIComponent(`parent:${String(parent.number)}`),
        ),
      ])
      const [uuidBody, numberBody] = await Promise.all([
        jsonBody<TaskListItemResponse[]>(uuidRes),
        jsonBody<TaskListItemResponse[]>(numberRes),
      ])

      const getOutput = () => ({
        byUuid: responseSnapshot(
          uuidRes.status,
          normalizeTaskListItems(uuidBody),
        ),
        byNumber: responseSnapshot(
          numberRes.status,
          normalizeTaskListItems(numberBody),
        ),
      })

      expect(getOutput()).toEqual({
        byUuid: {
          status: 200,
          body: [expectedTaskListItem(child, parent.number)],
        },
        byNumber: {
          status: 200,
          body: [expectedTaskListItem(child, parent.number)],
        },
      })
    })

    it('returns no tasks when parent: contains an unknown task number', async () => {
      const parent = await createTask('Parent')
      await createTask('Child', { parentId: parent.id })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent(`parent:${String(parent.number + 100_000)}`),
      )

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<TaskListItemResponse[]>(res),
        ),
      ).toEqual({ status: 200, body: [] })
    })

    it('returns no tasks when parent: exceeds the task-number range', async () => {
      const parent = await createTask('Parent')
      await createTask('Child', { parentId: parent.id })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('parent:2147483648'),
      )

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<TaskListItemResponse[]>(res),
        ),
      ).toEqual({ status: 200, body: [] })
    })

    it('filters by parent:root prefix in q parameter', async () => {
      const parent = await createTask('Parent')
      await createTask('Child', { parentId: parent.id })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('parent:root'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.title)).toEqual(['Parent'])
    })

    it('filters by project: prefix in q parameter using the project id', async () => {
      const project = await createProject('My project')
      const task = await createTask('Task in project')
      await setProjectId(task.id, project.id)
      await createTask('Task without project')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent(`project:${project.id}`),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id)).toEqual([task.id])
    })

    it('filters by project: prefix in q parameter using the project title', async () => {
      const project = await createProject('My project')
      const task = await createTask('Task in project')
      await setProjectId(task.id, project.id)
      await createTask('Task without project')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
          encodeURIComponent('project:"My project"'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id)).toEqual([task.id])
    })

    it('prefers the explicit projectId param over a conflicting project: token in q', async () => {
      const projectA = await createProject('Project A')
      const projectB = await createProject('Project B')
      const taskInA = await createTask('Task in A')
      await setProjectId(taskInA.id, projectA.id)
      const taskInB = await createTask('Task in B')
      await setProjectId(taskInB.id, projectB.id)

      const res = await app.request(
        `/api/tasks?view=full&context=all&status=all&limit=unlimited&projectId=${projectA.id}&q=` +
          encodeURIComponent('project:"Project B"'),
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id)).toEqual([taskInA.id])
    })

    it('returns tasks belonging to the project', async () => {
      const project = await createProject('My project')
      const task = await createTask('Task in project')
      await setProjectId(task.id, project.id)
      await createTask('Task without project')

      const res = await app.request(
        `/api/tasks?view=full&context=all&status=all&limit=unlimited&projectId=${project.id}`,
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].id).toBe(task.id)
    })

    it('treats a task as a root when its parent is outside the project', async () => {
      const project = await createProject('My project')
      const outsideParent = await createTask('Parent outside project')
      const childInProject = await createTask('Child in project', {
        parentId: outsideParent.id,
      })
      await setProjectId(childInProject.id, project.id)
      const realRoot = await createTask('Real root in project')
      await setProjectId(realRoot.id, project.id)

      const res = await app.request(
        `/api/tasks?view=full&context=all&status=all&limit=unlimited&projectId=${project.id}&parentId=root`,
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id).toSorted()).toEqual(
        [childInProject.id, realRoot.id].toSorted(),
      )
    })

    it('excludes a task from root when its parent is in the same project', async () => {
      const project = await createProject('My project')
      const parent = await createTask('Parent in project')
      await setProjectId(parent.id, project.id)
      const child = await createTask('Child in project', {
        parentId: parent.id,
      })
      await setProjectId(child.id, project.id)

      const res = await app.request(
        `/api/tasks?view=full&context=all&status=all&limit=unlimited&projectId=${project.id}&parentId=root`,
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body.map((t) => t.id)).toEqual([parent.id])
    })

    it('includes each task labels in the response', async () => {
      await createLabel('urgent')
      const project = await createProject('My project')
      const task = await createTask('Labeled task', { labels: ['urgent'] })
      await setProjectId(task.id, project.id)

      const res = await app.request(
        `/api/tasks?view=full&context=all&status=all&limit=unlimited&projectId=${project.id}`,
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
      assertDefined(body[0])
      expect(body[0].labels).toEqual(['urgent'])
    })

    it('filters descendants of a task via descendantOf, excluding the root itself', async () => {
      const root = await createTask('Root')
      const child = await createTask('Child', { parentId: root.id })
      const grandchild = await createTask('Grandchild', { parentId: child.id })
      await createTask('Unrelated')

      const [uuidRes, numberRes] = await Promise.all([
        app.request(
          `/api/tasks?view=full&context=all&status=all&limit=unlimited&descendantOf=${root.id}`,
        ),
        app.request(
          `/api/tasks?view=full&context=all&status=all&limit=unlimited&descendantOf=${String(root.number)}`,
        ),
      ])
      const [uuidBody, numberBody] = await Promise.all([
        jsonBody<TaskListItemResponse[]>(uuidRes),
        jsonBody<TaskListItemResponse[]>(numberRes),
      ])

      const getOutput = () => ({
        byUuid: responseSnapshot(
          uuidRes.status,
          normalizeTaskListItems(uuidBody),
        ),
        byNumber: responseSnapshot(
          numberRes.status,
          normalizeTaskListItems(numberBody),
        ),
      })

      expect(getOutput()).toEqual({
        byUuid: {
          status: 200,
          body: [
            expectedTaskListItem(child, root.number, {
              completed: 0,
              total: 1,
            }),
            expectedTaskListItem(grandchild, child.number),
          ].toSorted((left, right) => left.title.localeCompare(right.title)),
        },
        byNumber: {
          status: 200,
          body: [
            expectedTaskListItem(child, root.number, {
              completed: 0,
              total: 1,
            }),
            expectedTaskListItem(grandchild, child.number),
          ].toSorted((left, right) => left.title.localeCompare(right.title)),
        },
      })
    })

    it('returns no tasks when descendantOf is an unknown task number', async () => {
      const root = await createTask('Root')
      await createTask('Child', { parentId: root.id })

      const res = await app.request(
        `/api/tasks?view=full&context=all&status=all&limit=unlimited&descendantOf=${String(root.number + 100_000)}`,
      )

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<TaskListItemResponse[]>(res),
        ),
      ).toEqual({ status: 200, body: [] })
    })

    it('returns no tasks when descendantOf exceeds the task-number range', async () => {
      const root = await createTask('Root')
      await createTask('Child', { parentId: root.id })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&descendantOf=2147483648',
      )

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<TaskListItemResponse[]>(res),
        ),
      ).toEqual({ status: 200, body: [] })
    })

    it('filters by mixed task identifiers and includes their ancestors', async () => {
      const root = await createTask('Root')
      const selectedByNumber = await createTask('Selected by number', {
        parentId: root.id,
        dueDate: '2026-09-30',
      })
      const selectedById = await createTask('Selected by ID', {
        parentId: root.id,
      })
      const completed = await createTask('Completed selection', {
        parentId: root.id,
      })
      await setStatus(completed.id, 'completed')
      await createTask('Unselected')

      const ids = [selectedByNumber.number, selectedById.id, completed.id]
      const res = await app.request(
        `/api/tasks?view=full&ids=${ids.join(',')}&status=todo&context=all&limit=unlimited&includeAncestors=true`,
      )
      const body =
        await jsonBody<
          Array<TaskListItemResponse & { ancestorOnly?: boolean }>
        >(res)

      expect(
        responseSnapshot(
          res.status,
          body
            .map(normalizeTaskListItem)
            .toSorted((left, right) => left.title.localeCompare(right.title)),
        ),
      ).toEqual({
        status: 200,
        body: [
          normalizeTaskListItem({
            ...toListItemResponse(root, {
              childCompletionCount: { completed: 1, total: 3 },
            }),
            ancestorOnly: true,
          }),
          normalizeTaskListItem({
            ...toListItemResponse(selectedById),
            parentNumber: root.number,
          }),
          normalizeTaskListItem({
            ...toListItemResponse(selectedByNumber),
            parentNumber: root.number,
          }),
        ].toSorted((left, right) => left.title.localeCompare(right.title)),
      })
    })

    it('returns an empty list when no requested task identifier exists', async () => {
      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&ids=00000000-0000-4000-8000-000000000001',
      )

      expect(
        responseSnapshot(
          res.status,
          await jsonBody<TaskListItemResponse[]>(res),
        ),
      ).toEqual({ status: 200, body: [] })
    })

    it('rejects an invalid includeAncestors value', async () => {
      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&includeAncestors=typo',
      )

      expect(res.status).toBe(400)
    })

    it('limits the returned tasks', async () => {
      await createTask('Task 1')
      await createTask('Task 2')
      await createTask('Task 3')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=1',
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      expect(body).toHaveLength(1)
    })

    it('combines descendantOf, includeAncestors, a status filter, and limit', async () => {
      const root = await createTask('Root')
      const child = await createTask('Child', { parentId: root.id })
      const grandchild1 = await createTask('Grandchild 1', {
        parentId: child.id,
      })
      const grandchild2 = await createTask('Grandchild 2', {
        parentId: child.id,
      })
      await setStatus(child.id, 'completed')

      // `createdAt` is frozen to the transaction start (see setupTestDb), so
      // both grandchildren would otherwise tie on the default sort key and
      // make which one `limit=1` keeps nondeterministic.
      await db
        .update(tasks)
        .set({ createdAt: new Date('2020-01-01T00:00:00.000Z') })
        .where(eq(tasks.id, grandchild1.id))
      await db
        .update(tasks)
        .set({ createdAt: new Date('2020-01-02T00:00:00.000Z') })
        .where(eq(tasks.id, grandchild2.id))

      const res = await app.request(
        `/api/tasks?view=full&context=all&descendantOf=${root.id}&status=todo&includeAncestors=true&limit=1`,
      )

      expect(res.status).toBe(200)
      const body =
        await jsonBody<
          Array<TaskListItemResponse & { ancestorOnly?: boolean }>
        >(res)

      // limit constrains only the predicate-matching set (grandchild1, the
      // earlier-created of the two todo grandchildren); its full ancestor
      // chain (child, root) is added on top, flagged ancestorOnly, and not
      // counted against the limit. grandchild2 never appears.
      expect(
        body.map((t) => [t.id, t.ancestorOnly ?? false]).toSorted(),
      ).toEqual(
        [
          [grandchild1.id, false],
          [child.id, true],
          [root.id, true],
        ].toSorted(),
      )
    })

    it('always computes childCompletionCount over all children regardless of the active filter', async () => {
      const parent = await createTask('Parent')
      await createTask('Child 1', { parentId: parent.id })
      const child2 = await createTask('Child 2', { parentId: parent.id })
      await setStatus(child2.id, 'completed')

      const res = await app.request(
        '/api/tasks?view=full&context=all&limit=unlimited&status=todo',
      )

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskListItemResponse[]>(res)
      const parentBody = body.find((t) => t.id === parent.id)
      assertDefined(parentBody)
      expect(parentBody.childCompletionCount).toEqual({
        completed: 1,
        total: 2,
      })
    })

    it('sorts by due date ascending when sortBy=due', async () => {
      const taskWithoutDueFirst = await createTask('No due date first')
      const taskA = await createTask('Task A', { dueDate: '2026-03-25' })
      const taskB = await createTask('Task B', { dueDate: '2026-03-20' })
      const taskC = await createTask('Task C', { dueDate: '2026-03-22' })
      const taskWithoutDueSecond = await createTask('No due date second')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&sortBy=due',
      )
      const ascendingRes = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&sortBy=due&order=asc',
      )

      const body = await jsonBody<TaskListItemResponse[]>(res)
      const ascendingBody = await jsonBody<TaskListItemResponse[]>(ascendingRes)
      expect(
        dueOrderResponsesSnapshot(
          res.status,
          body,
          ascendingRes.status,
          ascendingBody,
        ),
      ).toEqual([
        {
          status: 200,
          body: [
            taskB.id,
            taskC.id,
            taskA.id,
            taskWithoutDueFirst.id,
            taskWithoutDueSecond.id,
          ],
        },
        {
          status: 200,
          body: [
            taskB.id,
            taskC.id,
            taskA.id,
            taskWithoutDueFirst.id,
            taskWithoutDueSecond.id,
          ],
        },
      ])
    })

    it('sorts by due date descending with tasks without a due date last', async () => {
      const taskWithoutDueFirst = await createTask('No due date first')
      const taskA = await createTask('Task A', { dueDate: '2026-03-25' })
      const taskB = await createTask('Task B', { dueDate: '2026-03-20' })
      const taskC = await createTask('Task C', { dueDate: '2026-03-22' })
      const taskWithoutDueSecond = await createTask('No due date second')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&sortBy=due&order=desc',
      )
      const body = await jsonBody<TaskListItemResponse[]>(res)

      expect(dueOrderResponseSnapshot(res.status, body)).toEqual({
        status: 200,
        body: [
          taskA.id,
          taskC.id,
          taskB.id,
          taskWithoutDueFirst.id,
          taskWithoutDueSecond.id,
        ],
      })
    })

    it('honors explicit order when includeMatch prioritizes title matches', async () => {
      const titleOnlyMatch = await createTask('signal report')
      const descriptionOnlyMatch = await createTask('newer report', {
        description: 'signal in the description',
      })
      await db
        .update(tasks)
        .set({ createdAt: new Date('2025-01-01T00:00:00.000Z') })
        .where(eq(tasks.id, titleOnlyMatch.id))
      await db
        .update(tasks)
        .set({ createdAt: new Date('2026-01-01T00:00:00.000Z') })
        .where(eq(tasks.id, descriptionOnlyMatch.id))

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited&includeMatch=true&order=desc&q=signal',
      )
      const body = await jsonBody<TaskListItemResponse[]>(res)

      expect(
        responseSnapshot(
          res.status,
          body.map((task) => task.id),
        ),
      ).toEqual({
        status: 200,
        body: [descriptionOnlyMatch.id, titleOnlyMatch.id],
      })
    })
  })

  describe('GET /api/tasks/:id', () => {
    it('returns all related task rows', async () => {
      const fixture = await createTaskWithAllRelations()

      const res = await app.request(`/api/tasks/${fixture.task.id}`)
      const body = await jsonBody<TaskResponse>(res)
      const actual = relatedTaskResponseSnapshot(res.status, body)
      const expected = relatedTaskResponseSnapshot(
        200,
        expectedTaskWithAllRelations(fixture),
      )

      expect(actual).toEqual(expected)
    })

    it('hydrates related task rows with fewer database queries', async () => {
      const { task, duplicateTarget, incomingTask } =
        await createTaskWithAllRelations()

      const { queries } = await captureDbQueries(async () =>
        app.request(`/api/tasks/${task.id}`),
      )
      const relatedTaskIds = new Set([duplicateTarget.id, incomingTask.id])
      const relatedTaskHydrationQueryCount =
        queries.filter(({ parameters }) =>
          parameters.some(
            (parameter) =>
              typeof parameter === 'string' && relatedTaskIds.has(parameter),
          ),
        ).length - 1
      const actual = relatedTaskQueryCountSnapshot(
        relatedTaskHydrationQueryCount,
      )
      const expected = relatedTaskQueryCountSnapshot(9)

      expect(actual).toEqual(expected)
    })

    it('does not query duplicate relations for a non-duplicate task', async () => {
      const task = await createTask('Open task')

      const { queries } = await captureDbQueries(async () =>
        app.request(`/api/tasks/${task.id}`),
      )

      expect(
        queries.filter(
          ({ query, parameters }) =>
            query.includes('"task_relations"') &&
            parameters.includes(task.id) &&
            parameters.includes('duplicate_of'),
        ),
      ).toEqual([])
    })

    it('returns a task by ID', async () => {
      const created = await createTask('My task')

      const res = await app.request(`/api/tasks/${created.id}`)

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.title).toBe('My task')
      expect(body.childCompletionCount).toEqual({ completed: 0, total: 0 })
    })

    it('returns the parent title for a child task', async () => {
      const parent = await createTask('Parent task')
      const child = await createTask('Child task', { parentId: parent.id })

      const res = await app.request(`/api/tasks/${child.id}`)
      const body = await jsonBody<TaskResponse>(res)

      expect(responseSnapshot(res.status, body)).toEqual({
        status: 200,
        body: {
          ...withoutLinkSync(child),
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
          parentNumber: parent.number,
          parentTitle: parent.title,
          duplicateOfNumber: null,
          duplicateOfTask: null,
          githubBlockers: [],
          blockedByGithubRefs: [],
          blockedBy: [],
          blocking: [],
        },
      })
    })

    it('returns empty labels array when task has no labels', async () => {
      const created = await createTask('No labels')

      const res = await app.request(`/api/tasks/${created.id}`)

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body).toEqual({
        ...withoutLinkSync(created),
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

    it('includes labels for a task with labels', async () => {
      await createLabel('bug')
      await createLabel('urgent')
      const created = await createTask('Labeled', {
        labels: ['bug', 'urgent'],
      })

      const res = await app.request(`/api/tasks/${created.id}`)

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      body.labels.sort()
      expect(body).toEqual({
        ...withoutLinkSync(created),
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
        labels: ['bug', 'urgent'],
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

    it('returns 404 for non-existent ID', async () => {
      const res = await app.request(`/api/tasks/${TEST_UUID}`)

      expect(res.status).toBe(404)
    })

    it('includes labels in the response', async () => {
      await createLabel('urgent')
      await createLabel('bug')
      const created = await createTask('Labeled task', {
        labels: ['urgent', 'bug'],
      })

      const res = await app.request(`/api/tasks/${created.id}`)

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.labels.toSorted()).toEqual(['bug', 'urgent'])
    })

    it('accepts the task number in place of the UUID', async () => {
      const created = await createTask('Numbered task')

      const res = await app.request(`/api/tasks/${String(created.number)}`)

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.id).toBe(created.id)
    })

    it('returns 404 for a non-existent number', async () => {
      const res = await app.request('/api/tasks/999999999')

      expect(res.status).toBe(404)
    })

    it('returns 404 for a number beyond the int4 range', async () => {
      const res = await app.request('/api/tasks/99999999999')

      expect(res.status).toBe(404)
    })

    it('includes child completion count', async () => {
      const parent = await createTask('Parent')
      await createTask('Child 1', { parentId: parent.id })
      const child2 = await createTask('Child 2', { parentId: parent.id })

      await app.request(`/api/tasks/${child2.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'completed' }),
      })

      const res = await app.request(`/api/tasks/${parent.id}`)

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.childCompletionCount).toEqual({ completed: 1, total: 2 })
    })

    it('includes timeBlocks in response', async () => {
      const task = await createTask('With blocks')
      await app.request('/api/schedule/time-blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: task.id,
          startTime: '2026-03-22T09:00:00.000Z',
          endTime: '2026-03-22T10:00:00.000Z',
        }),
      })

      const res = await app.request(`/api/tasks/${task.id}`)

      expect(res.status).toBe(200)
      const body = await jsonBody<
        TaskResponse & { timeBlocks: TimeBlockResponse[] }
      >(res)
      expect(body.timeBlocks.map(normalizeTimeBlock)).toEqual([
        {
          id: 'ID',
          taskId: 'TASK',
          startTime: '2026-03-22T09:00:00.000Z',
          endTime: '2026-03-22T10:00:00.000Z',
          isAutoScheduled: false,
          createdAt: 'TIMESTAMP',
          updatedAt: 'TIMESTAMP',
        },
      ])
    })

    it('returns empty timeBlocks when task has none', async () => {
      const task = await createTask('No blocks')

      const res = await app.request(`/api/tasks/${task.id}`)

      expect(res.status).toBe(200)
      const body = await jsonBody<
        TaskResponse & { timeBlocks: TimeBlockResponse[] }
      >(res)
      expect(body.timeBlocks).toEqual([])
    })

    it('tracks title and description authors independently', async () => {
      const created = await createTask('Original title', {
        description: 'Original description',
      })

      await app.request(`/api/tasks/${created.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'X-Author': 'llm:claude-opus-5',
        },
        body: JSON.stringify({ title: 'Updated title' }),
      })

      const res = await app.request(`/api/tasks/${created.id}`)

      expect(res.status).toBe(200)
      const body = await jsonBody<
        TaskResponse & {
          titleAuthor: { kind: string; agent: string | null } | null
          descriptionAuthor: { kind: string; agent: string | null } | null
        }
      >(res)
      expect(body.titleAuthor).toEqual({ kind: 'llm', agent: 'claude-opus-5' })
      expect(body.descriptionAuthor).toEqual({ kind: 'human', agent: null })
    })
  })

  describe('PATCH /api/tasks/:id', () => {
    it.each([
      { field: 'startDate', value: '' },
      { field: 'startDate', value: '2026-02-31' },
      { field: 'dueDate', value: '' },
      { field: 'dueDate', value: '2026-02-31' },
    ])('returns 400 for $field "$value"', async ({ field, value }) => {
      const task = await createTask('Invalid date')

      const res = await app.request(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: value }),
      })

      expect(res.status).toBe(400)
    })

    it('clears dates with null', async () => {
      const task = await createTask('Dated', {
        startDate: '2026-12-01',
        dueDate: '2026-12-25',
      })

      const res = await app.request(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startDate: null, dueDate: null }),
      })
      const body = await jsonBody<TaskResponse>(res)

      expect(
        responseSnapshot(res.status, [body.startDate, body.dueDate]),
      ).toEqual({
        status: 200,
        body: [null, null],
      })
    })

    it('publishes the resolved task UUID when the route uses a task number', async () => {
      const task = await createTask('Task')
      const events: ChangeEvent[] = []
      stopWatchingChanges = subscribeToChangeEvents((event) =>
        events.push(event),
      )

      const res = await app.request(`/api/tasks/${String(task.number)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Updated task title' }),
      })

      const eventSnapshot = normalizeChangeEvents(
        events,
        new Map([[task.id, 'TASK_ID']]),
      )
      const snapshot = () => ({ status: res.status, events: eventSnapshot })
      expect(snapshot()).toEqual({
        status: 200,
        events: [
          {
            resource: 'task',
            id: 'TASK_ID',
            origin: null,
            taskIds: ['TASK_ID'],
          },
        ],
      })
    })

    it('validates LLM description edits against the saved default template', async () => {
      const guide =
        'Explain why the task matters, how to do it, and how to verify the result.'
      const originalDescription =
        '## Goal\nExplain the goal.\n\n## Steps\nComplete the work.\n\n## Result\nVerify the result.'
      await insertDescriptionTemplate({
        name: 'update-plan',
        whenToUse: 'Use for planned work',
        body: '## Goal\n\n## Steps\n\n## Result',
        guide,
        isDefault: true,
      })

      const createRes = await createLlmTask({
        title: 'Template-bound task',
        description: originalDescription,
      })
      const createdTask = await jsonBody<TaskResponse>(createRes)
      const template = firstOrThrow(
        await db
          .select({ id: taskDescriptionTemplates.id })
          .from(taskDescriptionTemplates)
          .where(eq(taskDescriptionTemplates.name, 'update-plan')),
      )

      const updateRes = await updateLlmTask(createdTask.id, {
        description: '## Goal\nExplain the goal.\n\n## Steps\n- [ ]',
      })
      const updateBody = await jsonBody<Record<string, unknown>>(updateRes)
      const savedTask = firstOrThrow(
        await db
          .select({
            description: tasks.description,
            descriptionTemplateId: tasks.descriptionTemplateId,
          })
          .from(tasks)
          .where(eq(tasks.id, createdTask.id)),
      )

      expect(
        taskConventionSnapshot(
          ['createStatus', createRes.status],
          ['descriptionTemplateId', savedTask.descriptionTemplateId],
          ['update', responseSnapshot(updateRes.status, updateBody)],
          ['savedDescription', savedTask.description],
        ),
      ).toEqual({
        createStatus: 201,
        descriptionTemplateId: template.id,
        update: responseSnapshot(400, {
          error:
            'Missing sections: ## Result.\n' +
            'Empty sections: ## Steps.\n' +
            `Guide:\n${guide}\n` +
            'Fill the sections and retry the task update.',
          missingSections: ['## Result'],
          emptySections: ['## Steps'],
          guide,
        }),
        savedDescription: originalDescription,
      })
    })

    it('rejects clearing an LLM description on a template-bound task', async () => {
      const guide = 'Describe the goal.'
      const originalDescription = '## Goal\nExplain the goal.'
      await insertDescriptionTemplate({
        name: 'clear-description-plan',
        whenToUse: 'Use for tasks with a goal',
        body: '## Goal',
        guide,
        isDefault: true,
      })

      const createRes = await createLlmTask({
        title: 'Task with a required goal',
        description: originalDescription,
      })
      const createdTask = await jsonBody<TaskResponse>(createRes)
      const template = firstOrThrow(
        await db
          .select({ id: taskDescriptionTemplates.id })
          .from(taskDescriptionTemplates)
          .where(eq(taskDescriptionTemplates.name, 'clear-description-plan')),
      )
      const updateRes = await updateLlmTask(createdTask.id, {
        description: null,
      })
      const updateBody = await jsonBody<Record<string, unknown>>(updateRes)
      const savedTask = firstOrThrow(
        await db
          .select({
            description: tasks.description,
            descriptionTemplateId: tasks.descriptionTemplateId,
          })
          .from(tasks)
          .where(eq(tasks.id, createdTask.id)),
      )

      expect(
        taskConventionSnapshot(
          ['createStatus', createRes.status],
          ['update', responseSnapshot(updateRes.status, updateBody)],
          ['savedTask', savedTask],
        ),
      ).toEqual({
        createStatus: 201,
        update: responseSnapshot(400, {
          error:
            `Missing sections: ## Goal.\nGuide:\n${guide}\n` +
            'Fill the sections and retry the task update.',
          missingSections: ['## Goal'],
          emptySections: [],
          guide,
        }),
        savedTask: {
          description: originalDescription,
          descriptionTemplateId: template.id,
        },
      })
    })

    it('accepts an LLM description edit when all saved template sections are filled', async () => {
      await insertDescriptionTemplate({
        name: 'complete-plan',
        whenToUse: 'Use for complete work plans',
        body: '## Goal\n\n## Steps',
        guide: 'Explain the goal and steps.',
        isDefault: true,
      })
      const createRes = await createLlmTask({
        title: 'Structured task',
        description: '## Goal\nOriginal goal.\n\n## Steps\nOriginal steps.',
      })
      const createdTask = await jsonBody<TaskResponse>(createRes)
      const updatedDescription =
        '## Goal\nUpdated goal.\n\n## Steps\nUpdated steps.'

      const updateRes = await updateLlmTask(createdTask.id, {
        description: updatedDescription,
      })
      const savedTask = firstOrThrow(
        await db
          .select({
            description: tasks.description,
            descriptionTemplateId: tasks.descriptionTemplateId,
          })
          .from(tasks)
          .where(eq(tasks.id, createdTask.id)),
      )

      expect(
        taskConventionSnapshot(
          ['createStatus', createRes.status],
          ['update', await taskResponseSnapshot(updateRes)],
          ['savedDescription', savedTask.description],
          ['hasTemplate', savedTask.descriptionTemplateId !== null],
        ),
      ).toEqual({
        createStatus: 201,
        update: updatedTaskResponse('Structured task', updatedDescription),
        savedDescription: updatedDescription,
        hasTemplate: true,
      })
    })

    it('continues validating the saved template after it is renamed', async () => {
      const guide = 'Describe the goal.'
      await insertDescriptionTemplate({
        name: 'original-plan',
        whenToUse: 'Use for planned work',
        body: '## Goal',
        guide,
        isDefault: true,
      })
      const createRes = await createLlmTask({
        title: 'Renamed-template task',
        description: '## Goal\nExplain the goal.',
      })
      const createdTask = await jsonBody<TaskResponse>(createRes)
      const template = firstOrThrow(
        await db
          .select({ id: taskDescriptionTemplates.id })
          .from(taskDescriptionTemplates)
          .where(eq(taskDescriptionTemplates.name, 'original-plan')),
      )
      await db
        .update(taskDescriptionTemplates)
        .set({ name: 'renamed-plan' })
        .where(eq(taskDescriptionTemplates.id, template.id))

      const updateRes = await updateLlmTask(createdTask.id, {
        description: 'A note without template sections.',
      })
      const updateBody = await jsonBody<Record<string, unknown>>(updateRes)
      const savedTask = firstOrThrow(
        await db
          .select({
            description: tasks.description,
            descriptionTemplateId: tasks.descriptionTemplateId,
          })
          .from(tasks)
          .where(eq(tasks.id, createdTask.id)),
      )

      expect(
        taskConventionSnapshot(
          ['update', responseSnapshot(updateRes.status, updateBody)],
          ['descriptionTemplateId', savedTask.descriptionTemplateId],
          ['savedDescription', savedTask.description],
        ),
      ).toEqual({
        update: responseSnapshot(400, {
          error:
            `Missing sections: ## Goal.\nGuide:\n${guide}\n` +
            'Fill the sections and retry the task update.',
          missingSections: ['## Goal'],
          emptySections: [],
          guide,
        }),
        descriptionTemplateId: template.id,
        savedDescription: '## Goal\nExplain the goal.',
      })
    })

    it('does not validate an LLM task update that omits the description', async () => {
      await insertDescriptionTemplate({
        name: 'title-plan',
        whenToUse: 'Use for planned work',
        body: '## Goal',
        guide: 'Describe the goal.',
        isDefault: true,
      })
      const originalDescription = '## Goal\nExplain the goal.'
      const createRes = await createLlmTask({
        title: 'Original title',
        description: originalDescription,
      })
      const createdTask = await jsonBody<TaskResponse>(createRes)

      const updateRes = await updateLlmTask(createdTask.id, {
        title: 'Updated title',
      })
      const savedTask = firstOrThrow(
        await db
          .select({ title: tasks.title, description: tasks.description })
          .from(tasks)
          .where(eq(tasks.id, createdTask.id)),
      )

      expect(
        taskConventionSnapshot(
          ['update', await taskResponseSnapshot(updateRes)],
          ['savedTask', savedTask],
        ),
      ).toEqual({
        update: updatedTaskResponse(
          'Updated title',
          originalDescription,
          false,
        ),
        savedTask: {
          title: 'Updated title',
          description: originalDescription,
        },
      })
    })

    it('does not validate a human description edit on a template-bound task', async () => {
      await insertDescriptionTemplate({
        name: 'human-update-plan',
        whenToUse: 'Use for planned work',
        body: '## Goal',
        guide: 'Describe the goal.',
        isDefault: true,
      })
      const createRes = await createLlmTask({
        title: 'Human-edit task',
        description: '## Goal\nExplain the goal.',
      })
      const createdTask = await jsonBody<TaskResponse>(createRes)
      const updatedDescription = 'A human-written note.'

      const updateRes = await app.request(`/api/tasks/${createdTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: updatedDescription }),
      })
      const savedTask = firstOrThrow(
        await db
          .select({
            description: tasks.description,
            descriptionTemplateId: tasks.descriptionTemplateId,
          })
          .from(tasks)
          .where(eq(tasks.id, createdTask.id)),
      )

      expect(
        taskConventionSnapshot(
          ['update', await taskResponseSnapshot(updateRes)],
          ['savedDescription', savedTask.description],
          ['hasTemplate', savedTask.descriptionTemplateId !== null],
        ),
      ).toEqual({
        update: updatedTaskResponse('Human-edit task', updatedDescription),
        savedDescription: updatedDescription,
        hasTemplate: true,
      })
    })

    it('does not validate an LLM task update after its template is deleted', async () => {
      await insertDescriptionTemplate({
        name: 'deletable-plan',
        whenToUse: 'Use for planned work',
        body: '## Goal',
        guide: 'Describe the goal.',
        isDefault: true,
      })
      const createRes = await createLlmTask({
        title: 'Deleted-template task',
        description: '## Goal\nExplain the goal.',
      })
      const createdTask = await jsonBody<TaskResponse>(createRes)
      const template = firstOrThrow(
        await db
          .select({ id: taskDescriptionTemplates.id })
          .from(taskDescriptionTemplates)
          .where(eq(taskDescriptionTemplates.name, 'deletable-plan')),
      )
      await db
        .delete(taskDescriptionTemplates)
        .where(eq(taskDescriptionTemplates.id, template.id))

      const afterDelete = firstOrThrow(
        await db
          .select({ descriptionTemplateId: tasks.descriptionTemplateId })
          .from(tasks)
          .where(eq(tasks.id, createdTask.id)),
      )
      const updatedDescription = 'A note after deleting the template.'
      const updateRes = await updateLlmTask(createdTask.id, {
        description: updatedDescription,
      })
      const savedTask = firstOrThrow(
        await db
          .select({
            description: tasks.description,
            descriptionTemplateId: tasks.descriptionTemplateId,
          })
          .from(tasks)
          .where(eq(tasks.id, createdTask.id)),
      )

      expect(
        taskConventionSnapshot(
          [
            'descriptionTemplateIdAfterDelete',
            afterDelete.descriptionTemplateId,
          ],
          ['update', await taskResponseSnapshot(updateRes)],
          ['savedDescription', savedTask.description],
          ['descriptionTemplateId', savedTask.descriptionTemplateId],
        ),
      ).toEqual({
        descriptionTemplateIdAfterDelete: null,
        update: updatedTaskResponse(
          'Deleted-template task',
          updatedDescription,
        ),
        savedDescription: updatedDescription,
        descriptionTemplateId: null,
      })
    })

    it('updates task fields', async () => {
      const created = await createTask('Original')

      const res = await app.request(`/api/tasks/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Updated', description: 'New desc' }),
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.title).toBe('Updated')
      expect(body.description).toBe('New desc')
    })

    it('returns 404 for non-existent task', async () => {
      const res = await app.request(`/api/tasks/${TEST_UUID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Updated' }),
      })

      expect(res.status).toBe(404)
    })

    it('ignores parentId in general update', async () => {
      const parent = await createTask('Parent')
      const child = await createTask('Child')

      const res = await app.request(`/api/tasks/${child.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Updated', parentId: parent.id }),
      })

      // parentId is stripped by Zod and not applied
      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.title).toBe('Updated')
      expect(body.parentId).toBeNull()
    })

    it('sets nullable fields to null', async () => {
      const created = await createTask('Task', {
        description: 'Some desc',
      })

      const res = await app.request(`/api/tasks/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: null }),
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.description).toBeNull()
    })

    it('round-trips remindAt, clears it on null, and leaves it alone when omitted', async () => {
      const created = await createTask('Task')

      const patch = async (body: Record<string, unknown>) => {
        const res = await app.request(`/api/tasks/${created.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        return jsonBody<TaskResponse>(res)
      }

      const scheduled = await patch({ remindAt: '2026-03-25T09:00:00.000Z' })
      const afterUnrelatedEdit = await patch({ title: 'Renamed' })
      const cleared = await patch({ remindAt: null })

      expect(scheduled.remindAt).toBe('2026-03-25T09:00:00.000Z')
      expect(afterUnrelatedEdit.remindAt).toBe('2026-03-25T09:00:00.000Z')
      expect(cleared.remindAt).toBeNull()
    })

    it('keeps the existing labels unchanged', async () => {
      await createLabel('urgent')
      const created = await createTask('Task', { labels: ['urgent'] })

      const res = await app.request(`/api/tasks/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Updated' }),
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body.labels).toEqual(['urgent'])
    })

    it('replaces the labels when given', async () => {
      const created = await createTask('Task', { labels: ['urgent'] })

      const res = await app.request(`/api/tasks/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labels: ['bug'] }),
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body).toEqual({
        ...withoutLinkSync(created),
        labels: ['bug'],
        updatedAt: body.updatedAt,
      })
    })

    it('creates any label names that do not exist yet when updating', async () => {
      const created = await createTask('Task')

      const res = await app.request(`/api/tasks/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labels: ['new-label'] }),
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body).toEqual({
        ...withoutLinkSync(created),
        labels: ['new-label'],
        updatedAt: body.updatedAt,
      })
    })

    it('returns 400 when updating with a label name with an empty path segment', async () => {
      const created = await createTask('Task')

      const res = await app.request(`/api/tasks/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labels: ['dev//tq'] }),
      })

      expect(res.status).toBe(400)
    })

    it('creates a new label with the updated task context', async () => {
      const created = await createTask('Task')

      const res = await app.request(`/api/tasks/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ context: 'work', labels: ['new-label'] }),
      })
      expect(res.status).toBe(200)

      const labelsRes = await app.request('/api/labels')
      const body =
        await jsonBody<{ name: string; context: string }[]>(labelsRes)
      expect(body.map(({ name, context }) => ({ name, context }))).toEqual([
        { name: 'new-label', context: 'work' },
      ])
    })

    it('clears all labels when given an empty array', async () => {
      const created = await createTask('Task', { labels: ['urgent'] })

      const res = await app.request(`/api/tasks/${created.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labels: [] }),
      })

      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body).toEqual({
        ...withoutLinkSync(created),
        labels: [],
        updatedAt: body.updatedAt,
      })
    })
  })

  describe('blocked_by relation', () => {
    function fetchBlockedByRelations(sourceTaskId: string) {
      return db
        .select({
          sourceTaskId: taskRelations.sourceTaskId,
          targetTaskId: taskRelations.targetTaskId,
          type: taskRelations.type,
        })
        .from(taskRelations)
        .where(eq(taskRelations.sourceTaskId, sourceTaskId))
    }

    // Field-picked rather than spread from a `TaskResponse`/detail response so
    // it also accepts a `GET /:id` response, which carries extra detail-only
    // keys (`blockedBy`, `pages`, ...) that must not leak into the list-item
    // shape being asserted here.
    function toLinkedTaskDetail(
      task: Parameters<typeof toListItemResponse>[0],
      blockedByNumbers: number[] = [],
    ) {
      return toListItemResponse(task, { blockedByNumbers })
    }

    describe('PATCH /api/tasks/:id', () => {
      it('does not deadlock when clearing blockers overlaps a GitHub link insert', async () => {
        const fixtureClient = postgres(DATABASE_URL, { max: 1 })
        const updateClient = postgres(DATABASE_URL, {
          max: 1,
          connection: { application_name: 'blocked-by-update-test' },
        })
        const barrierClient = postgres(DATABASE_URL, { max: 1 })
        const monitorClient = postgres(DATABASE_URL, { max: 1 })
        const fixtureDb = drizzle(fixtureClient, { schema })
        const updateDb = drizzle(updateClient, { schema })
        const barrierDb = drizzle(barrierClient, { schema })
        let taskId: string | undefined
        let releaseInsert: (() => void) | undefined
        let linkTransaction: Promise<void> | undefined
        let updateResponse: Promise<Response> | undefined

        try {
          const task = await dbContext.run(fixtureDb, () =>
            createTask('Task with blockers'),
          )
          taskId = task.id

          const linkLockHeld = deferred()
          const allowInsert = deferred()
          releaseInsert = allowInsert.resolve
          const linkTransactionPromise = barrierDb.transaction(async (tx) => {
            await lockTaskGithubLinks(tx, task.id)
            linkLockHeld.resolve()
            await allowInsert.promise
            await tx.insert(taskGithubLinks).values({
              taskId: task.id,
              owner: 'sample-owner',
              repo: 'sample-repo',
              number: 73,
              role: 'blocker',
              notifyEvents: ['closed'],
              kind: 'issue',
              url: 'https://github.com/sample-owner/sample-repo/issues/73',
              state: 'open',
              title: 'Sample blocker',
            })
          })
          linkTransaction = linkTransactionPromise
          void linkTransactionPromise.catch(() => undefined)
          await linkLockHeld.promise

          const updateBackendPid = z
            .number()
            .parse(
              firstOrThrow(await updateClient`SELECT pg_backend_pid() AS pid`)[
                'pid'
              ],
            )
          const updateResponsePromise = Promise.resolve(
            dbContext.run(updateDb, () => setBlockedBy(task.id, [])),
          )
          updateResponse = updateResponsePromise
          const lockWaitObserved = await waitForApplicationLockWait(
            monitorClient,
            updateBackendPid,
          ).then(
            () => true,
            () => false,
          )
          allowInsert.resolve()

          const [updateResult, linkResult] = await Promise.allSettled([
            updateResponsePromise,
            linkTransactionPromise,
          ])
          const updateStatus =
            updateResult.status === 'fulfilled'
              ? updateResult.value.status
              : 'rejected'
          const linkInsertOutcome =
            linkResult.status === 'fulfilled' ? 'inserted' : 'rejected'
          const remainingLinks = await fixtureDb
            .select({
              owner: taskGithubLinks.owner,
              repo: taskGithubLinks.repo,
              number: taskGithubLinks.number,
              role: taskGithubLinks.role,
            })
            .from(taskGithubLinks)
            .where(eq(taskGithubLinks.taskId, task.id))
            .orderBy(taskGithubLinks.seq)

          expect(
            responseSnapshot(200, {
              lockWaitObserved,
              updateStatus,
              linkInsertOutcome,
              remainingLinks: remainingLinks.map(
                ({ owner, repo, number, role }) => ({
                  owner,
                  repo,
                  number,
                  role,
                }),
              ),
            }),
          ).toEqual(
            responseSnapshot(200, {
              lockWaitObserved: true,
              updateStatus: 200,
              linkInsertOutcome: 'inserted',
              remainingLinks: [],
            }),
          )
        } finally {
          releaseInsert?.()
          await Promise.all([
            updateResponse?.catch(() => undefined),
            linkTransaction?.catch(() => undefined),
          ])
          if (taskId != null) {
            const taskToDelete = taskId
            await dbContext.run(fixtureDb, () =>
              app.request(`/api/tasks/${taskToDelete}`, { method: 'DELETE' }),
            )
          }
          await Promise.all([
            fixtureClient.end(),
            updateClient.end(),
            barrierClient.end(),
            monitorClient.end(),
          ])
        }
      }, 20_000)

      it('keeps retained GitHub blocker rows and removes omitted ones', async () => {
        const task = await createTask('Blocked task')
        const retainedUrl =
          'https://github.com/example-owner/example-repo/issues/17'
        const removedUrl =
          'https://github.com/example-owner/example-repo/issues/18'
        await upsertGithubToken('valid-token')
        mockGithubIssueResponse({ html_url: retainedUrl })
        mockGithubIssueResponse({
          html_url: removedUrl,
          title: 'Removed blocker',
        })
        const initialRes = await setBlockedBy(task.id, [
          retainedUrl,
          removedUrl,
        ])
        const initialLinks = await db
          .select()
          .from(taskGithubLinks)
          .where(eq(taskGithubLinks.taskId, task.id))
        const retainedLink = initialLinks.find((link) => link.number === 17)
        assertDefined(retainedLink)
        await db
          .update(taskGithubLinks)
          .set({ notifyEvents: ['closed', 'comments'] })
          .where(eq(taskGithubLinks.id, retainedLink.id))

        const replaceRes = await setBlockedBy(task.id, [retainedUrl])
        const retainedRows = await db
          .select({
            id: taskGithubLinks.id,
            owner: taskGithubLinks.owner,
            repo: taskGithubLinks.repo,
            number: taskGithubLinks.number,
            role: taskGithubLinks.role,
            notifyEvents: taskGithubLinks.notifyEvents,
          })
          .from(taskGithubLinks)
          .where(eq(taskGithubLinks.taskId, task.id))
        const clearRes = await setBlockedBy(task.id, [])
        const clearedRows = await db
          .select({ id: taskGithubLinks.id })
          .from(taskGithubLinks)
          .where(eq(taskGithubLinks.taskId, task.id))

        const getActual = () => ({
          initialStatus: initialRes.status,
          replaceStatus: replaceRes.status,
          clearStatus: clearRes.status,
          retainedRows: retainedRows.map((row) => ({
            ...row,
            id: row.id === retainedLink.id ? 'retained' : 'unexpected',
          })),
          clearedRows,
        })
        expect(getActual()).toEqual({
          initialStatus: 200,
          replaceStatus: 200,
          clearStatus: 200,
          retainedRows: [
            {
              id: 'retained',
              owner: 'example-owner',
              repo: 'example-repo',
              number: 17,
              role: 'blocker',
              notifyEvents: ['closed', 'comments'],
            },
          ],
          clearedRows: [],
        })
      })

      it('rejects using a same-task subject link as a blocker', async () => {
        const task = await createTask('Task with a subject link')
        const url = 'https://github.com/example-owner/example-repo/issues/17'
        await upsertGithubToken('valid-token')
        mockGithubIssueResponse({ html_url: url })
        const subjectRes = await app.request(
          `/api/tasks/${task.id}/github-link`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url }),
          },
        )

        const res = await setBlockedBy(task.id, [url])
        const body = await jsonBody<{ error: string }>(res)

        const getActual = () => ({
          subjectStatus: subjectRes.status,
          status: res.status,
          body,
        })
        expect(getActual()).toEqual({
          subjectStatus: 201,
          status: 409,
          body: {
            error:
              'This GitHub issue or pull request is already linked to this task as a subject',
          },
        })
      })

      it('persists a task_relations row for a single blocker', async () => {
        const blocker = await createTask('Blocker')
        const task = await createTask('Blocked')

        const res = await setBlockedBy(task.id, [blocker.id])

        expect(res.status).toBe(200)
        expect(await fetchBlockedByRelations(task.id)).toEqual([
          {
            sourceTaskId: task.id,
            targetTaskId: blocker.id,
            type: 'blocked_by',
          },
        ])
      })

      it('does not surface blockedBy/blocking on the update response', async () => {
        const blocker = await createTask('Blocker')
        const task = await createTask('Blocked')

        const res = await setBlockedBy(task.id, [blocker.id])

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskResponse>(res)
        expect(body).toEqual({
          ...withoutLinkSync(task),
          updatedAt: body.updatedAt,
        })
      })

      it('returns GitHub blocker refs after updating with a pull request URL', async () => {
        const task = await createTask('Blocked task')
        const url = 'https://github.com/example-owner/example-repo/pull/17'
        await upsertGithubToken('valid-token')
        mockGithubIssueResponse({ html_url: url })

        const res = await setBlockedBy(task.id, [url])

        const body = await jsonBody<TaskResponse>(res)
        expect(responseSnapshot(res.status, body)).toEqual(
          responseSnapshot(200, {
            ...withoutLinkSync(task),
            blockedByGithubRefs: [
              {
                owner: 'example-owner',
                repo: 'example-repo',
                number: 17,
                url,
              },
            ],
            updatedAt: body.updatedAt,
          }),
        )
      })

      it('returns existing GitHub blocker refs when blockedBy is omitted', async () => {
        const task = await createTask('Blocked task')
        const url = 'https://github.com/example-owner/example-repo/pull/17'
        await upsertGithubToken('valid-token')
        mockGithubIssueResponse({ html_url: url })
        await setBlockedBy(task.id, [url])

        const res = await app.request(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Renamed task' }),
        })
        const body = await jsonBody<TaskResponse>(res)
        expect(responseSnapshot(res.status, body)).toEqual(
          responseSnapshot(200, {
            ...withoutLinkSync(task),
            title: 'Renamed task',
            blockedByGithubRefs: [
              {
                owner: 'example-owner',
                repo: 'example-repo',
                number: 17,
                url,
              },
            ],
            updatedAt: body.updatedAt,
          }),
        )
      })

      it('clears blocked_by relations when given an empty array', async () => {
        const blocker = await createTask('Blocker')
        const task = await createTask('Blocked')
        await setBlockedBy(task.id, [blocker.id])

        const res = await setBlockedBy(task.id, [])

        expect(res.status).toBe(200)
        expect(await fetchBlockedByRelations(task.id)).toEqual([])
      })

      it('leaves blocked_by relations unchanged when the field is omitted', async () => {
        const blocker = await createTask('Blocker')
        const task = await createTask('Blocked')
        await setBlockedBy(task.id, [blocker.id])

        const res = await app.request(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Renamed' }),
        })

        expect(res.status).toBe(200)
        expect(await fetchBlockedByRelations(task.id)).toEqual([
          {
            sourceTaskId: task.id,
            targetTaskId: blocker.id,
            type: 'blocked_by',
          },
        ])
      })

      it('replaces the full set on a subsequent call', async () => {
        const blockerA = await createTask('Blocker A')
        const blockerB = await createTask('Blocker B')
        const task = await createTask('Blocked')
        await setBlockedBy(task.id, [blockerA.id])

        const res = await setBlockedBy(task.id, [blockerB.id])

        expect(res.status).toBe(200)
        expect(await fetchBlockedByRelations(task.id)).toEqual([
          {
            sourceTaskId: task.id,
            targetTaskId: blockerB.id,
            type: 'blocked_by',
          },
        ])
      })

      it('dedupes repeated ids in the request', async () => {
        const blocker = await createTask('Blocker')
        const task = await createTask('Blocked')

        const res = await setBlockedBy(task.id, [blocker.id, blocker.id])

        expect(res.status).toBe(200)
        expect(await fetchBlockedByRelations(task.id)).toEqual([
          {
            sourceTaskId: task.id,
            targetTaskId: blocker.id,
            type: 'blocked_by',
          },
        ])
      })

      it.each(['id', 'number'] as const)(
        'returns 400 when blockedBy includes the task itself by %s',
        async (kind) => {
          const task = await createTask('Blocked')

          const res = await setBlockedBy(task.id, [
            kind === 'id' ? task.id : String(task.number),
          ])

          expect(res.status).toBe(400)
          expect(await jsonBody<{ error: string }>(res)).toEqual({
            error: 'A task cannot be blocked by itself',
          })
          expect(await fetchBlockedByRelations(task.id)).toEqual([])
        },
      )

      it('returns 400 for self-reference even when the request also includes a missing blocker', async () => {
        const task = await createTask('Blocked')

        const res = await setBlockedBy(task.id, [task.id, TEST_UUID])

        expect(res.status).toBe(400)
        expect(await jsonBody<{ error: string }>(res)).toEqual({
          error: 'A task cannot be blocked by itself',
        })
        expect(await fetchBlockedByRelations(task.id)).toEqual([])
      })

      it.each(['id', 'number'] as const)(
        'returns 404 when a blocker %s does not reference an existing task',
        async (kind) => {
          const task = await createTask('Blocked')

          const res = await setBlockedBy(task.id, [
            kind === 'id' ? TEST_UUID : '999999999',
          ])

          expect(res.status).toBe(404)
          expect(await jsonBody<{ error: string }>(res)).toEqual({
            error: 'Blocking task not found',
          })
          expect(await fetchBlockedByRelations(task.id)).toEqual([])
        },
      )

      it('accepts a blocker task number in place of its id', async () => {
        const blocker = await createTask('Blocker')
        const task = await createTask('Blocked')

        const res = await setBlockedBy(task.id, [String(blocker.number)])

        expect(res.status).toBe(200)
        expect(await fetchBlockedByRelations(task.id)).toEqual([
          {
            sourceTaskId: task.id,
            targetTaskId: blocker.id,
            type: 'blocked_by',
          },
        ])
      })

      it('dedupes the same blocker given as both its id and its number', async () => {
        const blocker = await createTask('Blocker')
        const task = await createTask('Blocked')

        const res = await setBlockedBy(task.id, [
          blocker.id,
          String(blocker.number),
        ])

        expect(res.status).toBe(200)
        expect(await fetchBlockedByRelations(task.id)).toEqual([
          {
            sourceTaskId: task.id,
            targetTaskId: blocker.id,
            type: 'blocked_by',
          },
        ])
      })

      it('returns 409 for a direct cycle', async () => {
        const taskA = await createTask('A')
        const taskB = await createTask('B')
        await setBlockedBy(taskA.id, [taskB.id])

        const res = await setBlockedBy(taskB.id, [taskA.id])

        expect(res.status).toBe(409)
        expect(await jsonBody<{ error: string }>(res)).toEqual({
          error: 'Circular blocking relationship detected',
        })
        expect(await fetchBlockedByRelations(taskB.id)).toEqual([])
      })

      it('returns 409 for a transitive cycle', async () => {
        const taskA = await createTask('A')
        const taskB = await createTask('B')
        const taskC = await createTask('C')
        await setBlockedBy(taskA.id, [taskB.id])
        await setBlockedBy(taskB.id, [taskC.id])

        const res = await setBlockedBy(taskC.id, [taskA.id])

        expect(res.status).toBe(409)
        expect(await jsonBody<{ error: string }>(res)).toEqual({
          error: 'Circular blocking relationship detected',
        })
        expect(await fetchBlockedByRelations(taskC.id)).toEqual([])
      })
    })

    describe('POST /api/tasks', () => {
      it('persists a task_relations row for a single blocker', async () => {
        const blocker = await createTask('Blocker')

        const res = await app.request('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Blocked', blockedBy: [blocker.id] }),
        })

        expect(res.status).toBe(201)
        const body = await jsonBody<TaskResponse>(res)
        expect(await fetchBlockedByRelations(body.id)).toEqual([
          {
            sourceTaskId: body.id,
            targetTaskId: blocker.id,
            type: 'blocked_by',
          },
        ])
      })

      it('accepts a blocker task number in place of its id', async () => {
        const blocker = await createTask('Blocker')

        const res = await app.request('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Blocked',
            blockedBy: [String(blocker.number)],
          }),
        })

        expect(res.status).toBe(201)
        const body = await jsonBody<TaskResponse>(res)
        expect(await fetchBlockedByRelations(body.id)).toEqual([
          {
            sourceTaskId: body.id,
            targetTaskId: blocker.id,
            type: 'blocked_by',
          },
        ])
      })

      it('dedupes the same blocker given as both its id and its number', async () => {
        const blocker = await createTask('Blocker')

        const res = await app.request('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Blocked',
            blockedBy: [blocker.id, String(blocker.number)],
          }),
        })

        expect(res.status).toBe(201)
        const body = await jsonBody<TaskResponse>(res)
        expect(await fetchBlockedByRelations(body.id)).toEqual([
          {
            sourceTaskId: body.id,
            targetTaskId: blocker.id,
            type: 'blocked_by',
          },
        ])
      })

      it.each(['id', 'number'] as const)(
        'returns 404 without creating the task when a blocker %s does not reference an existing task',
        async (kind) => {
          const res = await app.request('/api/tasks', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              title: 'Blocked',
              blockedBy: [kind === 'id' ? TEST_UUID : '999999999'],
            }),
          })

          expect(res.status).toBe(404)
          expect(await jsonBody<{ error: string }>(res)).toEqual({
            error: 'Blocking task not found',
          })
          expect(await db.select({ id: tasks.id }).from(tasks)).toEqual([])
        },
      )
    })

    describe('GET /api/tasks/:id', () => {
      it('returns tasks that block this task, newest link first', async () => {
        const blockerA = await createTask('Blocker A')
        const blockerB = await createTask('Blocker B')
        const task = await createTask('Blocked')
        await setBlockedBy(task.id, [blockerB.id, blockerA.id])

        const res = await app.request(`/api/tasks/${task.id}`)

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskResponse>(res)
        expect(body).toEqual({
          ...withoutLinkSync(task),
          updatedAt: body.updatedAt,
          titleAuthor: { kind: 'human', agent: null },
          descriptionAuthor: { kind: 'human', agent: null },
          createdBy: { kind: 'human', agent: null },
          commentCount: 0,
          waiting: [blockerB, blockerA].map((t) => ({
            type: 'task',
            id: t.id,
          })),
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
          blockedBy: [blockerB, blockerA].map((t) => toLinkedTaskDetail(t)),
          blocking: [],
        })
      })

      it('returns tasks that this task blocks, newest link first', async () => {
        const blockedX = await createTask('Blocked X')
        const blockedY = await createTask('Blocked Y')
        const blocker = await createTask('Blocker')
        // Each blocked task's PATCH response reflects its post-write state
        // (bumped `updatedAt`), unlike the pre-write `createTask` snapshot.
        const blockedYAfterPatch = await jsonBody<TaskResponse>(
          await setBlockedBy(blockedY.id, [blocker.id]),
        )
        const blockedXAfterPatch = await jsonBody<TaskResponse>(
          await setBlockedBy(blockedX.id, [blocker.id]),
        )

        const res = await app.request(`/api/tasks/${blocker.id}`)

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskResponse>(res)
        expect(body).toEqual({
          ...withoutLinkSync(blocker),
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
          blocking: [blockedYAfterPatch, blockedXAfterPatch].map((t) =>
            toLinkedTaskDetail(t, [blocker.number]),
          ),
        })
      })
    })

    describe('GET /api/tasks', () => {
      it('includes blockedByNumbers for a task with blockers, ordered by number', async () => {
        const blockerA = await createTask('Blocker A')
        const blockerB = await createTask('Blocker B')
        const task = await createTask('Blocked')
        await setBlockedBy(task.id, [blockerB.id, blockerA.id])

        const res = await app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited',
        )

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskListItemResponse[]>(res)
        const item = body.find((t) => t.id === task.id)
        assertDefined(item)
        expect(item.blockedByNumbers).toEqual([
          blockerA.number,
          blockerB.number,
        ])
      })

      it('returns open GitHub blockers in list filters and all blockers in detail', async () => {
        const task = await createTask('Waiting on GitHub')
        const unblockedTask = await createTask('No blockers')
        const url = 'https://github.com/example-owner/example-repo/issues/17'
        await upsertGithubToken('valid-token')
        mockGithubIssueResponse({ title: 'External blocker', html_url: url })
        const patchRes = await setBlockedBy(task.id, [url])
        const listRes = await app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited',
        )
        const list = await jsonBody<TaskListItemResponse[]>(listRes)
        const listItem = list.find((item) => item.id === task.id)
        assertDefined(listItem)
        const hasBlockersRes = await app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
            encodeURIComponent('has:blockers'),
        )
        const hasNoBlockersRes = await app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
            encodeURIComponent('has:no-blockers'),
        )
        const detailRes = await app.request(`/api/tasks/${task.id}`)
        const detail = await jsonBody<TaskResponse>(detailRes)
        const hasBlockerTasks =
          await jsonBody<TaskListItemResponse[]>(hasBlockersRes)
        const hasNoBlockerTasks =
          await jsonBody<TaskListItemResponse[]>(hasNoBlockersRes)

        const getActual = () => ({
          patchStatus: patchRes.status,
          detailGithubLinks: detail.githubLinks,
          detailGithubBlockers: (detail.githubBlockers ?? []).map((link) => ({
            id: 'LINK',
            owner: link.owner,
            repo: link.repo,
            number: link.number,
            kind: link.kind,
            role: link.role,
            notifyEvents: link.notifyEvents,
            url: link.url,
            state: link.state,
            title: link.title,
            lastSyncedAt: 'TIMESTAMP',
          })),
          detailGithubRefs: detail.blockedByGithubRefs,
          listNumbers: listItem.blockedByNumbers,
          listGithubRefs: listItem.blockedByGithubRefs,
          hasBlockerIds: hasBlockerTasks.map(({ id }) => id),
          hasNoBlockerIds: hasNoBlockerTasks.map(({ id }) => id),
          unblockedTaskId: unblockedTask.id,
        })
        expect(getActual()).toEqual({
          patchStatus: 200,
          detailGithubLinks: [],
          detailGithubBlockers: [
            {
              id: 'LINK',
              owner: 'example-owner',
              repo: 'example-repo',
              number: 17,
              kind: 'issue',
              role: 'blocker',
              notifyEvents: ['closed'],
              url,
              state: 'open',
              title: 'External blocker',
              lastSyncedAt: 'TIMESTAMP',
            },
          ],
          detailGithubRefs: [
            {
              owner: 'example-owner',
              repo: 'example-repo',
              number: 17,
              url,
            },
          ],
          listNumbers: [],
          listGithubRefs: [
            {
              owner: 'example-owner',
              repo: 'example-repo',
              number: 17,
              url,
            },
          ],
          hasBlockerIds: [task.id],
          hasNoBlockerIds: [unblockedTask.id],
          unblockedTaskId: unblockedTask.id,
        })
      })

      it('keeps a closed GitHub blocker in detail after it resolves', async () => {
        const task = await createTask('Blocked by a closed issue')
        const url = 'https://github.com/example-owner/example-repo/issues/17'
        await upsertGithubToken('valid-token')
        mockGithubIssueResponse({
          title: 'Closed blocker',
          html_url: url,
          state: 'closed',
          state_reason: 'not_planned',
        })
        const patchRes = await setBlockedBy(task.id, [url])
        const detailRes = await app.request(`/api/tasks/${task.id}`)
        const detail = await jsonBody<TaskResponse>(detailRes)
        const listRes = await app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited',
        )
        const list = await jsonBody<TaskListItemResponse[]>(listRes)
        const item = list.find(({ id }) => id === task.id)
        assertDefined(item)
        const hasBlockersRes = await app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
            encodeURIComponent('has:blockers'),
        )
        const hasNoBlockersRes = await app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited&q=' +
            encodeURIComponent('has:no-blockers'),
        )
        const hasBlockerTasks =
          await jsonBody<TaskListItemResponse[]>(hasBlockersRes)
        const hasNoBlockerTasks =
          await jsonBody<TaskListItemResponse[]>(hasNoBlockersRes)

        const getActual = () => ({
          patchStatus: patchRes.status,
          detailGithubLinks: detail.githubLinks,
          detailBlockers: (detail.githubBlockers ?? []).map((link) => ({
            owner: link.owner,
            repo: link.repo,
            number: link.number,
            role: link.role,
            notifyEvents: link.notifyEvents,
            state: link.state,
            title: link.title,
            url: link.url,
          })),
          detailGithubRefs: detail.blockedByGithubRefs,
          listGithubRefs: item.blockedByGithubRefs,
          hasBlockerTitles: hasBlockerTasks.map(({ title }) => title),
          hasNoBlockerTitles: hasNoBlockerTasks.map(({ title }) => title),
        })
        expect(getActual()).toEqual({
          patchStatus: 200,
          detailGithubLinks: [],
          detailBlockers: [
            {
              owner: 'example-owner',
              repo: 'example-repo',
              number: 17,
              role: 'blocker',
              notifyEvents: ['closed'],
              state: 'closed',
              title: 'Closed blocker',
              url,
            },
          ],
          detailGithubRefs: [],
          listGithubRefs: [],
          hasBlockerTitles: [],
          hasNoBlockerTitles: ['Blocked by a closed issue'],
        })
      })
    })
  })

  describe('DELETE /api/tasks/:id', () => {
    it('deletes a task', async () => {
      const created = await createTask('Task')

      const res = await app.request(`/api/tasks/${created.id}`, {
        method: 'DELETE',
      })

      expect(res.status).toBe(204)

      const getRes = await app.request(`/api/tasks/${created.id}`)
      expect(getRes.status).toBe(404)
    })

    it('publishes linked agent sessions when deleting a task', async () => {
      const task = await createTask('Task with an agent session')
      const createSession = async (provider: 'claude_code' | 'codex') => {
        const response = await app.request('/api/agent-sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            provider,
            sessionId: 'shared-session',
            cwd: '/tmp/example',
            label: null,
            lastMessage: null,
          }),
        })
        return jsonBody<{ id: string }>(response)
      }
      const sessions = await Promise.all([
        createSession('claude_code'),
        createSession('codex'),
      ])
      for (const session of sessions) {
        await app.request(`/api/tasks/${task.id}/agent-sessions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ agentSessionId: session.id }),
        })
      }

      const events: ChangeEvent[] = []
      stopWatchingChanges = subscribeToChangeEvents((event) =>
        events.push(event),
      )
      const res = await app.request(`/api/tasks/${task.id}`, {
        method: 'DELETE',
      })
      const snapshot = () => ({ status: res.status, events })

      expect(snapshot()).toEqual({
        status: 204,
        events: [
          {
            resource: 'task',
            id: task.id,
            origin: null,
            taskIds: [task.id],
            providerSessionIds: [
              { provider: 'claude_code', sessionId: 'shared-session' },
              { provider: 'codex', sessionId: 'shared-session' },
            ],
          },
        ],
      })
    })

    it('accepts the task number in place of the UUID', async () => {
      const created = await createTask('Task')

      const res = await app.request(`/api/tasks/${String(created.number)}`, {
        method: 'DELETE',
      })

      expect(res.status).toBe(204)

      const getRes = await app.request(`/api/tasks/${created.id}`)
      expect(getRes.status).toBe(404)
    })

    it('returns 404 for non-existent task', async () => {
      const res = await app.request(`/api/tasks/${TEST_UUID}`, {
        method: 'DELETE',
      })

      expect(res.status).toBe(404)
    })

    it('sets children parentId to null when deleting a top-level task', async () => {
      const parent = await createTask('Parent')
      const child = await createTask('Child', { parentId: parent.id })

      await app.request(`/api/tasks/${parent.id}`, {
        method: 'DELETE',
      })

      const res = await app.request(`/api/tasks/${child.id}`)
      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body).toEqual({
        ...withoutLinkSync(child),
        parentId: null,
        parentNumber: null,
        parentTitle: null,
        updatedAt: body.updatedAt,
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
        duplicateOfNumber: null,
        duplicateOfTask: null,
        githubBlockers: [],
        blockedByGithubRefs: [],
        blockedBy: [],
        blocking: [],
      })
    })

    it('reparents children to the grandparent when deleting a task with a parent', async () => {
      const grandparent = await createTask('Grandparent')
      const parent = await createTask('Parent', { parentId: grandparent.id })
      const child = await createTask('Child', { parentId: parent.id })

      await app.request(`/api/tasks/${parent.id}`, {
        method: 'DELETE',
      })

      const res = await app.request(`/api/tasks/${child.id}`)
      expect(res.status).toBe(200)
      const body = await jsonBody<TaskResponse>(res)
      expect(body).toEqual({
        ...withoutLinkSync(child),
        parentId: grandparent.id,
        parentNumber: grandparent.number,
        parentTitle: grandparent.title,
        updatedAt: body.updatedAt,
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
        duplicateOfNumber: null,
        duplicateOfTask: null,
        githubBlockers: [],
        blockedByGithubRefs: [],
        blockedBy: [],
        blocking: [],
      })
    })

    it('cleans up orphaned recurrence rule on delete', async () => {
      const task = await createTask('Recurring to delete')
      const rule = await attachLegacyRecurrenceRule(task.id, {
        type: 'daily',
        interval: 1,
      })

      await app.request(`/api/tasks/${task.id}`, { method: 'DELETE' })

      expect(
        await db
          .select()
          .from(recurrenceRules)
          .where(eq(recurrenceRules.id, rule.id)),
      ).toEqual([])
    })
  })

  describe('sequential number', () => {
    it('assigns an increasing number to each created task', async () => {
      const a = await createTask('Task A')
      const b = await createTask('Task B')

      expect(b.number).toBeGreaterThan(a.number)
    })

    it('parentNumber is null for a root task in the list response', async () => {
      const parent = await createTask('Parent')

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited',
      )
      const body = await jsonBody<TaskListItemResponse[]>(res)

      const parentBody = body.find((t) => t.id === parent.id)
      assertDefined(parentBody)
      expect(parentBody.parentNumber).toBeNull()
    })

    it('parentNumber matches the parent task number in the list response', async () => {
      const parent = await createTask('Parent')
      const child = await createTask('Child', { parentId: parent.id })

      const res = await app.request(
        '/api/tasks?view=full&context=all&status=all&limit=unlimited',
      )
      const body = await jsonBody<TaskListItemResponse[]>(res)

      const childBody = body.find((t) => t.id === child.id)
      assertDefined(childBody)
      expect(childBody.parentNumber).toBe(parent.number)
    })
  })

  describe('recurrence', () => {
    describe('POST /api/tasks with recurrenceRule', () => {
      it('creates a recurring task template and links the task as its first occurrence', async () => {
        const res = await app.request('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Daily standup',
            dueDate: '2026-03-22',
            recurrenceRule: { type: 'daily', interval: 1 },
          }),
        })

        expect(res.status).toBe(201)
        const body = await jsonBody<TaskResponse>(res)
        assertDefined(body.templateId)
        expect(normalizeRecurringTask(body)).toEqual({
          id: 'ID',
          number: -1,
          title: 'Daily standup',
          description: null,
          status: 'todo',
          statusReason: null,
          context: 'personal',
          priority: null,
          labels: [],
          fieldValues: [],
          startDate: null,
          dueDate: '2026-03-22',
          remindAt: null,
          parentId: null,
          projectId: null,
          recurrenceRuleId: null,
          recurrenceRule: {
            id: 'RULE_ID',
            type: 'daily',
            interval: 1,
            daysOfWeek: null,
            dayOfMonth: null,
          },
          templateId: 'TEMPLATE_ID',
          occurrenceDate: '2026-03-22',
          githubLinks: [],
          blockedByGithubRefs: [],
          createdAt: 'TIMESTAMP',
          updatedAt: 'TIMESTAMP',
          linkSync: { added: [], unresolvedRefs: [] },
        })

        assertDefined(body.recurrenceRule)
        const [template] = await db
          .select()
          .from(recurringTaskTemplates)
          .where(eq(recurringTaskTemplates.id, body.templateId))
        assertDefined(template)
        expect(normalizeTemplate(template)).toEqual({
          id: 'ID',
          title: 'Daily standup',
          description: null,
          projectId: null,
          parentId: null,
          context: 'personal',
          recurrenceRuleId: body.recurrenceRule.id,
          startOffsetDays: null,
          anchorDate: '2026-03-22',
          lastGeneratedDate: null,
          enabled: true,
          createdAt: 'TIMESTAMP',
          updatedAt: 'TIMESTAMP',
        })
      })

      it('replaces every date placeholder and keeps the template title unchanged', async () => {
        const res = await app.request('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Digest {date} / {date}',
            dueDate: '2031-04-07',
            recurrenceRule: { type: 'daily', interval: 1 },
          }),
        })
        const body = await jsonBody<TaskResponse>(res)
        assertDefined(body.templateId)
        const template = firstOrThrow(
          await db
            .select({ title: recurringTaskTemplates.title })
            .from(recurringTaskTemplates)
            .where(eq(recurringTaskTemplates.id, body.templateId)),
        )

        expect(await titleSnapshot(res.status, body, template.title)).toEqual({
          status: 201,
          title: 'Digest 2031-04-07 / 2031-04-07',
          occurrenceDate: '2031-04-07',
          hasTemplate: true,
          templateTitle: 'Digest {date} / {date}',
          titleEditCount: 0,
        })
      })

      it('leaves the date placeholder on non-recurring task titles', async () => {
        const res = await app.request('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Manual {date}' }),
        })
        const body = await jsonBody<TaskResponse>(res)

        expect(await titleSnapshot(res.status, body, null)).toEqual({
          status: 201,
          title: 'Manual {date}',
          occurrenceDate: null,
          hasTemplate: false,
          templateTitle: null,
          titleEditCount: 0,
        })
      })

      it('creates a task without recurrence rule (backward compat)', async () => {
        const res = await app.request('/api/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: 'Normal task' }),
        })

        expect(res.status).toBe(201)
        const body = await jsonBody<TaskResponse>(res)
        expect(body.recurrenceRuleId).toBeNull()
        expect(body.recurrenceRule).toBeNull()
        expect(body.templateId).toBeNull()
        expect(body.occurrenceDate).toBeNull()
      })
    })

    describe('PATCH /api/tasks/:id with recurrenceRule', () => {
      it('replaces the first title without a title edit and keeps the template title unchanged', async () => {
        const task = await createTask('Digest {date} / {date}', {
          dueDate: '2031-04-07',
        })
        const res = await app.request(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recurrenceRule: { type: 'daily', interval: 1 },
          }),
        })
        const body = await jsonBody<TaskResponse>(res)
        assertDefined(body.templateId)
        const template = firstOrThrow(
          await db
            .select({ title: recurringTaskTemplates.title })
            .from(recurringTaskTemplates)
            .where(eq(recurringTaskTemplates.id, body.templateId)),
        )

        expect(await titleSnapshot(res.status, body, template.title)).toEqual({
          status: 200,
          title: 'Digest 2031-04-07 / 2031-04-07',
          occurrenceDate: '2031-04-07',
          hasTemplate: true,
          templateTitle: 'Digest {date} / {date}',
          titleEditCount: 0,
        })
      })

      it('replaces a title updated in the same PATCH and keeps the template title unchanged', async () => {
        const task = await createTask('Original')
        const res = await app.request(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'Digest {date} / {date}',
            dueDate: '2031-04-07',
            recurrenceRule: { type: 'daily', interval: 1 },
          }),
        })
        const body = await jsonBody<TaskResponse>(res)
        assertDefined(body.templateId)
        const template = firstOrThrow(
          await db
            .select({ title: recurringTaskTemplates.title })
            .from(recurringTaskTemplates)
            .where(eq(recurringTaskTemplates.id, body.templateId)),
        )

        expect(await titleSnapshot(res.status, body, template.title)).toEqual({
          status: 200,
          title: 'Digest 2031-04-07 / 2031-04-07',
          occurrenceDate: '2031-04-07',
          hasTemplate: true,
          templateTitle: 'Digest {date} / {date}',
          titleEditCount: 1,
        })
      })

      it('creates a template from a plain task and links it as the first occurrence, keeping the same id/number', async () => {
        const task = await createTask('Task')

        vi.useFakeTimers({ toFake: ['Date'] })
        vi.setSystemTime(new Date('2026-04-01T12:00:00Z'))
        const res = await app.request(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recurrenceRule: {
              type: 'weekly',
              interval: 1,
              daysOfWeek: [1, 3, 5],
            },
          }),
        })
        vi.useRealTimers()

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskResponse>(res)
        assertDefined(body.templateId)
        expect(body.id).toBe(task.id)
        expect(body.number).toBe(task.number)
        expect(normalizeRecurringTask(body)).toEqual(
          normalizeRecurringTask({
            ...withoutLinkSync(task),
            dueDate: '2026-04-01',
            occurrenceDate: '2026-04-01',
            templateId: body.templateId,
            recurrenceRule: {
              id: 'ignored',
              type: 'weekly',
              interval: 1,
              daysOfWeek: [1, 3, 5],
              dayOfMonth: null,
            },
          }),
        )
      })

      it("seeds the template from this same request's field edits, not the pre-PATCH row", async () => {
        const task = await createTask('Old title')

        const res = await app.request(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: 'New title',
            dueDate: '2026-06-01',
            recurrenceRule: { type: 'daily', interval: 1 },
          }),
        })

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskResponse>(res)
        assertDefined(body.templateId)
        expect(normalizeRecurringTask(body)).toEqual(
          normalizeRecurringTask({
            ...withoutLinkSync(task),
            title: 'New title',
            dueDate: '2026-06-01',
            occurrenceDate: '2026-06-01',
            templateId: body.templateId,
            recurrenceRule: {
              id: 'ignored',
              type: 'daily',
              interval: 1,
              daysOfWeek: null,
              dayOfMonth: null,
            },
          }),
        )

        assertDefined(body.recurrenceRule)
        const [template] = await db
          .select()
          .from(recurringTaskTemplates)
          .where(eq(recurringTaskTemplates.id, body.templateId))
        assertDefined(template)
        expect(normalizeTemplate(template)).toEqual({
          id: 'ID',
          title: 'New title',
          description: null,
          projectId: null,
          parentId: null,
          context: 'personal',
          recurrenceRuleId: body.recurrenceRule.id,
          startOffsetDays: null,
          anchorDate: '2026-06-01',
          lastGeneratedDate: null,
          enabled: true,
          createdAt: 'TIMESTAMP',
          updatedAt: 'TIMESTAMP',
        })
      })

      async function patchRecurrenceOnTemplateLinkedTask(
        recurrenceRule: unknown,
      ) {
        const task = await createRecurringTask('Recurring', {
          type: 'daily',
          interval: 1,
        })
        assertDefined(task.templateId)

        return app.request(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ recurrenceRule }),
        })
      }

      it('returns 400 when setting a new recurrence rule on a task already linked to a template', async () => {
        const res = await patchRecurrenceOnTemplateLinkedTask({
          type: 'weekly',
          interval: 1,
          daysOfWeek: [1],
        })

        expect(res.status).toBe(400)
        expect(await jsonBody<{ error: string }>(res)).toEqual({
          error: 'Cannot edit recurrence on a task generated from a template',
        })
      })

      it('returns 400 when clearing recurrence on a task already linked to a template', async () => {
        const res = await patchRecurrenceOnTemplateLinkedTask(null)

        expect(res.status).toBe(400)
        expect(await jsonBody<{ error: string }>(res)).toEqual({
          error: 'Cannot edit recurrence on a task generated from a template',
        })
      })

      it('removes a legacy directly-owned recurrence rule when set to null, deleting the orphaned rule', async () => {
        const task = await createTask('Recurring')
        const rule = await attachLegacyRecurrenceRule(task.id, {
          type: 'daily',
          interval: 1,
        })

        const res = await app.request(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ recurrenceRule: null }),
        })

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskResponse>(res)
        expect(body.recurrenceRuleId).toBeNull()
        expect(body.recurrenceRule).toBeNull()

        expect(
          await db
            .select()
            .from(recurrenceRules)
            .where(eq(recurrenceRules.id, rule.id)),
        ).toEqual([])
      })

      it('removes a legacy directly-owned recurrence rule when redirected into a new template, deleting the orphaned rule', async () => {
        const task = await createTask('Recurring')
        const rule = await attachLegacyRecurrenceRule(task.id, {
          type: 'daily',
          interval: 1,
        })

        const res = await app.request(`/api/tasks/${task.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recurrenceRule: { type: 'weekly', interval: 1, daysOfWeek: [1] },
          }),
        })

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskResponse>(res)
        assertDefined(body.templateId)

        expect(
          await db
            .select()
            .from(recurrenceRules)
            .where(eq(recurrenceRules.id, rule.id)),
        ).toEqual([])
      })
    })

    describe('GET /api/tasks/:id with recurrence rule', () => {
      it('includes recurrence rule derived from the linked template', async () => {
        const task = await createRecurringTask('Recurring', {
          type: 'monthly',
          interval: 1,
          dayOfMonth: 15,
        })
        assertDefined(task.templateId)
        assertDefined(task.occurrenceDate)

        const res = await app.request(`/api/tasks/${task.id}`)

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskResponse>(res)
        expect(body).toEqual({
          ...withoutLinkSync(task),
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

      it('prefers the rule from a linked template over a legacy directly-owned rule when both are set', async () => {
        const task = await createTask('Recurring')
        await attachLegacyRecurrenceRule(task.id, {
          type: 'daily',
          interval: 1,
        })

        const templateRule = firstOrThrow(
          await db
            .insert(recurrenceRules)
            .values({ type: 'weekly', interval: 1, daysOfWeek: [2] })
            .returning(),
        )
        const template = firstOrThrow(
          await db
            .insert(recurringTaskTemplates)
            .values({
              title: 'Template title',
              anchorDate: '2026-03-01',
              recurrenceRuleId: templateRule.id,
            })
            .returning(),
        )
        await db
          .update(tasks)
          .set({ templateId: template.id, occurrenceDate: '2026-03-01' })
          .where(eq(tasks.id, task.id))

        const res = await app.request(`/api/tasks/${task.id}`)

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskResponse>(res)
        expect(body.recurrenceRule).toEqual({
          id: templateRule.id,
          type: 'weekly',
          interval: 1,
          daysOfWeek: [2],
          dayOfMonth: null,
        })
      })
    })

    describe('GET /api/tasks with recurrence rule', () => {
      it('includes recurrence rule derived from the linked template in the list response', async () => {
        const task = await createRecurringTask('Recurring', {
          type: 'monthly',
          interval: 1,
          dayOfMonth: 15,
        })
        assertDefined(task.templateId)
        assertDefined(task.occurrenceDate)

        const res = await app.request(
          '/api/tasks?view=full&context=all&status=all&limit=unlimited',
        )

        expect(res.status).toBe(200)
        const body = await jsonBody<TaskListItemResponse[]>(res)
        const item = body.find((t) => t.id === task.id)
        assertDefined(item)
        expect(normalizeRecurringTask(item)).toEqual(
          normalizeRecurringTask(toListItemResponse(task)),
        )
      })
    })
  })
})
