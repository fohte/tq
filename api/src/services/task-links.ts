import { and, eq, inArray, or, sql } from 'drizzle-orm'

import { db, type DbTransaction } from '#db/connection'
import {
  taskComments,
  taskLinkExclusions,
  taskLinks,
  taskPages,
  tasks,
} from '#db/schema'
import { matchByIdOrNumber } from '#lib/drizzle-utils'
import type { NumericOrId } from '#lib/numeric-id'
import { selectTaskListRows, type TaskListRow } from '#routes/tasks/list-query'
import {
  dedupeRefs,
  extractMentionedTaskRefs,
} from '#services/task-link-references'

interface LinkedTaskSummary {
  id: string
  number: number
  title: string
  status: 'todo' | 'completed'
}

// Shared with other task-join queries (e.g. agent session links) that need
// the same lightweight task shape without pulling every task column.
export const taskSummaryColumns = {
  id: tasks.id,
  number: tasks.number,
  title: tasks.title,
  status: tasks.status,
}

type RefSource =
  | { kind: 'description' }
  | { kind: 'page'; id: string; title: string }
  | { kind: 'comment'; id: string }

type UnresolvedRef = NumericOrId & { sources: RefSource[] }

export interface TaskLinkSyncResult {
  // All current links are needed by callers that publish link-change events.
  outgoing: LinkedTaskSummary[]
  // Links that did not exist before this sync.
  added: LinkedTaskSummary[]
  // Refs extracted from the synced text that didn't match any existing task.
  unresolvedRefs: UnresolvedRef[]
}

