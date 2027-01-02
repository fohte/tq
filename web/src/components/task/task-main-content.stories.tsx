import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { makeAgentSession } from '#components/agent-session/task-agent-session-test-fixtures'
import { makeProjectDetail } from '#components/project/project-test-fixtures'
import { makeGithubLink } from '#components/task/github-link-test-fixtures'
import { makePrioritySettings } from '#components/task/priority-settings-test-fixtures'
import { makeAuthorInfo } from '#components/task/task-author-test-fixtures'
import {
  makeTaskChecklist,
  makeTaskChecklistItem,
} from '#components/task/task-checklist-test-fixtures'
import { TaskMainContent } from '#components/task/task-detail'
import { makeTaskPage } from '#components/task/task-page-test-fixtures'
import {
  makeTask,
  makeTaskDetail,
  makeTaskWithDescription,
} from '#components/task/task-row-test-fixtures'
import { makeTaskWait } from '#components/task/task-wait-test-fixtures'
import type { AgentSession } from '#hooks/use-agent-sessions'
import type { ProjectDetail } from '#hooks/use-projects'
import { ALL_PROJECTS_FILTER, projectKeys } from '#hooks/use-projects'
import { DAY_QUEUE_KEY, queueKeys, WEEK_QUEUE_KEY } from '#hooks/use-queues'
import type { TaskChecklist } from '#hooks/use-task-checklists'
import type { TaskPage } from '#hooks/use-task-pages'
import type { Task, TaskDetail } from '#hooks/use-tasks'
import { allTasksFilter, taskKeys } from '#hooks/use-tasks'
import { formatLocalDate } from '#lib/date-range'
import {
  activityKeys,
  commentKeys,
  labelKeys,
  prioritySettingsKeys,
  taskChecklistKeys,
} from '#lib/query-keys'
import type { TaskDetailTab } from '#lib/task-detail-tabs'
import { StoryRouter } from '#storybook-config/story-router'

const samplePages: TaskPage[] = [
  makeTaskPage({ taskId: '550e8400-e29b-41d4-a716-446655440000' }),
  makeTaskPage({
    id: 'page-002',
    taskId: '550e8400-e29b-41d4-a716-446655440000',
    title: 'Technical Spec',
    preview:
      '# API Design\n\nREST endpoints for the task management system.\n\n## Endpoints\n\n- GET /tasks\n- POST /tasks\n- PATCH /tasks/:id',
    sortOrder: 1,
    createdAt: '2026-03-21T00:00:00.000Z',
    updatedAt: '2026-03-21T00:00:00.000Z',
  }),
]

const baseTask = makeTaskDetail()

const sampleChecklists: TaskChecklist[] = [
  makeTaskChecklist({
    taskId: baseTask.id,
    name: 'Build',
    items: [
      makeTaskChecklistItem({
        content: 'Add the API',
        children: [
          makeTaskChecklistItem({
            id: '30000000-0000-4000-8000-000000000401',
            parentItemId: '30000000-0000-4000-8000-000000000001',
            content: 'Create the route',
            checkedAt: '2026-01-02T00:00:00.000Z',
          }),
          makeTaskChecklistItem({
            id: '30000000-0000-4000-8000-000000000402',
            parentItemId: '30000000-0000-4000-8000-000000000001',
            content: 'Document the response',
            note: 'Keep the response concise and include its status.',
          }),
        ],
      }),
    ],
  }),
]

const sampleSubtasks: Task[] = [
  makeTask({
    id: 'aaaa1111-0000-0000-0000-000000000001',
    number: 2,
    title: 'Add inline editing',
    status: 'completed',
    context: 'work',
    parentId: baseTask.id,
    parentNumber: baseTask.number,
  }),
  makeTask({
    id: 'aaaa1111-0000-0000-0000-000000000002',
    number: 3,
    title: 'Add sidebar fields',
    context: 'work',
    parentId: baseTask.id,
    parentNumber: baseTask.number,
  }),
]

const sampleSessions: AgentSession[] = [
  makeAgentSession({
    id: 'session-001',
    sessionId: 'session-001',
    cwd: '/Users/example/ghq/github.com/tq',
    label: 'Add inline editing',
    lastMessage: 'Implement the inline title editor',
    startedAt: '2026-03-20T09:00:00.000Z',
    lastActiveAt: '2026-03-20T09:34:00.000Z',
    endedAt: '2026-03-20T09:34:00.000Z',
  }),
]

