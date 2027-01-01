import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { TaskDetailHeader } from '#components/task/task-detail-header'
import { makeTaskDetail } from '#components/task/task-row-test-fixtures'
import { StoryRouter } from '#storybook-config/story-router'

const meta = {
  title: 'Task/TaskDetail/Header',
  component: TaskDetailHeader,
  args: {
    task: makeTaskDetail(),
    titleScrolledOut: false,
  },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <StoryRouter component={Story} paths={['/tasks']} />
      </QueryClientProvider>
    ),
  ],
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof TaskDetailHeader>

export default meta
type Story = StoryObj<typeof meta>

export const AtTop: Story = {
  name: 'shows the task number while the title is on screen',
}

export const TitleScrolledOut: Story = {
  name: 'shows the title next to the number once the title has scrolled away',
  args: { titleScrolledOut: true },
  tags: ['mobile-only'],
}