// Serializes link writes per source task until the transaction ends.
async function lockTaskLinks(
  tx: DbTransaction,
  sourceTaskId: string,
): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${sourceTaskId}))`)
}

// Removes the links between two tasks in both directions. Syncs leave a removed
// link out while its source keeps mentioning the target. Returns false if the
// tasks were not linked.
export async function unlinkTasks(
  taskId: string,
  linkedTaskId: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    // A fixed order keeps two opposite unlink requests from deadlocking.
    for (const id of [taskId, linkedTaskId].sort()) {
      await lockTaskLinks(tx, id)
    }

    const removed = await tx
      .delete(taskLinks)
      .where(
        or(
          and(
            eq(taskLinks.sourceTaskId, taskId),
            eq(taskLinks.targetTaskId, linkedTaskId),
          ),
          and(
            eq(taskLinks.sourceTaskId, linkedTaskId),
            eq(taskLinks.targetTaskId, taskId),
          ),
        ),
      )
      .returning({
        sourceTaskId: taskLinks.sourceTaskId,
        targetTaskId: taskLinks.targetTaskId,
      })
    if (removed.length === 0) return false

    await tx.insert(taskLinkExclusions).values(removed).onConflictDoNothing()
    return true
  })
}

// Returns the mentioned `targets` that the user has not unlinked. Exclusions
// for targets no longer mentioned are deleted, so writing the mention again
// restores the link.
async function applyLinkExclusions(
  tx: DbTransaction,
  sourceTaskId: string,
  targets: LinkedTaskSummary[],
): Promise<LinkedTaskSummary[]> {
  const excludedTargetIds = new Set(
    (
      await tx
        .select({ targetTaskId: taskLinkExclusions.targetTaskId })
        .from(taskLinkExclusions)
        .where(eq(taskLinkExclusions.sourceTaskId, sourceTaskId))
    ).map(({ targetTaskId }) => targetTaskId),
  )

  const mentionedIds = new Set(targets.map((t) => t.id))
  const staleExclusionIds = [...excludedTargetIds].filter(
    (id) => !mentionedIds.has(id),
  )
  if (staleExclusionIds.length > 0) {
    await tx
      .delete(taskLinkExclusions)
      .where(
        and(
          eq(taskLinkExclusions.sourceTaskId, sourceTaskId),
          inArray(taskLinkExclusions.targetTaskId, staleExclusionIds),
        ),
      )
  }

  return targets.filter((t) => !excludedTargetIds.has(t.id))
}

// Recomputes every outgoing link for `sourceTaskId` from scratch by
// re-scanning all of its body text (description + pages + comments), since a
// mention can be removed from one field while still present in another.
export async function syncTaskLinks(
  sourceTaskId: string,
): Promise<TaskLinkSyncResult> {
  return db.transaction(async (tx) => {
    // Without this lock, concurrent syncs collide on the primary key, and a sync
    // racing `unlinkTasks` can re-insert the link being removed.
    await lockTaskLinks(tx, sourceTaskId)

    const [task, pages, comments] = await Promise.all([
      tx.query.tasks.findFirst({ where: eq(tasks.id, sourceTaskId) }),
      tx
        .select({
          id: taskPages.id,
          title: taskPages.title,
          content: taskPages.content,
          format: taskPages.format,
        })
        .from(taskPages)
        .where(eq(taskPages.taskId, sourceTaskId)),
      tx
        .select({ id: taskComments.id, content: taskComments.content })
        .from(taskComments)
        .where(eq(taskComments.taskId, sourceTaskId)),
    ])

    // The task may already be gone (e.g. deleted concurrently); its links
    // were removed by the FK cascade, so there's nothing left to sync.
    if (!task) return { outgoing: [], added: [], unresolvedRefs: [] }

    // HTML pages are excluded: their markup can contain numeric character
    // references (e.g. `&#47;`) that MENTION_PATTERN would misread as a task
    // mention.
    const fields: { source: RefSource; text: string }[] = [
      { source: { kind: 'description' }, text: task.description ?? '' },
      ...pages
        .filter((p) => p.format !== 'html')
        .map((p) => ({
          source: { kind: 'page' as const, id: p.id, title: p.title },
          text: p.content,
        })),
      ...comments.map((c) => ({
        source: { kind: 'comment' as const, id: c.id },
        text: c.content,
      })),
    ]
    // Each field is parsed separately (not joined into one string first):
    // joining would let e.g. an unterminated inline-code backtick ending one
    // field pair up with a closing backtick that starts the next, masking a
    // real mention in the next field as code (see the "unterminated
    // backtick" case in task-links.integration.test.ts). Refs are still
    // deduped across fields via `dedupeRefs`, not just within each one.
    const fieldRefs = await Promise.all(
      fields.map(async (field) => ({
        source: field.source,
        refs: await extractMentionedTaskRefs(field.text),
      })),
    )
    const refs = dedupeRefs(fieldRefs.flatMap((f) => f.refs)).filter((ref) =>
      ref.kind === 'number'
        ? ref.value !== task.number
        : ref.value !== sourceTaskId,
    )

    const targets =
      refs.length > 0
        ? await tx
            .select(taskSummaryColumns)
            .from(tasks)
            .where(matchByIdOrNumber(tasks, refs))
        : []

    const links = await applyLinkExclusions(tx, sourceTaskId, targets)

    const existingTargetIds = new Set(
      (
        await tx
          .select({ targetTaskId: taskLinks.targetTaskId })
          .from(taskLinks)
          .where(eq(taskLinks.sourceTaskId, sourceTaskId))
      ).map(({ targetTaskId }) => targetTaskId),
    )

    await tx.delete(taskLinks).where(eq(taskLinks.sourceTaskId, sourceTaskId))
    if (links.length > 0) {
      await tx
        .insert(taskLinks)
        .values(links.map((t) => ({ sourceTaskId, targetTaskId: t.id })))
    }

    const resolvedNumbers = new Set(targets.map((t) => t.number))
    const resolvedIds = new Set(targets.map((t) => t.id))
    const unresolvedRefs: UnresolvedRef[] = refs
      .filter((ref) =>
        ref.kind === 'number'
          ? !resolvedNumbers.has(ref.value)
          : !resolvedIds.has(ref.value),
      )
      .map((ref) => ({
        ...ref,
        sources: fieldRefs
          .filter((f) =>
            f.refs.some((r) => r.kind === ref.kind && r.value === ref.value),
          )
          .map((f) => f.source),
      }))

    return {
      outgoing: [...links].sort((a, b) => a.number - b.number),
      added: links
        .filter((target) => !existingTargetIds.has(target.id))
        .sort((a, b) => a.number - b.number),
      unresolvedRefs,
    }
  })
}

export interface TaskLinkRows {
  outgoing: TaskListRow[]
  incoming: TaskListRow[]
}

export async function getTaskLinkRows(taskId: string): Promise<TaskLinkRows> {
  const [outgoing, incoming] = await Promise.all([
    selectTaskListRows()
      .innerJoin(taskLinks, eq(taskLinks.targetTaskId, tasks.id))
      .where(eq(taskLinks.sourceTaskId, taskId))
      .orderBy(tasks.number),
    selectTaskListRows()
      .innerJoin(taskLinks, eq(taskLinks.sourceTaskId, tasks.id))
      .where(eq(taskLinks.targetTaskId, taskId))
      .orderBy(tasks.number),
  ])

  return { outgoing, incoming }
}
