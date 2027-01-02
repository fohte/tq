import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import {
  makeGithubBlocker,
  makeGithubLink,
} from '#components/task/github-link-test-fixtures'
import {
  makeTaskDetail,
  makeTaskWithDescription,
} from '#components/task/task-row-test-fixtures'
import { makeTaskWait } from '#components/task/task-wait-test-fixtures'
import { TaskWaitingList } from '#components/task/task-waiting-list'
import type { GithubBlocker, GithubLink } from '#hooks/use-github-link'
import type { LinkedTaskSummary, TaskWait } from '#hooks/use-tasks'
import { StoryRouter } from '#storybook-config/story-router'

// `waiting` sets the row order: waits, task blockers, then GitHub blockers.
function makeWaitingTask({
  waits = [],
  blockedBy = [],
  githubBlockers = [],
  githubLinks = [],
}: {
  waits?: TaskWait[]
  blockedBy?: LinkedTaskSummary[]
  githubBlockers?: GithubBlocker[]
  githubLinks?: GithubLink[]
}) {
  const blockerIds = new Set(githubBlockers.map(({ id }) => id))
  return makeTaskDetail({
    waits,
    blockedBy,
    githubBlockers,
    githubLinks,
    waiting: [
      ...waits
        .filter(
          ({ githubLinkId }) =>
            githubLinkId == null || !blockerIds.has(githubLinkId),
        )
        .map(({ id }) => ({ type: 'wait' as const, id })),
      ...blockedBy.map(({ id }) => ({ type: 'task' as const, id })),
      ...githubBlockers.map(({ id }) => ({ type: 'github' as const, id })),
    ],
  })
}

const pullRequest = makeGithubLink({
  id: 'link-pr',
  number: 212,
  kind: 'pull_request',
  title: 'Restore the redirect target after signing in',
})

const resolved = {
  resolvedAt: '2099-11-25T12:00:00.000Z',
  acknowledgedAt: null,
}
const acknowledged = {
  resolvedAt: '2099-11-20T12:00:00.000Z',
  acknowledgedAt: '2099-11-20T12:00:00.000Z',
}

const meta = {
  title: 'Task/TaskWaitingList',
  component: TaskWaitingList,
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
          paths={['/tasks/$taskId']}
        />
      </QueryClientProvider>
    ),
  ],
} satisfies Meta<typeof TaskWaitingList>

export default meta
type Story = StoryObj<typeof meta>

export const Blocking: Story = {
  name: 'shows a wait, a reply wait, a task blocker and a GitHub blocker',
  args: {
    task: makeWaitingTask({
      waits: [
        makeTaskWait({
          body: 'Wait for the [design review](https://example.com/review)',
        }),
        makeTaskWait({
          id: 'wait-reply',
          githubLinkId: pullRequest.id,
          body: 'Wait for the reviewer to reply',
        }),
      ],
      githubLinks: [pullRequest],
      blockedBy: [
        makeTaskWithDescription({
          id: 'task-002',
          number: 120,
          title: 'Upgrade the sample library',
        }),
      ],
      githubBlockers: [
        makeGithubBlocker({
          kind: 'issue',
          number: 45,
          title: 'Add an option to keep the redirect target',
        }),
      ],
    }),
  },
}

export const FollowUpOverdue: Story = {
  name: 'puts an overdue follow-up date under a body of several blocks',
  args: {
    task: makeWaitingTask({
      waits: [
        makeTaskWait({
          body: 'Ask the infrastructure team:\n\n- the session TTL\n- the cookie domain',
          followUpDate: '2020-01-05',
        }),
        makeTaskWait({
          id: 'wait-reply',
          githubLinkId: pullRequest.id,
          body: null,
          followUpDate: '2020-01-05',
        }),
      ],
      githubLinks: [pullRequest],
    }),
  },
}

export const AwaitingBlockerReply: Story = {
  name: 'offers to resolve the reply wait on an open blocker',
  args: {
    task: makeWaitingTask({
      waits: [
        makeTaskWait({
          id: 'wait-blocker',
          githubLinkId: 'github-blocker-1',
          body: 'Wait for the maintainer to answer',
        }),
      ],
      githubBlockers: [
        makeGithubBlocker({
          number: 77,
          title: 'Add a redirect parameter to the session API',
        }),
      ],
    }),
  },
}

export const Resolved: Story = {
  name: 'asks to acknowledge the resolved waits',
  args: {
    task: makeWaitingTask({
      waits: [
        makeTaskWait({ body: 'Check the session TTL', ...resolved }),
        makeTaskWait({
          id: 'wait-reply',
          githubLinkId: pullRequest.id,
          ...resolved,
        }),
        makeTaskWait({
          id: 'wait-blocker',
          githubLinkId: 'github-blocker-1',
          ...resolved,
        }),
      ],
      githubLinks: [pullRequest],
      githubBlockers: [
        makeGithubBlocker({
          number: 77,
          title: 'Add a redirect parameter to the session API',
        }),
      ],
    }),
  },
}

export const NoLongerBlocking: Story = {
  name: 'strikes through what no longer blocks the task',
  args: {
    task: makeWaitingTask({
      waits: [
        makeTaskWait({
          body: 'Get a reproduction environment',
          ...acknowledged,
        }),
        makeTaskWait({
          id: 'wait-blocker',
          githubLinkId: 'github-blocker-1',
          ...acknowledged,
        }),
      ],
      blockedBy: [
        makeTaskWithDescription({
          id: 'task-002',
          number: 120,
          title: 'Upgrade the sample library',
          status: 'completed',
        }),
      ],
      githubBlockers: [
        makeGithubBlocker({
          number: 40,
          state: 'merged',
          title: 'Fix the state check of the callback',
        }),
        makeGithubBlocker({
          id: 'github-blocker-2',
          kind: 'issue',
          number: 41,
          state: 'closed',
          title: 'Drop the old sign-in page',
        }),
      ],
    }),
  },
}
