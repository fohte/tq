import { createFileRoute } from '@tanstack/react-router'
import { useEffect } from 'react'

import { TaskMainContent } from '#components/task/task-detail'
import { FullPageLoading } from '#components/ui/full-page-loading'
import { FullPageMessage } from '#components/ui/full-page-message'
import { TaskNotFoundError, useTask } from '#hooks/use-tasks'
import { recordRecentSearchItem } from '#lib/recent-search-items'
import { parseTaskDetailTab, type TaskDetailTab } from '#lib/task-detail-tabs'

export const Route = createFileRoute('/tasks/$taskId')({
  // `tab` is always returned so that an unknown value doesn't pass through.
  validateSearch: (
    search: Record<string, unknown>,
  ): { tab?: TaskDetailTab | undefined } => {
    const tab = parseTaskDetailTab(search['tab'])
    return { tab: tab === 'overview' ? undefined : tab }
  },
  component: TaskPage,
})

function TaskPage() {
  const { taskId } = Route.useParams()
  const { tab = 'overview' } = Route.useSearch()
  const navigate = Route.useNavigate()
  const { data: task, isLoading, error } = useTask(taskId)
  useEffect(() => {
    if (isLoading || error || task == null) return
    recordRecentSearchItem({
      kind: 'task',
      id: task.id,
      title: task.title,
      number: task.number,
      context: task.context,
    })
  }, [error, isLoading, task?.context, task?.id, task?.number, task?.title])

  if (isLoading) {
    return <FullPageLoading />
  }

  // A refetch that fails otherwise keeps the task on screen, with what is being
  // typed into it.
  if (!task || error instanceof TaskNotFoundError) {
    return <FullPageMessage>Task not found</FullPageMessage>
  }

  return (
    <TaskMainContent
      task={task}
      tab={tab}
      onTabChange={(next) => {
        void navigate({
          search: next === 'overview' ? {} : { tab: next },
          replace: true,
          resetScroll: false,
        })
      }}
    />
  )
}
