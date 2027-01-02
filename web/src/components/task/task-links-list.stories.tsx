import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { makeGithubLink } from '#components/task/github-link-test-fixtures'
import { TaskLinksList } from '#components/task/task-links-list'
import { makeTaskPage } from '#components/task/task-page-test-fixtures'
import {
  makeTaskDetail,
  makeTaskWithDescription,
} from '#components/task/task-row-test-fixtures'
import { makeTaskWait } from '#components/task/task-wait-test-fixtures'
import { StoryRouter } from '#storybook-config/story-router'

function makeLinkedTask(
  number: number,
  title: string,
  status: 'todo' | 'completed' = 'todo',
) {
  return makeTaskWithDescription({
    id: `task-${String(number)}`,
    number,
    title,
    status,
  })
}

const blocked = makeLinkedTask(210, 'Measure the sign-in funnel')
const mentionedTasks = [
  makeLinkedTask(211, 'Collect the most reported defects'),
  makeLinkedTask(212, 'Extend the session lifetime', 'completed'),
  makeLinkedTask(213, 'Review the cookie attributes'),
  makeLinkedTask(214, 'Rewrite the error page copy'),
  makeLinkedTask(215, 'Drop the old sign-in page', 'completed'),
]

const wait = makeTaskWait({ body: 'Wait for the design review' })

const fullTask = makeTaskDetail({
  waits: [wait],
  waiting: [{ type: 'wait', id: wait.id }],
  githubLinks: [
    makeGithubLink({
      number: 198,
      kind: 'issue',
      title: 'Signing in again returns to the top page',
    }),
  ],
  pages: [
    makeTaskPage({ title: 'Investigation notes' }),
    makeTaskPage({ id: 'page-002', title: 'Redirect flow', format: 'html' }),
    makeTaskPage({ id: 'page-003', title: 'Release steps' }),
    makeTaskPage({ id: 'page-004', title: 'Rollback steps' }),
  ],
  blocking: [blocked],
  mentions: mentionedTasks.map(({ id }) => id),
  links: { outgoing: mentionedTasks, incoming: [] },
})

const meta = {
  title: 'Task/TaskLinksList',
  component: TaskLinksList,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <StoryRouter
          component={() => (
            <div className="max-w-80">
              <Story />
            </div>
          )}
          paths={['/tasks/$taskId', '/tasks/$taskId/pages/$pageId']}
        />
      </QueryClientProvider>
    ),
  ],
} satisfies Meta<typeof TaskLinksList>

export default meta
type Story = StoryObj<typeof meta>

export const Full: Story = {
  name: 'lists every kind of link with the rest of the pages and related tasks folded',
  args: { task: fullTask },
}

export const Expanded: Story = {
  name: 'offers to show less after every page and related task',
  args: {
    task: fullTask,
    defaultPagesExpanded: true,
    defaultRelatedExpanded: true,
  },
}

export const Duplicate: Story = {
  name: 'puts the task it duplicates first',
  args: {
    task: {
      ...fullTask,
      status: 'completed',
      statusReason: 'duplicate',
      duplicateOfNumber: 190,
      duplicateOfTask: makeLinkedTask(
        190,
        'Signing in returns to the top page',
      ),
    },
  },
}

export const BlocksOnly: Story = {
  name: 'folds the fourth blocked task under the blocks rows',
  args: {
    task: makeTaskDetail({
      blocking: [blocked, ...mentionedTasks.slice(0, 3)],
    }),
  },
}
