import { formatWho } from '#components/task/activity-header'
import type { TaskDetail } from '#hooks/use-tasks'
import { formatMonthDay, formatRelativeTime } from '#lib/format'

export function TaskDetailDates({
  createdAt,
  updatedAt,
  createdBy,
}: Pick<TaskDetail, 'createdAt' | 'updatedAt' | 'createdBy'>) {
  // The user's own tasks don't name the user.
  const by =
    createdBy == null || createdBy.kind === 'human'
      ? ''
      : ` by ${formatWho(createdBy)}`

  return (
    <p className="pt-3 font-mono text-xs leading-4.5 text-muted-foreground max-md:pb-3 max-md:leading-4">
      {`opened ${formatMonthDay(new Date(createdAt), new Date())}${by}, updated ${formatRelativeTime(updatedAt)}`}
    </p>
  )
}
