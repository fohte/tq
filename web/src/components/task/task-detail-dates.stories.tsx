import type { Meta, StoryObj } from '@storybook/react-vite'

import { makeAuthorInfo } from '#components/task/task-author-test-fixtures'
import { TaskDetailDates } from '#components/task/task-detail-dates'

// "updated ..." is relative to now, so updatedAt follows the clock.
const threeHoursAgo = new Date(Date.now() - 3 * 60 * 60 * 1000)

const meta = {
  title: 'Task/TaskDetail/Dates',
  component: TaskDetailDates,
  args: {
    createdAt: '2026-01-05T12:00:00.000Z',
    updatedAt: threeHoursAgo.toISOString(),
    createdBy: makeAuthorInfo({ kind: 'llm', agent: 'assistant-a' }),
  },
} satisfies Meta<typeof TaskDetailDates>

export default meta
type Story = StoryObj<typeof meta>

export const OpenedByAgent: Story = {
  name: 'names the agent that opened the task',
}

export const OpenedByHuman: Story = {
  name: 'omits the author of a task opened by a person',
  args: { createdBy: makeAuthorInfo({ kind: 'human' }) },
}
