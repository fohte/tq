import { Link, useNavigate } from '@tanstack/react-router'
import { ChevronLeft, Trash2 } from 'lucide-react'
import { type Ref, useState } from 'react'

import { DeleteTaskDialog } from '#components/task/delete-task-dialog'
import { TaskDetailBreadcrumb } from '#components/task/task-detail-breadcrumb'
import { ActionsMenu } from '#components/ui/actions-menu'
import {
  EditControls,
  type TextEditingControls,
} from '#components/ui/edit-controls'
import { PencilButton } from '#components/ui/pencil-button'
import type { TaskDetail } from '#hooks/use-tasks'
import { cn } from '#lib/utils'

// The breadcrumb row, which on a phone is a bar pinned to the top.
export function TaskDetailHeader({
  ref,
  task,
  titleScrolledOut,
  editing,
  onEdit,
  className,
}: {
  ref?: Ref<HTMLElement>
  task: Pick<TaskDetail, 'id' | 'number' | 'title' | 'parentId'>
  titleScrolledOut: boolean
  // Given while the title and description are being edited.
  editing?: TextEditingControls | undefined
  onEdit: () => void
  className?: string
}) {
  const navigate = useNavigate()
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

  return (
    <header
      ref={ref}
      className={cn(
        'flex min-h-7 items-center md:gap-1 font-mono text-xs text-muted-foreground max-md:sticky max-md:top-0 max-md:z-20 max-md:h-12 max-md:shrink-0 max-md:border-b max-md:bg-background max-md:text-muted-foreground-strong',
        titleScrolledOut ? 'max-md:border-border' : 'max-md:border-transparent',
        className,
      )}
    >
      <Link
        to="/tasks"
        aria-label="Back to tasks"
        className="flex h-full w-10 shrink-0 items-center justify-center md:hidden"
      >
        <ChevronLeft className="size-5" />
      </Link>
      <TaskDetailBreadcrumb
        number={task.number}
        title={titleScrolledOut ? task.title : undefined}
        titleClassName="md:hidden"
      />
      {editing != null ? (
        <EditControls {...editing} />
      ) : (
        <>
          <PencilButton label="Edit title and description" onClick={onEdit} />
          <ActionsMenu
            aria-label="Task actions"
            desktopTriggerLayout="large"
            mobileTriggerLayout="bar"
            items={[
              {
                icon: <Trash2 className="h-4 w-4" />,
                label: 'delete…',
                onClick: () => {
                  setDeleteDialogOpen(true)
                },
                destructive: true,
              },
            ]}
          />
        </>
      )}
      <DeleteTaskDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        taskId={task.id}
        taskNumber={task.number}
        taskTitle={task.title}
        taskHasParent={task.parentId != null}
        onDeleted={() => {
          void navigate({ to: '/tasks' })
        }}
      />
    </header>
  )
}
