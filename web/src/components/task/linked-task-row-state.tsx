import { Circle } from 'lucide-react'

import { TaskStatusGlyph } from '#components/task/status-icon'
import type { LinkedTaskSummary } from '#hooks/use-tasks'

/** How a row of another task shows whether that task is completed. */
export function linkedTaskRowState(task: LinkedTaskSummary) {
  const completed = task.status === 'completed'

  return {
    icon: completed ? (
      <TaskStatusGlyph status={task.status} statusReason={task.statusReason} />
    ) : (
      <Circle className="size-4" aria-hidden="true" />
    ),
    iconTone: completed ? undefined : ('strong' as const),
    struck: completed,
  }
}
