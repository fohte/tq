import { count, desc, eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'

import { db } from '#db/connection'
import {
  recurrenceRules,
  taskComments,
  taskPages,
  tasks,
  timeBlocks,
} from '#db/schema'
import { getPageAuthors, getTaskFieldAuthors } from '#lib/edits'
import { pageToListResponse, taskPageListSelection } from '#routes/task-pages'
import { getTaskChecklistData } from '#routes/tasks/checklist-data'
import {
  getGithubLinksByTaskId,
  getLabelNamesByTaskId,
  getRecurrenceRulesByTemplateIds,
  githubLinkToResponse,
  hydrateTaskListRows,
  requireTask,
  taskToResponse,
  timeBlockToResponse,
} from '#routes/tasks/shared'
import { getTaskFieldValuesByTaskId } from '#services/task-field-values'
import {
  getTaskGithubBlockers,
  toOpenGithubBlockerRefs,
} from '#services/task-github-blockers'
import { getMentionedTaskIds, getTaskLinkRows } from '#services/task-links'
import {
  getBlockedByLinkTimes,
  getDuplicateOfTaskRow,
  getTaskBlockedByRelationRows,
} from '#services/task-relations'
import { listTaskWaits, taskWaitToResponse } from '#services/task-waits'

// Everything shown as "waiting" on the task, newest first.
function toWaitingItems(
  waits: Awaited<ReturnType<typeof listTaskWaits>>,
  blockedBy: Awaited<ReturnType<typeof getBlockedByLinkTimes>>,
  githubBlockers: Awaited<ReturnType<typeof getTaskGithubBlockers>>,
) {
  const githubBlockerIds = new Set(githubBlockers.map((link) => link.id))
  const shownWaits = waits.filter(
    (wait) =>
      wait.githubLinkId == null ||
      // A wait on a GitHub blocker is already represented by the blocker.
      (!githubBlockerIds.has(wait.githubLinkId) &&
        (wait.resolvedAt == null || wait.acknowledgedAt == null)),
  )

  return [
    ...shownWaits
      .toReversed()
      .map((wait) => ({ type: 'wait' as const, ...wait })),
    ...blockedBy.map((task) => ({ type: 'task' as const, ...task })),
    ...githubBlockers
      .toReversed()
      .map((link) => ({ type: 'github' as const, ...link })),
  ]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map(({ type, id }) => ({ type, id }))
}

export const tasksDetailApp = new Hono().get('/:id', requireTask, async (c) => {
  const task = c.get('task')
  const id = task.id
  const templateId = task.templateId

  const relatedTasksPromise = Promise.all([
    getTaskLinkRows(id),
    task.statusReason === 'duplicate'
      ? getDuplicateOfTaskRow(id)
      : Promise.resolve(null),
    getTaskBlockedByRelationRows(id),
  ]).then(async ([taskLinkRows, duplicateOfTaskRow, blockedByRows]) => {
    const hydratedRows = await hydrateTaskListRows([
      ...taskLinkRows.outgoing,
      ...taskLinkRows.incoming,
      ...(duplicateOfTaskRow == null ? [] : [duplicateOfTaskRow]),
      ...blockedByRows.blockedBy,
      ...blockedByRows.blocking,
    ])
    let offset = 0
    const takeRows = (count: number) => {
      const rows = hydratedRows.slice(offset, offset + count)
      offset += count
      return rows
    }

    const outgoing = takeRows(taskLinkRows.outgoing.length)
    const incoming = takeRows(taskLinkRows.incoming.length)
    const duplicateOfTask =
      duplicateOfTaskRow == null ? null : (takeRows(1)[0] ?? null)
    const blockedBy = takeRows(blockedByRows.blockedBy.length)
    const blocking = takeRows(blockedByRows.blocking.length)

    return {
      links: { outgoing, incoming },
      duplicateOfTask,
      blockedBy,
      blocking,
    }
  })

  const [
    childStats,
    parentTask,
    pages,
    taskTimeBlocks,
    rule,
    githubLinksByTaskId,
    taskFieldAuthors,
    labelsByTaskId,
    githubBlockers,
    waits,
    checklistData,
    relatedTasks,
    fieldValuesByTaskId,
    blockedByLinkTimes,
    mentions,
    commentStats,
  ] = await Promise.all([
    db
      .select({
        total: count(),
        completed: count(
          sql`CASE WHEN ${tasks.status} = 'completed' THEN 1 END`,
        ),
      })
      .from(tasks)
      .where(eq(tasks.parentId, id)),
    task.parentId != null
      ? db.query.tasks.findFirst({
          where: eq(tasks.id, task.parentId),
          columns: { number: true, title: true },
        })
      : Promise.resolve(null),
    db
      .select(taskPageListSelection())
      .from(taskPages)
      .where(eq(taskPages.taskId, id))
      .orderBy(desc(taskPages.updatedAt), desc(taskPages.createdAt)),
    db
      .select()
      .from(timeBlocks)
      .where(eq(timeBlocks.taskId, id))
      .orderBy(timeBlocks.startTime),
    templateId != null
      ? getRecurrenceRulesByTemplateIds([templateId]).then(
          (rulesByTemplateId) => rulesByTemplateId.get(templateId) ?? null,
        )
      : task.recurrenceRuleId != null
        ? db.query.recurrenceRules.findFirst({
            where: eq(recurrenceRules.id, task.recurrenceRuleId),
          })
        : Promise.resolve(null),
    getGithubLinksByTaskId([id], { role: 'subject' }),
    getTaskFieldAuthors(id),
    getLabelNamesByTaskId([id]),
    getTaskGithubBlockers(id),
    listTaskWaits(id),
    getTaskChecklistData(id),
    relatedTasksPromise,
    getTaskFieldValuesByTaskId([id]),
    getBlockedByLinkTimes(id),
    getMentionedTaskIds(id),
    db
      .select({ total: count() })
      .from(taskComments)
      .where(eq(taskComments.taskId, id)),
  ])

  const pageAuthors = await getPageAuthors(pages.map((page) => page.id))

  return c.json(
    {
      ...taskToResponse(
        task,
        rule,
        githubLinksByTaskId.get(id)?.toReversed() ?? [],
        labelsByTaskId.get(id) ?? [],
        fieldValuesByTaskId.get(id) ?? [],
      ),
      titleAuthor: taskFieldAuthors.title,
      descriptionAuthor: taskFieldAuthors.description,
      createdBy: taskFieldAuthors.creator,
      commentCount: commentStats[0]?.total ?? 0,
      waiting: toWaitingItems(waits, blockedByLinkTimes, githubBlockers),
      mentions,
      parentNumber: parentTask?.number ?? null,
      parentTitle: parentTask?.title ?? null,
      childCompletionCount: {
        total: childStats[0]?.total ?? 0,
        completed: childStats[0]?.completed ?? 0,
      },
      pages: pages.map((page) =>
        pageToListResponse(page, pageAuthors.get(page.id) ?? null),
      ),
      timeBlocks: taskTimeBlocks.map(timeBlockToResponse),
      links: relatedTasks.links,
      labels: labelsByTaskId.get(id) ?? [],
      duplicateOfNumber: relatedTasks.duplicateOfTask?.number ?? null,
      duplicateOfTask: relatedTasks.duplicateOfTask,
      blockedBy: relatedTasks.blockedBy,
      blocking: relatedTasks.blocking,
      githubBlockers: githubBlockers.map(githubLinkToResponse),
      blockedByGithubRefs: toOpenGithubBlockerRefs(githubBlockers),
      ...(waits.some((wait) => wait.resolvedAt == null)
        ? { hasUnresolvedWait: true }
        : {}),
      ...(waits.length > 0 ? { waits: waits.map(taskWaitToResponse) } : {}),
      ...checklistData,
    },
    200,
  )
})
