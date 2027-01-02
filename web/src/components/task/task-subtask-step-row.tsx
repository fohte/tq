import { Link } from '@tanstack/react-router'
import { Circle } from 'lucide-react'

import { TaskStatusGlyph } from '#components/task/status-icon'
import { TaskStepRow } from '#components/task/task-step-row'
import { TaskWaitingIcon } from '#components/task/task-waiting-icon'
import type { Task } from '#hooks/use-tasks'
import { formatShortDate, isTaskOverdue } from '#lib/task-due-date'
import { cn } from '#lib/utils'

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

// The one fact a subtask keeps at its right edge.
function subtaskFact(task: Task) {
  const due = task.dueDate
  if (due != null && isTaskOverdue(task)) {
    return { text: formatShortDate(due), urgent: true }
  }
  const followUp = (task.waits ?? [])
    .filter((wait) => wait.resolvedAt == null)
    .map((wait) => wait.followUpDate)
    .sort()[0]
  if (followUp != null) {
    return {
      text: `follow up ${formatShortDate(followUp)}`,
      urgent: isTaskOverdue({ status: 'todo', dueDate: followUp }),
    }
  }
  return {
    text: due != null ? formatShortDate(due) : `#${String(task.number)}`,
    urgent: false,
  }
}

export function TaskSubtaskStepRow({ task }: { task: Task }) {
  const fact = subtaskFact(task)

  return (
    <TaskStepRow
      label={`Subtask #${String(task.number)}`}
      leading={<SubtaskStateIcon task={task} />}
      side={
        <span className={cn(fact.urgent && 'text-primary')}>{fact.text}</span>
      }
      // As wide as the menu of a checklist item, to line up the right edges.
      trailing={<span aria-hidden="true" className="w-6.5 shrink-0" />}
    >
      <Link
        to="/tasks/$taskId"
        params={{ taskId: task.id }}
        className={cn(
          'block text-sm leading-5 wrap-anywhere after:absolute after:inset-0 after:z-1',
          task.status === 'completed'
            ? 'text-muted-foreground line-through'
            : 'text-foreground/85',
        )}
      >
        {task.title}
      </Link>
    </TaskStepRow>
  )
}
