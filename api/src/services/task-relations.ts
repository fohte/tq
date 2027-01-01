import { and, desc, eq, inArray, ne, notInArray, sql } from 'drizzle-orm'
import { z } from 'zod'

import { db, type DbTransaction } from '#db/connection'
import { taskRelations, tasks } from '#db/schema'
import { selectTaskListRows, type TaskListRow } from '#routes/tasks/list-query'
import {
  type PreparedGithubBlockers,
  replaceTaskGithubBlockers,
} from '#services/task-github-blockers'

// Batch-fetches each task's latest `duplicate_of` target number, keyed by
// source id. A source can carry more than one row (old ones aren't deleted
// on reopen/reclose), so this keeps only the most recent.
export async function getDuplicateOfNumbersByTaskId(
  taskIds: string[],
): Promise<Map<string, number>> {
  if (taskIds.length === 0) return new Map()

  const rows = await db
    .selectDistinctOn([taskRelations.sourceTaskId], {
      sourceTaskId: taskRelations.sourceTaskId,
      number: tasks.number,
    })
    .from(taskRelations)
    .innerJoin(tasks, eq(tasks.id, taskRelations.targetTaskId))
    .where(
      and(
        inArray(taskRelations.sourceTaskId, taskIds),
        eq(taskRelations.type, 'duplicate_of'),
      ),
    )
    .orderBy(taskRelations.sourceTaskId, desc(taskRelations.createdAt))

  return new Map(rows.map((row) => [row.sourceTaskId, row.number]))
}

// Selects the latest `duplicate_of` target row for task detail. See
// `getDuplicateOfNumbersByTaskId` for why the most recently created relation
// wins when more than one exists.
export async function getDuplicateOfTaskRow(
  taskId: string,
): Promise<TaskListRow | null> {
  const [relation] = await db
    .select({ targetTaskId: taskRelations.targetTaskId })
    .from(taskRelations)
    .where(
      and(
        eq(taskRelations.sourceTaskId, taskId),
        eq(taskRelations.type, 'duplicate_of'),
      ),
    )
    .orderBy(desc(taskRelations.createdAt))
    .limit(1)

  if (!relation) return null

  const rows = await selectTaskListRows().where(
    eq(tasks.id, relation.targetTaskId),
  )
  return rows[0] ?? null
}

// Batch-fetches each task's `blocked_by` target numbers, keyed by source
// task id.
export async function getBlockedByNumbersByTaskId(
  taskIds: string[],
): Promise<Map<string, number[]>> {
  if (taskIds.length === 0) return new Map()

  const rows = await db
    .select({ sourceTaskId: taskRelations.sourceTaskId, number: tasks.number })
    .from(taskRelations)
    .innerJoin(tasks, eq(tasks.id, taskRelations.targetTaskId))
    .where(
      and(
        inArray(taskRelations.sourceTaskId, taskIds),
        eq(taskRelations.type, 'blocked_by'),
      ),
    )
    .orderBy(tasks.number)

  const map = new Map<string, number[]>()
  for (const row of rows) {
    const list = map.get(row.sourceTaskId) ?? []
    list.push(row.number)
    map.set(row.sourceTaskId, list)
  }
  return map
}

type Executor = typeof db | DbTransaction

// `blocked_by` target numbers of tasks that aren't completed yet, i.e. the
// blockers still preventing `taskId` from being completed.
export async function getIncompleteBlockerNumbers(
  taskId: string,
  executor: Executor,
): Promise<number[]> {
  const rows = await executor
    .select({ number: tasks.number })
    .from(taskRelations)
    .innerJoin(tasks, eq(tasks.id, taskRelations.targetTaskId))
    .where(
      and(
        eq(taskRelations.sourceTaskId, taskId),
        eq(taskRelations.type, 'blocked_by'),
        ne(tasks.status, 'completed'),
      ),
    )
    .orderBy(tasks.number)

  return rows.map((row) => row.number)
}

export interface TaskBlockedByRelationRows {
  blockedBy: TaskListRow[]
  blocking: TaskListRow[]
}

// Selects both sides of `taskId`'s `blocked_by` relations for task detail.
export async function getTaskBlockedByRelationRows(
  taskId: string,
): Promise<TaskBlockedByRelationRows> {
  const [blockedBy, blocking] = await Promise.all([
    selectTaskListRows()
      .innerJoin(taskRelations, eq(taskRelations.targetTaskId, tasks.id))
      .where(
        and(
          eq(taskRelations.sourceTaskId, taskId),
          eq(taskRelations.type, 'blocked_by'),
        ),
      )
      .orderBy(desc(taskRelations.createdAt), desc(tasks.number)),
    selectTaskListRows()
      .innerJoin(taskRelations, eq(taskRelations.sourceTaskId, tasks.id))
      .where(
        and(
          eq(taskRelations.targetTaskId, taskId),
          eq(taskRelations.type, 'blocked_by'),
        ),
      )
      .orderBy(desc(taskRelations.createdAt), desc(tasks.number)),
  ])

  return { blockedBy, blocking }
}

