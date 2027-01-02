import type { Meta, StoryObj } from '@storybook/react-vite'

import { TaskDetailPinnedBar } from '#components/task/task-detail-pinned-bar'
import { StoryRouter } from '#storybook-config/story-router'

const meta = {
  title: 'Task/TaskDetail/PinnedBar',
  component: TaskDetailPinnedBar,
  args: {
    number: 42,
    title: undefined,
    editing: { saveState: 'saved', onRetry: () => {}, onDone: () => {} },
  },
  decorators: [
    (Story) => (
      <StoryRouter
        component={() => (
          <div className="px-10">
            <Story />
          </div>
        )}
        paths={['/tasks']}
      />
    ),
  ],
  parameters: { layout: 'fullscreen' },
  // A phone pins the breadcrumb row instead.
  tags: ['desktop-only'],
} satisfies Meta<typeof TaskDetailPinnedBar>

export default meta
type Story = StoryObj<typeof meta>

export const TitleOnScreen: Story = {
  name: 'keeps the number, the save state, and done in reach',
}

export const TitleScrolledOut: Story = {
  name: 'adds the title once it has scrolled away',
  args: { title: 'Return to the page that was open after signing in again' },
}
