import { TaskDetailBreadcrumb } from '#components/task/task-detail-breadcrumb'
import {
  EditControls,
  type TextEditingControls,
} from '#components/ui/edit-controls'

// Keeps `done` in reach on wide screens once the breadcrumb row has scrolled
// away during editing. A phone pins the breadcrumb row itself instead.
export function TaskDetailPinnedBar({
  number,
  title,
  editing,
}: {
  number: number
  title: string | undefined
  editing: TextEditingControls
}) {
  return (
    <div className="-mx-4.25 flex h-12 items-center gap-1 border-b bg-background px-4.25 font-mono text-xs text-muted-foreground">
      <TaskDetailBreadcrumb number={number} title={title} />
      <EditControls {...editing} />
    </div>
  )
}
