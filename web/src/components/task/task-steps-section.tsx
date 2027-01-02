import { useRef, useState } from 'react'

import { CreateTaskModal } from '#components/task/create-task-modal'
import { LinkExistingTaskMenu } from '#components/task/link-existing-task-menu'
import type { AddingChecklistItem } from '#components/task/task-checklist-item-row'
import { TaskStepsList } from '#components/task/task-steps-list'
import { DetailListAddRow } from '#components/ui/detail-list-add-row'
import {
  useCreateTaskChecklist,
  useTaskChecklists,
} from '#hooks/use-task-checklists'
import type { Task, TaskDetail } from '#hooks/use-tasks'
import { allTasksFilter, useTaskList } from '#hooks/use-tasks'
import { getTaskDetailTabCounts } from '#lib/task-detail-tabs'

/** Held above the `+` rows, so that an addition outlives a move between them. */
export function useTaskSteps(
  task: TaskDetail,
  /** Replaces the fetched subtasks, for tests and stories. */
  subtasks?: Task[],
) {
  const checklists = useTaskChecklists(task.id)
  const subtaskQuery = useTaskList(
    { ...allTasksFilter, parentId: task.id },
    { enabled: subtasks == null },
  )
  const createChecklist = useCreateTaskChecklist(task.id)
  // A field that failed to save stays open while another one is typed in.
  const [adding, setAdding] = useState<AddingChecklistItem[]>([])
  const requestRef = useRef(0)
  const [subtaskModalOpen, setSubtaskModalOpen] = useState(false)
  const [linkMenuOpen, setLinkMenuOpen] = useState(false)
  const [linkFailed, setLinkFailed] = useState(false)

  const samePlace =
    (checklistId: string, parentItemId: string | null) =>
    (field: AddingChecklistItem) =>
      field.checklistId === checklistId && field.parentItemId === parentItemId

  const startAdding = (checklistId: string, parentItemId: string | null) => {
    requestRef.current += 1
    const request = requestRef.current
    const isHere = samePlace(checklistId, parentItemId)
    setAdding((fields) => [
      ...fields.filter((field) => !isHere(field)),
      {
        checklistId,
        parentItemId,
        request,
        generation: fields.find(isHere)?.generation ?? 0,
      },
    ])
  }

  const closeAdding = (closed: AddingChecklistItem) => {
    const isHere = samePlace(closed.checklistId, closed.parentItemId)
    setAdding((fields) =>
      fields.flatMap((field) => {
        if (!isHere(field)) return [field]
        // Asked for again while the field was saving: leave an empty one open.
        return field.request === closed.request
          ? []
          : [{ ...field, generation: field.generation + 1 }]
      }),
    )
  }

  const subtasksPending = subtasks == null && subtaskQuery.isPending
  const checklistsFailed = checklists.data == null && checklists.isError
  const subtasksFailed =
    subtasks == null && subtaskQuery.data == null && subtaskQuery.isError
  const load: 'loading' | 'failed' | 'ready' =
    checklists.isPending || subtasksPending
      ? 'loading'
      : checklistsFailed || subtasksFailed
        ? 'failed'
        : 'ready'
  const shownSubtasks = subtasks ?? subtaskQuery.categorized.all
  const count = getTaskDetailTabCounts(task).steps
  // A retry goes back to pending, which must not fold away the section it is in.
  const failedBefore =
    (checklists.data == null && checklists.errorUpdateCount > 0) ||
    (subtasks == null &&
      subtaskQuery.data == null &&
      subtaskQuery.errorUpdateCount > 0)
  const retry = () => {
    if (checklistsFailed) void checklists.refetch()
    if (subtasksFailed) void subtaskQuery.refetch()
  }

  return {
    count,
    // A checklist without items is a step too, which `count` cannot tell.
    isPresent:
      failedBefore ||
      (checklists.data?.length ?? 0) > 0 ||
      (load === 'loading' ? count != null : shownSubtasks.length > 0),
    listProps: {
      load,
      onRetry: retry,
      checklists: checklists.data ?? [],
      list: {
        taskId: task.id,
        githubLinks: task.githubLinks,
        subtasks: shownSubtasks,
        adding,
        onStartAdding: startAdding,
        onCloseAdding: closeAdding,
      },
    },
    items: [
      {
        label: 'checklist',
        ariaLabel: 'Add checklist',
        disabled: createChecklist.isPending,
        onClick: () => {
          setLinkFailed(false)
          createChecklist.mutate(
            { name: null },
            {
              onSuccess: (checklist) => {
                startAdding(checklist.id, null)
                // The new checklist shows only once the list loads.
                retry()
              },
            },
          )
        },
      },
      {
        label: 'subtask',
        ariaLabel: 'Add subtask',
        onClick: () => {
          setSubtaskModalOpen(true)
        },
      },
      {
        label: 'existing task',
        ariaLabel: 'Add existing task',
        onClick: () => {
          createChecklist.reset()
          setLinkFailed(false)
          setLinkMenuOpen(true)
        },
      },
    ],
    errors: createChecklist.isError
      ? ['Could not add a checklist.']
      : linkFailed
        ? ['Could not add this task.']
        : [],
    dialogs: (
      <>
        <CreateTaskModal
          open={subtaskModalOpen}
          onOpenChange={setSubtaskModalOpen}
          parentId={task.id}
          parentTaskNumber={task.number}
          parentTaskTitle={task.title}
          defaultContext={task.context}
          defaultLabels={task.labels}
          {...(task.projectId != null ? { projectId: task.projectId } : {})}
        />
        <LinkExistingTaskMenu
          open={linkMenuOpen}
          onOpenChange={setLinkMenuOpen}
          parentId={task.id}
          parentNumber={task.number}
          parentTitle={task.title}
          onLinkError={() => {
            setLinkFailed(true)
          }}
        />
      </>
    ),
  }
}

export function TaskStepsSection({
  steps,
}: {
  steps: ReturnType<typeof useTaskSteps>
}) {
  return (
    <div>
      <h2 className="hidden min-h-11 items-center gap-2.5 font-mono text-xs font-medium text-muted-foreground-strong @min-[920px]:flex">
        steps
        <span className="font-normal text-muted-foreground">{steps.count}</span>
      </h2>
      <TaskStepsList {...steps.listProps} />
      <DetailListAddRow items={steps.items} errors={steps.errors} />
      {steps.dialogs}
    </div>
  )
}
