import { Link, useNavigate } from '@tanstack/react-router'
import { ChevronLeft, Trash2 } from 'lucide-react'
import { useState } from 'react'

import { DeleteTaskDialog } from '#components/task/delete-task-dialog'
import { ActionsMenu } from '#components/ui/actions-menu'
import type { TaskDetail } from '#hooks/use-tasks'
import { cn } from '#lib/utils'

// The breadcrumb row, which on a phone is a bar pinned to the top.
export function TaskDetailHeader({
  task,
  titleScrolledOut,
  className,
}: {
  task: Pick<TaskDetail, 'id' | 'number' | 'title' | 'parentId'>
  titleScrolledOut: boolean
  className?: string
}) {
  const navigate = useNavigate()
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)

  return (
    <header
      className={cn(
        'flex min-h-7 items-center font-mono text-xs text-muted-foreground max-md:sticky max-md:top-0 max-md:z-20 max-md:h-12 max-md:shrink-0 max-md:border-b max-md:bg-background max-md:text-muted-foreground-strong',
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
      <nav
        aria-label="Breadcrumb"
        className="flex min-w-0 flex-1 items-baseline gap-2.5 md:gap-1.75"
      >
        <Link to="/tasks" className="hover:text-foreground max-md:hidden">
          tasks
        </Link>
        <span className="max-md:hidden">/</span>
        <span className="shrink-0 md:text-muted-foreground-strong">
          #{task.number}
        </span>
        {titleScrolledOut && (
          <span className="truncate font-sans text-sm font-bold text-foreground md:hidden">
            {task.title}
          </span>
        )}
      </nav>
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
