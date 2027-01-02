import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { TaskBlockingSection } from '#components/task/task-blocking-section'
import { makeTaskWithDescription } from '#components/task/task-row-test-fixtures'
import { StoryRouter } from '#storybook-config/story-router'

const meta = {
  title: 'Task/TaskBlockingSection',
  component: TaskBlockingSection,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <StoryRouter component={() => <Story />} paths={['/tasks/$taskId']} />
      </QueryClientProvider>
    ),
  ],
} satisfies Meta<typeof TaskBlockingSection>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'lists the tasks this task blocks',
  args: {
    blocking: [
      makeTaskWithDescription({
        id: 'task-002',
        number: 24,
        title: 'Measure the sign-in flow',
      }),
    ],
  },
}