function Providers({
  children,
  project,
  checklists = [],
}: {
  children: ReactNode
  project?: ProjectDetail | undefined
  checklists?: TaskChecklist[] | undefined
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity } },
  })
  // Seeds every query the children of TaskMainContent read, so stories do not
  // seed their own.
  queryClient.setQueryData(commentKeys.all(baseTask.id), [])
  queryClient.setQueryData(activityKeys.all(baseTask.id), [])
  queryClient.setQueryData(taskChecklistKeys.all(baseTask.id), checklists)
  queryClient.setQueryData(taskKeys.list(allTasksFilter), [])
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
    queryClient.setQueryData(projectKeys.fields(project.id), [])
  }

  return (
    <QueryClientProvider client={queryClient}>
      <StoryRouter
        component={() => <>{children}</>}
        paths={['/tasks', '/tasks/$taskId', '/tasks/$taskId/pages/$pageId']}
      />
    </QueryClientProvider>
  )
}

// --- TaskMainContent Stories ---

function MainContentStory({
  task,
  pages,
  subtasks,
  sessions,
  project,
  checklists,
  tab = 'overview',
  narrow = false,
}: {
  task: TaskDetail
  pages: TaskPage[]
  subtasks: Task[]
  sessions: AgentSession[]
  project?: ProjectDetail | undefined
  checklists?: TaskChecklist[] | undefined
  tab?: TaskDetailTab
  narrow?: boolean
}) {
  return (
    <Providers project={project} checklists={checklists}>
      {/* 900px leaves a content area narrower than the two-column layout */}
      <div className={narrow ? 'max-w-225' : undefined}>
        <TaskMainContent
          task={task}
          tab={tab}
          onTabChange={() => {}}
          pages={pages}
          subtasks={subtasks}
          sessions={sessions}
        />
      </div>
    </Providers>
  )
}

const mainContentMeta = {
  title: 'Task/TaskDetail/MainContent',
  component: MainContentStory,
  parameters: {
    layout: 'fullscreen',
  },
  args: {
    sessions: [],
  },
} satisfies Meta<typeof MainContentStory>

export default mainContentMeta
type Story = StoryObj<typeof mainContentMeta>

export const Default: Story = {
  name: 'shows an open task with its description and details',
  args: {
    task: { ...baseTask },
    pages: [],
    subtasks: [],
  },
}

export const Completed: Story = {
  name: 'shows details for a completed task',
  args: {
    task: {
      ...baseTask,
      status: 'completed',
      title: 'Set up CI pipeline',
    },
    pages: [],
    subtasks: [],
  },
}

export const NoDescription: Story = {
  name: 'shows a task without a description',
  args: {
    task: { ...baseTask, description: null, title: 'Task without description' },
    pages: [],
    subtasks: [],
  },
}

export const WithTags: Story = {
  name: 'shows a task with its labels',
  args: {
    task: {
      ...baseTask,
      title: 'Task with tags',
      labels: ['dev:tq', 'chore'],
    },
    pages: [],
    subtasks: [],
  },
}

export const WithMultipleGithubLinks: Story = {
  name: 'shows a task linked to several GitHub issues and pull requests',
  args: {
    tab: 'links',
    task: {
      ...baseTask,
      title: 'Add multi-link support',
      githubLinks: [
        makeGithubLink({
          number: 412,
          url: 'https://github.com/fohte/tq/issues/412',
          title: 'Support multiple GitHub links per task',
        }),
        makeGithubLink({
          id: 'link-2',
          number: 436,
          kind: 'pull_request',
          url: 'https://github.com/fohte/tq/pull/436',
          state: 'merged',
          title: 'api: allow associating multiple GitHub links with a task',
        }),
      ],
    },
    pages: [],
    subtasks: [],
  },
}

export const WithParent: Story = {
  name: 'shows a child task with its parent reference',
  args: {
    task: {
      ...baseTask,
      parentId: 'abcd0000-0000-0000-0000-000000000000',
      title: 'Subtask with parent',
    },
    pages: [],
    subtasks: [],
  },
}

