import type { Meta, StoryObj } from '@storybook/react-vite'

import { SubtaskStateIcon } from '#components/task/subtask-state-icon'
import { makeTask } from '#components/task/task-row-test-fixtures'

const meta = {
  title: 'Task/SubtaskStateIcon',
  component: SubtaskStateIcon,
  parameters: { layout: 'padded' },
  args: { task: makeTask() },
} satisfies Meta<typeof SubtaskStateIcon>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = {
  name: 'draws an open subtask as a circle',
}

export const Waiting: Story = {
  name: 'draws a waiting subtask as an hourglass',
  args: { task: makeTask({ hasUnresolvedWait: true }) },
}

export const Completed: Story = {
  name: 'draws a completed subtask as a check',
  args: {
    task: makeTask({ status: 'completed', statusReason: 'completed' }),
  },
}
