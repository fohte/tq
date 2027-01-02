import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { makeGithubLink } from '#components/task/github-link-test-fixtures'
import { TaskGithubList } from '#components/task/task-github-list'
import { makeTaskDetail } from '#components/task/task-row-test-fixtures'

const meta = {
  title: 'Task/TaskGithubList',
  component: TaskGithubList,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <div className="max-w-80">
          <Story />
        </div>
      </QueryClientProvider>
    ),
  ],
} satisfies Meta<typeof TaskGithubList>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'lists the issues and pull requests linked to the task',
  args: {
    task: makeTaskDetail({
      githubLinks: [
        makeGithubLink({
          number: 198,
          state: 'closed',
          title: 'Signing in again returns to the top page',
        }),
        makeGithubLink({
          id: 'link-2',
          number: 212,
          kind: 'pull_request',
          title: 'Restore the redirect target after signing in',
        }),
      ],
    }),
  },
}
