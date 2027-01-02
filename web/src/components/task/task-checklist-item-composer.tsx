import { ResultAsync } from 'neverthrow'

import { TaskStepRow } from '#components/task/task-step-row'
import { InlineNameInput } from '#components/ui/inline-name-input'
import { useCreateTaskChecklistItem } from '#hooks/use-task-checklists'

export function ChecklistItemComposer({
  taskId,
  checklistId,
  parentItemId,
  depth,
  onClose,
}: {
  taskId: string
  checklistId: string
  parentItemId: string | null
  depth: number
  onClose: () => void
}) {
  const createItem = useCreateTaskChecklistItem(taskId)

  const save = async (content: string) => {
    if (content === '') return true
    return ResultAsync.fromPromise(
      createItem.mutateAsync({
        checklistId,
        input: {
          content,
          ...(parentItemId == null ? {} : { parentItemId }),
        },
      }),
      (error) => error,
    ).match(
      () => true,
      () => false,
    )
  }

  return (
    <TaskStepRow
      label="New checklist item"
      depth={depth}
      leading={
        <span
          aria-hidden="true"
          className="size-4 border border-muted-foreground"
        />
      }
    >
      <InlineNameInput
        label="Item title"
        placeholder="Item title"
        variant={depth === 0 ? 'strong' : 'body'}
        className="-my-0.5"
        onSave={save}
        onClose={onClose}
      />
    </TaskStepRow>
  )
}
