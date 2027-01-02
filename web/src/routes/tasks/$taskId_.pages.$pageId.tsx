import { createFileRoute } from '@tanstack/react-router'

import { PageBreadcrumb } from '#components/task/page-breadcrumb'
import { TaskPageEditor } from '#components/task/task-page-editor'
import { BackLink } from '#components/ui/back-header-bar'
import { ScreenHeaderBar } from '#components/ui/screen-header-bar'
import { useTaskPage } from '#hooks/use-task-pages'
import { useTask } from '#hooks/use-tasks'

export const Route = createFileRoute('/tasks/$taskId_/pages/$pageId')({
  validateSearch: (
    search: Record<string, unknown>,
  ): { edit?: true | undefined } => ({
    edit: search['edit'] === true ? true : undefined,
  }),
  component: TaskPageView,
})

function TaskPageView() {
  const { taskId, pageId } = Route.useParams()
  const { edit } = Route.useSearch()
  const { data: task } = useTask(taskId)
  const { data: page, isLoading } = useTaskPage(taskId, pageId)

  return (
    <div className="flex h-full flex-col">
      <ScreenHeaderBar>
        <BackLink
          to="/tasks/$taskId"
          params={{ taskId }}
          search={{ tab: 'links' }}
          aria-label="Back"
        />
        <PageBreadcrumb
          isLoading={isLoading}
          taskNumber={task?.number}
          page={page}
        />
      </ScreenHeaderBar>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <TaskPageEditor
          taskId={taskId}
          pageId={pageId}
          defaultContentEditing={edit}
        />
      </div>
    </div>
  )
}