export const WithPages: Story = {
  name: 'shows a task with its attached pages',
  args: {
    tab: 'links',
    task: { ...baseTask, title: 'Task with pages' },
    pages: samplePages,
    subtasks: [],
  },
}

export const WithChecklists: Story = {
  name: 'shows a task with nested checklists',
  args: {
    tab: 'steps',
    task: { ...baseTask },
    pages: [],
    subtasks: [],
    checklists: sampleChecklists,
  },
}

export const WithSubtasks: Story = {
  name: 'shows a task with subtasks and their completion count',
  args: {
    tab: 'steps',
    task: {
      ...baseTask,
      title: 'Task with subtasks',
      childCompletionCount: { completed: 1, total: 2 },
    },
    pages: [],
    subtasks: sampleSubtasks,
  },
}

export const WithSessions: Story = {
  name: 'shows a task with its agent session history',
  args: {
    tab: 'activity',
    task: { ...baseTask, title: 'Task with sessions' },
    pages: [],
    subtasks: [],
    sessions: sampleSessions,
  },
}

export const LlmAuthored: Story = {
  name: 'shows a task whose title and description were written by an agent',
  args: {
    task: {
      ...baseTask,
      title: 'Refactor the auth middleware',
      titleAuthor: makeAuthorInfo({ kind: 'llm', agent: 'sample-agent' }),
      descriptionAuthor: makeAuthorInfo({ kind: 'llm', agent: 'sample-agent' }),
    },
    pages: [],
    subtasks: [],
  },
}

export const ServiceAuthored: Story = {
  name: 'shows a task whose title and description were written by a service',
  args: {
    task: {
      ...baseTask,
      title: 'Task created by a service',
      titleAuthor: makeAuthorInfo({ kind: 'service', agent: 'sample-service' }),
      descriptionAuthor: makeAuthorInfo({
        kind: 'service',
        agent: 'sample-service',
      }),
    },
    pages: [],
    subtasks: [],
  },
}

const sampleProject: ProjectDetail = makeProjectDetail({
  id: 'aaaa0000-0000-0000-0000-000000000000',
  completionRate: 0.4,
  taskCount: { total: 10, completed: 4 },
})

export const WithProject: Story = {
  name: 'shows a task assigned to a project',
  args: {
    task: {
      ...baseTask,
      projectId: sampleProject.id,
      title: 'Task with project',
    },
    pages: [],
    subtasks: [],
    project: sampleProject,
  },
}

// --- Layouts ---

const tabbedTask = makeTaskDetail({
  checklistCompletionCount: { completed: 1, total: 2 },
  childCompletionCount: { completed: 1, total: 2 },
  commentCount: 3,
  githubLinks: [makeGithubLink()],
  waits: [makeTaskWait({ body: 'Wait for the design review' })],
  waiting: [{ type: 'wait', id: makeTaskWait().id }],
  pages: samplePages,
  blocking: [
    makeTaskWithDescription({
      id: 'aaaa1111-0000-0000-0000-000000000003',
      number: 4,
      title: 'Release the task detail page',
    }),
  ],
})

const tabbedArgs = {
  task: tabbedTask,
  pages: samplePages,
  subtasks: sampleSubtasks,
  sessions: sampleSessions,
  checklists: sampleChecklists,
}

export const TwoColumns: Story = {
  name: 'shows every section beside the attribute column on a wide screen',
  args: tabbedArgs,
  tags: ['desktop-only'],
}

export const OverviewTab: Story = {
  name: 'shows only the overview under tabs with counts on a narrow screen',
  args: { ...tabbedArgs, narrow: true },
}

export const StepsTab: Story = {
  name: 'shows the checklists and subtasks under the steps tab',
  args: { ...tabbedArgs, narrow: true, tab: 'steps' },
}

export const LinksTab: Story = {
  name: 'shows the pages and relations under the links tab',
  args: { ...tabbedArgs, narrow: true, tab: 'links' },
}

export const ActivityTab: Story = {
  name: 'shows the sessions and comments under the activity tab',
  args: { ...tabbedArgs, narrow: true, tab: 'activity' },
}
