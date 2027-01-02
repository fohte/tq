import { Panel } from '@fohte/ui/panel'

import { TaskRowAppearance } from '#components/task/task-row-appearance'
import type { LinkedTaskSummary } from '#hooks/use-tasks'

export function TaskBlockingSection({
  blocking,
}: {
  blocking: LinkedTaskSummary[]
}) {
  if (blocking.length === 0) return null

  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-mono text-2xs text-muted-foreground-faint">
        blocking
      </span>
      <Panel padding="none">
        {blocking.map((task) => (
          <TaskRowAppearance key={task.id} task={task} />
        ))}
      </Panel>
    </div>
  )
}
