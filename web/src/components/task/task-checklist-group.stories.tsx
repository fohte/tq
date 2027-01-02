import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fn } from 'storybook/test'

import { TaskChecklistGroup } from '#components/task/task-checklist-group'
import {
  makeTaskChecklist,
  makeTaskChecklistItem,
} from '#components/task/task-checklist-test-fixtures'

const checklist = makeTaskChecklist({
  name: null,
  items: [makeTaskChecklistItem({ content: 'Order the cake' })],
})

const meta = {
  title: 'Task/TaskChecklistGroup',
  component: TaskChecklistGroup,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <Story />
      </QueryClientProvider>
    ),
  ],
  args: {
    list: {
      taskId: 'task-1',
      githubLinks: [],
      subtasks: [],
      adding: undefined,
      onStartAdding: fn(),
      onCloseAdding: fn(),
    },
    checklist,
    checklistIds: [checklist.id],
  },
} satisfies Meta<typeof TaskChecklistGroup>

export default meta
type Story = StoryObj<typeof meta>

export const Unnamed: Story = {
  name: 'puts the count and the menu of an unnamed checklist beside its items',
}