// When each `blocked_by` target of `taskId` was added, newest first.
export async function getBlockedByLinkTimes(
  taskId: string,
): Promise<{ id: string; createdAt: Date }[]> {
  return db
    .select({
      id: taskRelations.targetTaskId,
      createdAt: taskRelations.createdAt,
    })
    .from(taskRelations)
    .innerJoin(tasks, eq(tasks.id, taskRelations.targetTaskId))
    .where(
      and(
        eq(taskRelations.sourceTaskId, taskId),
        eq(taskRelations.type, 'blocked_by'),
      ),
    )
    .orderBy(desc(taskRelations.createdAt), desc(tasks.number))
}

// True when adding a `blocked_by` edge from `taskId` to any id in
// `candidateTargetIds` would create a cycle, i.e. `taskId` is already
// reachable from one of the candidates by following existing `blocked_by`
// edges. `UNION` (not `UNION ALL`) bounds the traversal to the graph's
// distinct nodes even if a cycle already exists, so this can't loop forever.
async function hasBlockedByCycle(
  tx: DbTransaction,
  taskId: string,
  candidateTargetIds: string[],
): Promise<boolean> {
  if (candidateTargetIds.length === 0) return false

  const rows = await tx.execute(sql`
    WITH RECURSIVE reachable AS (
      SELECT target_task_id AS id FROM ${taskRelations}
      WHERE source_task_id IN (${sql.join(candidateTargetIds, sql`, `)})
        AND type = 'blocked_by'
      UNION
      SELECT tr.target_task_id
      FROM ${taskRelations} tr
      INNER JOIN reachable r ON tr.source_task_id = r.id
      WHERE tr.type = 'blocked_by'
    )
    SELECT id FROM reachable WHERE id = ${taskId}
  `)

  return z.array(z.object({ id: z.string() })).parse(rows).length > 0
}

export type SyncBlockedByResult =
  'ok' | 'cycle' | 'github-subject-conflict' | 'github-stale-blocker'

// task 間の参照変更と project 削除を同じ advisory lock で直列化する。
export async function lockTaskRelationWrites(tx: DbTransaction): Promise<void> {
  await tx.execute(
    sql`SELECT pg_advisory_xact_lock(hashtext('task_relations:blocked_by'))`,
  )
}

// `blockedBy` は全件置換で、空配列なら全て解除する。循環検査と書き込みを同じ transaction で行う。
export async function syncTaskBlockedBy(
  taskId: string,
  blockedByIds: string[],
  githubBlockers?: PreparedGithubBlockers,
  executor?: DbTransaction,
): Promise<SyncBlockedByResult> {
  const uniqueIds = [...new Set(blockedByIds)]

  const sync = async (tx: DbTransaction): Promise<SyncBlockedByResult> => {
    if (uniqueIds.length > 0 || githubBlockers != null) {
      // 循環は複数タスクにまたがるため、全ての blockedBy 書き込みで同じ advisory lock を使う。
      await lockTaskRelationWrites(tx)
      if (await hasBlockedByCycle(tx, taskId, uniqueIds)) {
        return 'cycle'
      }
    }

    if (githubBlockers != null) {
      const blockerSync = await replaceTaskGithubBlockers(
        tx,
        taskId,
        githubBlockers,
      )
      if (blockerSync === 'subject-conflict') {
        return 'github-subject-conflict'
      }
      if (blockerSync === 'stale') {
        return 'github-stale-blocker'
      }
    }

    // Retained rows are left untouched: their `createdAt` orders the blockers.
    await tx
      .delete(taskRelations)
      .where(
        and(
          eq(taskRelations.sourceTaskId, taskId),
          eq(taskRelations.type, 'blocked_by'),
          notInArray(taskRelations.targetTaskId, uniqueIds),
        ),
      )
    if (uniqueIds.length > 0) {
      await tx
        .insert(taskRelations)
        .values(
          uniqueIds.map((targetTaskId) => ({
            sourceTaskId: taskId,
            targetTaskId,
            type: 'blocked_by' as const,
          })),
        )
        .onConflictDoNothing()
    }

    return 'ok'
  }

  return executor == null ? db.transaction(sync) : sync(executor)
}
