import { Button } from '@fohte/ui/button'

import { TaskChecklistGroup } from '#components/task/task-checklist-group'
import type { ChecklistItemList } from '#components/task/task-checklist-item-row'
import { TaskStepGroup } from '#components/task/task-step-group'
import { TaskSubtaskStepRow } from '#components/task/task-subtask-step-row'
import type { TaskChecklist } from '#hooks/use-task-checklists'

/** The checklists and then the subtasks, as one list. */
export function TaskStepsList({
  load,
  checklists,
  list,
  onRetry,
}: {
  load: 'loading' | 'failed' | 'ready'
  checklists: TaskChecklist[]
  list: ChecklistItemList
  onRetry: () => void
}) {
  if (load === 'loading') {
    return (
      <p
        role="status"
        className="flex min-h-10 items-center font-mono text-xs leading-4 text-muted-foreground md:min-h-7.5"
      >
        loading…
      </p>
    )
  }

  if (load === 'failed') {
    return (
      <p
        role="alert"
        className="flex min-h-10 flex-wrap items-center gap-x-3 font-mono text-xs leading-4 text-muted-foreground-strong md:min-h-7.5"
      >
        Could not load steps.
        <Button
          type="button"
          variant="plain"
          onClick={onRetry}
          className="min-h-10 md:min-h-7.5"
        >
          <span className="text-foreground underline underline-offset-4">
            retry
          </span>
        </Button>
      </p>
    )
  }

  const checklistIds = checklists.map((checklist) => checklist.id)
  const { subtasks } = list

  return (
    <div>
      {checklists.map((checklist) => (
        <TaskChecklistGroup
          key={checklist.id}
          list={list}
          checklist={checklist}
          checklistIds={checklistIds}
        />
      ))}
      {subtasks.length > 0 && (
        <TaskStepGroup
          label="subtasks"
          name="subtasks"
          count={{
            completed: subtasks.filter((task) => task.status === 'completed')
              .length,
            total: subtasks.length,
          }}
          progressBar
        >
          {subtasks.map((task) => (
            <TaskSubtaskStepRow key={task.id} task={task} />
          ))}
        </TaskStepGroup>
      )}
    </div>
  )
}
