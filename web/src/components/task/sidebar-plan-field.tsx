import { useMemo } from 'react'

import type { PlanValue } from '#components/task/create-task-modal-fields'
import { PlanTabStrip } from '#components/task/plan-tab-strip'
import { SidebarField } from '#components/task/sidebar-field'
import type { TaskPriority } from '#hooks/use-priority-settings'
import { useTaskPlan } from '#hooks/use-queues'
import { useUpdateTask } from '#hooks/use-tasks'
import { formatLocalDate } from '#lib/date-range'
import { ordinal } from '#lib/format'

export function SidebarPlanField({
  taskId,
  priority,
  save,
  savePriority,
  failure,
}: {
  taskId: string
  priority: TaskPriority
  save: (saving: Promise<unknown>) => void
  /** Saving a plan also gives an unsorted task a priority. */
  savePriority: (saving: Promise<unknown>) => void
  failure?: string | undefined
}) {
  const date = useMemo(() => formatLocalDate(new Date()), [])
  const { plan, position, setPlan, isLoading } = useTaskPlan(taskId, date)
  const updateTask = useUpdateTask()

  const handleChange = (next: PlanValue | '') => {
    const saving = setPlan(next)
    if (saving != null) save(saving)
    if (next !== '' && priority === null) {
      savePriority(
        updateTask.mutateAsync({ id: taskId, input: { priority: 0 } }),
      )
    }
  }

  return (
    <SidebarField label="plan" failure={failure}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <PlanTabStrip
          value={plan}
          onChange={handleChange}
          disabled={isLoading}
          noneLabel="none"
        />
        {position != null && (
          <span className="text-xs/4 text-muted-foreground-strong">
            {ordinal(position.index + 1)} of {position.total}
          </span>
        )}
      </div>
    </SidebarField>
  )
}
