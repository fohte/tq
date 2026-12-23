import { eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'

import { db } from '#db/connection'
import { agentSessions, taskAgentSessions, tasks } from '#db/schema'
import {
  setChangeEventProviderSessionIds,
  setChangeEventTaskIds,
} from '#lib/change-events'
import {
  getTaskChangeEventIds,
  getTaskChecklistOwnerIds,
} from '#routes/tasks/change-event-task-ids'
import { requireTask } from '#routes/tasks/shared'
import { deleteRecurrenceRuleIfUnreferenced } from '#services/recurrence-rule-cleanup'
import { lockTaskRelationWrites } from '#services/task-relations'
import { checkUserRequestDelete } from '#services/user-request-tasks'

export const tasksDeleteApp = new Hono().delete(
  '/:id',
  requireTask,
  async (c) => {
    const existing = c.get('task')
    const id = existing.id
    const relatedTaskIdsBefore = await getTaskChangeEventIds([id])
    const checklistOwnerIds = await getTaskChecklistOwnerIds(id)

    const author = c.get('author')

    const result = await db.transaction(async (tx) => {
      await lockTaskRelationWrites(tx)
      await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(eq(tasks.id, id))
        .for('update')
      const userRequestViolation = await checkUserRequestDelete(tx, author, id)
      if (userRequestViolation !== null) {
        return { kind: 'error' as const, error: userRequestViolation }
      }
      // Reparent children to the deleted task's parent (or top-level if
      // none) before deleting, so the tree structure above the deleted task
      // is preserved. The parent is re-read from the row here rather than
      // taken from `existing` so a concurrent delete of an ancestor (which
      // takes the same row lock via its own reparent update) can't leave
      // this pointing at an already-deleted parent.
      const reparentedChildren = await tx
        .update(tasks)
        .set({
          parentId: sql`(select ${tasks.parentId} from ${tasks} where ${tasks.id} = ${id})`,
          updatedAt: new Date(),
        })
        .where(eq(tasks.parentId, id))
        .returning({ id: tasks.id })

      const providerSessionIds = await tx
        .select({
          provider: agentSessions.provider,
          sessionId: agentSessions.sessionId,
        })
        .from(taskAgentSessions)
        .innerJoin(
          agentSessions,
          eq(taskAgentSessions.agentSessionId, agentSessions.id),
        )
        .where(eq(taskAgentSessions.taskId, id))
        .orderBy(agentSessions.provider, agentSessions.sessionId)

      await tx.delete(tasks).where(eq(tasks.id, id))

      // Clean up orphaned recurrence rule
      if (existing.recurrenceRuleId != null) {
        await deleteRecurrenceRuleIfUnreferenced(tx, existing.recurrenceRuleId)
      }

      return {
        kind: 'ok' as const,
        providerSessionIds,
        reparentedChildIds: reparentedChildren.map(
          ({ id: childId }) => childId,
        ),
      }
    })

    if (result.kind === 'error') {
      return c.json({ error: result.error }, 400)
    }
    const { providerSessionIds, reparentedChildIds } = result

    const affectedTaskIdsAfter = await getTaskChangeEventIds([
      ...(existing.parentId == null ? [] : [existing.parentId]),
      ...reparentedChildIds,
    ])
    setChangeEventTaskIds(c, [
      ...new Set([
        ...relatedTaskIdsBefore,
        ...checklistOwnerIds,
        ...affectedTaskIdsAfter,
      ]),
    ])
    if (providerSessionIds.length > 0) {
      setChangeEventProviderSessionIds(c, providerSessionIds)
    }

    return c.body(null, 204)
  },
)
