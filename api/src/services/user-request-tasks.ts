import { and, eq } from 'drizzle-orm'

import type { DbTransaction } from '#db/connection'
import { labels, taskLabels, tasks } from '#db/schema'
import type { Author } from '#lib/author'
import type { TaskStatusReason } from '#schemas/task'

// Tasks with this label record work the user asked for, so an LLM must not
// drop them on its own. Each check returns the refusal message, or null.
const USER_REQUEST_LABEL = 'user-request'

const ASK_USER =
  'If the user agreed to drop this request, ask the user to close the task in the web app.'

async function hasUserRequestLabel(
  tx: DbTransaction,
  taskId: string,
): Promise<boolean> {
  const rows = await tx
    .select({ labelId: labels.id })
    .from(taskLabels)
    .innerJoin(labels, eq(taskLabels.labelId, labels.id))
    .where(
      and(eq(taskLabels.taskId, taskId), eq(labels.name, USER_REQUEST_LABEL)),
    )
  return rows.length > 0
}

export async function checkUserRequestClose(
  tx: DbTransaction,
  author: Author,
  taskId: string,
  statusReason: TaskStatusReason | null,
  duplicateTargetId: string | undefined,
): Promise<string | null> {
  if (
    author.kind !== 'llm' ||
    (statusReason !== 'not_planned' && statusReason !== 'duplicate') ||
    !(await hasUserRequestLabel(tx, taskId))
  ) {
    return null
  }

  if (statusReason === 'not_planned') {
    return `Tasks labeled "${USER_REQUEST_LABEL}" cannot be closed as not_planned by an LLM author. ${ASK_USER}`
  }

  if (duplicateTargetId !== undefined) {
    // Locked so the target cannot be closed or lose the label before commit.
    const [target] = await tx
      .select({ status: tasks.status })
      .from(tasks)
      .where(eq(tasks.id, duplicateTargetId))
      .for('update')
    if (
      target?.status === 'todo' &&
      (await hasUserRequestLabel(tx, duplicateTargetId))
    ) {
      return null
    }
  }

  return `Tasks labeled "${USER_REQUEST_LABEL}" can be closed as duplicate by an LLM author only when duplicateOfTaskId points to a todo task that also has the "${USER_REQUEST_LABEL}" label. ${ASK_USER}`
}

export async function checkUserRequestLabelRemoval(
  tx: DbTransaction,
  author: Author,
  taskId: string,
  nextLabelNames: string[],
): Promise<string | null> {
  if (
    author.kind !== 'llm' ||
    nextLabelNames.includes(USER_REQUEST_LABEL) ||
    !(await hasUserRequestLabel(tx, taskId))
  ) {
    return null
  }
  return `An LLM author cannot remove the "${USER_REQUEST_LABEL}" label from a task. ${ASK_USER}`
}

export async function checkUserRequestDelete(
  tx: DbTransaction,
  author: Author,
  taskId: string,
): Promise<string | null> {
  if (author.kind !== 'llm' || !(await hasUserRequestLabel(tx, taskId))) {
    return null
  }
  return `An LLM author cannot delete a task labeled "${USER_REQUEST_LABEL}". ${ASK_USER}`
}

// Covers deleting and renaming the label itself.
export function checkUserRequestLabelChange(
  author: Author,
  labelName: string,
): string | null {
  if (author.kind !== 'llm' || labelName !== USER_REQUEST_LABEL) return null
  return `An LLM author cannot delete or rename the "${USER_REQUEST_LABEL}" label. ${ASK_USER}`
}
