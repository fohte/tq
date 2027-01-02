import type { Meta, StoryObj } from '@storybook/react-vite'

import { makeTask } from '#components/task/task-row-test-fixtures'
import { TaskSubtaskStepRow } from '#components/task/task-subtask-step-row'

const meta = {
  title: 'Task/TaskSubtaskStepRow',
  component: TaskSubtaskStepRow,
  parameters: { layout: 'padded' },
  args: {
    task: makeTask({
      number: 131,
      title:
        'Write the migration guide for the people who run their own server',
    }),
  },
} satisfies Meta<typeof TaskSubtaskStepRow>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'shows an open subtask with its number',
}

export const Overdue: Story = {
  name: 'shows the due date in red once it has passed',
  args: {
    task: makeTask({ title: 'Fix the flaky test', dueDate: '2001-11-20' }),
  },
}

export const Duplicate: Story = {
  name: 'strikes a subtask closed as a duplicate',
  args: {
    task: makeTask({
      title: 'Record a demo video',
      status: 'completed',
      statusReason: 'duplicate',
    }),
  },
}
