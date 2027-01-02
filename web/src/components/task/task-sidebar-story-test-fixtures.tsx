import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { makePrioritySettings } from '#components/task/priority-settings-test-fixtures'
import { makeTaskDetail } from '#components/task/task-row-test-fixtures'
import type { ProjectField } from '#hooks/use-project-fields'
import {
  ALL_PROJECTS_FILTER,
  type ProjectDetail,
  projectKeys,
} from '#hooks/use-projects'
import { DAY_QUEUE_KEY, queueKeys, WEEK_QUEUE_KEY } from '#hooks/use-queues'
import { allTasksFilter, taskKeys } from '#hooks/use-tasks'
import { formatLocalDate } from '#lib/date-range'
import { labelKeys, prioritySettingsKeys } from '#lib/query-keys'
import { StoryRouter } from '#storybook-config/story-router'

export function TaskSidebarStoryProviders({
  children,
  project,
  projectFields = [],
}: {
  children: ReactNode
  project?: ProjectDetail | undefined
  projectFields?: ProjectField[] | undefined
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  queryClient.setQueryData(taskKeys.list(allTasksFilter), [])
  // The parent search excludes the descendants of the task being edited.
  queryClient.setQueryData(
    taskKeys.list({
      view: 'row',
      context: 'all',
      status: 'all',
      limit: 'unlimited',
      descendantOf: makeTaskDetail().id,
    }),
    [],
  )
  queryClient.setQueryData(labelKeys.list({ context: 'personal' }), [])
  queryClient.setQueryData(prioritySettingsKeys.all, makePrioritySettings())
  queryClient.setQueryData(
    projectKeys.list(ALL_PROJECTS_FILTER),
    project ? [project] : [],
  )
  const todayStr = formatLocalDate(new Date())
  queryClient.setQueryData(queueKeys.items(DAY_QUEUE_KEY, todayStr), [])
  queryClient.setQueryData(queueKeys.items(WEEK_QUEUE_KEY, todayStr), [])
  if (project) {
    queryClient.setQueryData(projectKeys.detail(project.id), project)
    queryClient.setQueryData(projectKeys.fields(project.id), projectFields)
  }
  return (
    <QueryClientProvider client={queryClient}>
      <StoryRouter
        component={() => <>{children}</>}
        paths={[
          '/tasks',
          '/tasks/$taskId',
          '/projects/$projectId',
          '/recurring/$templateId',
        ]}
      />
    </QueryClientProvider>
  )
}
