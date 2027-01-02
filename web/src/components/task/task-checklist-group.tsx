import { Button } from '@fohte/ui/button'
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react'
import { ResultAsync } from 'neverthrow'
import { useState } from 'react'

import {
  type ChecklistItemList,
  ChecklistItemRows,
} from '#components/task/task-checklist-item-row'
import { TaskStepGroup } from '#components/task/task-step-group'
import { ActionsMenu } from '#components/ui/actions-menu'
import { DeleteConfirmDialog } from '#components/ui/delete-confirm-dialog'
import { InlineNameInput } from '#components/ui/inline-name-input'
import {
  type TaskChecklist,
  useDeleteTaskChecklist,
  useReorderTaskChecklists,
  useUpdateTaskChecklist,
} from '#hooks/use-task-checklists'
import { countChecklistLeaves } from '#lib/task-checklist-tree'

export function TaskChecklistGroup({
  list,
  checklist,
  checklistIds,
}: {
  list: ChecklistItemList
  checklist: TaskChecklist
  /** Every checklist of the task, in order. */
  checklistIds: string[]
}) {
  const [editingName, setEditingName] = useState(false)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const updateChecklist = useUpdateTaskChecklist(list.taskId)
  const reorderChecklists = useReorderTaskChecklists(list.taskId)
  const deleteChecklist = useDeleteTaskChecklist(list.taskId)
  const index = checklistIds.indexOf(checklist.id)

  const moveTo = (to: number) => {
    const reordered = checklistIds.filter((id) => id !== checklist.id)
    reordered.splice(to, 0, checklist.id)
    reorderChecklists.mutate(reordered)
  }

  const saveName = async (value: string) => {
    const name = value || null
    if (name === checklist.name) return true
    return ResultAsync.fromPromise(
      updateChecklist.mutateAsync({
        checklistId: checklist.id,
        input: { name },
      }),
      (error) => error,
    ).match(
      () => true,
      () => false,
    )
  }

  return (
    <TaskStepGroup
      label={checklist.name ?? 'checklist'}
      name={checklist.name}
      nameEditor={
        editingName ? (
          <InlineNameInput
            label="Checklist name"
            defaultValue={checklist.name ?? ''}
            variant="label"
            onSave={saveName}
            onClose={() => {
              setEditingName(false)
            }}
          />
        ) : undefined
      }
      count={countChecklistLeaves(checklist.items)}
      progressBar={checklist.name != null}
      errors={[
        ...(reorderChecklists.isError
          ? ['Could not save this checklist.']
          : []),
        ...(deleteChecklist.isError
          ? ['Could not delete this checklist.']
          : []),
      ]}
      menu={
        <ActionsMenu
          aria-label="Checklist actions"
          desktopTriggerLayout="detail-row"
          mobileTriggerLayout="detail-row"
          items={[
            {
              icon: <Pencil className="size-4" />,
              label: checklist.name == null ? 'add name' : 'rename',
              onClick: () => {
                setEditingName(true)
              },
            },
            ...(index > 0
              ? [
                  {
                    icon: <ArrowUp className="size-4" />,
                    label: 'move up',
                    onClick: () => {
                      moveTo(index - 1)
                    },
                  },
                ]
              : []),
            ...(index < checklistIds.length - 1
              ? [
                  {
                    icon: <ArrowDown className="size-4" />,
                    label: 'move down',
                    onClick: () => {
                      moveTo(index + 1)
                    },
                  },
                ]
              : []),
            {
              icon: <Trash2 className="size-4" />,
              label: 'delete…',
              onClick: () => {
                setDeleteDialogOpen(true)
              },
              destructive: true,
            },
          ]}
        />
      }
    >
      <ChecklistItemRows
        list={list}
        checklistId={checklist.id}
        items={checklist.items}
      />
      <div className="font-mono text-xs leading-4">
        <Button
          type="button"
          variant="plain"
          onClick={() => {
            list.onStartAdding(checklist.id, null)
          }}
          className="flex min-h-10 w-full justify-start md:min-h-7.5"
        >
          <span aria-hidden="true" className="w-6 shrink-0 text-left">
            +
          </span>
          add item
        </Button>
      </div>
      <DeleteConfirmDialog
        title="Delete checklist"
        description="Are you sure you want to delete this checklist and all its items? This action cannot be undone."
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={() => {
          deleteChecklist.mutate(checklist.id)
        }}
      />
    </TaskStepGroup>
  )
}
