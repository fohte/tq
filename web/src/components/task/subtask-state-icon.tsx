import { Circle } from 'lucide-react'

import { TaskStatusGlyph } from '#components/task/status-icon'
import { TaskWaitingIcon } from '#components/task/task-waiting-icon'
import type { Task } from '#hooks/use-tasks'

export function SubtaskStateIcon({ task }: { task: Task }) {
  if (task.status === 'completed') {
    return (
      <TaskStatusGlyph status={task.status} statusReason={task.statusReason} />
    )
  }
  if (task.hasUnresolvedWait) {
    return (
      <span className="contents text-foreground">
        <TaskWaitingIcon />
      </span>
    )
  }
  return <Circle className="text-muted-foreground-strong" aria-hidden="true" />
}
