import { TaskStepRow } from '#components/task/task-step-row'
import { InlineNameInput } from '#components/ui/inline-name-input'
import { useCreateTaskChecklistItem } from '#hooks/use-task-checklists'
import { isSaved } from '#lib/is-saved'

export function ChecklistItemComposer({
  taskId,
  checklistId,
  parentItemId,
  depth,
  request,
  onClose,
}: {
  taskId: string
  checklistId: string
  parentItemId: string | null
  depth: number
  /** Changes each time the field is asked for again. */
  request: number
  onClose: () => void
}) {
  const createItem = useCreateTaskChecklistItem(taskId)

  const save = async (content: string) => {
    if (content === '') return true
    return isSaved(
      createItem.mutateAsync({
        checklistId,
        input: {
          content,
          ...(parentItemId == null ? {} : { parentItemId }),
        },
      }),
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
        focusRequest={request}
        onSave={save}
        onClose={onClose}
      />
    </TaskStepRow>
  )
}
