import type { Meta, StoryObj } from '@storybook/react-vite'

import { TaskDetailBreadcrumb } from '#components/task/task-detail-breadcrumb'
import { StoryRouter } from '#storybook-config/story-router'

const meta = {
  title: 'Task/TaskDetail/Breadcrumb',
  component: TaskDetailBreadcrumb,
  args: { number: 42, title: undefined },
  decorators: [
    (Story) => (
      <StoryRouter
        component={() => (
          <div className="flex font-mono text-xs text-muted-foreground">
            <Story />
          </div>
        )}
        paths={['/tasks']}
      />
    ),
  ],
  parameters: { layout: 'padded' },
} satisfies Meta<typeof TaskDetailBreadcrumb>

export default meta
type Story = StoryObj<typeof meta>

export const NumberOnly: Story = {
  name: 'shows the path to the task by its number',
}

export const WithTitle: Story = {
  name: 'truncates a long title shown next to the number',
  args: {
    title:
      'Return to the page that was open after signing in again, including its query and filters, on every screen of the app',
  },
}
