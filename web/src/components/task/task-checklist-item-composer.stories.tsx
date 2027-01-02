import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fn } from 'storybook/test'

import { ChecklistItemComposer } from '#components/task/task-checklist-item-composer'

const meta = {
  title: 'Task/ChecklistItemComposer',
  component: ChecklistItemComposer,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <Story />
      </QueryClientProvider>
    ),
  ],
  args: {
    taskId: 'task-1',
    checklistId: 'checklist-1',
    parentItemId: null,
    depth: 0,
    request: 1,
    onClose: fn(),
  },
} satisfies Meta<typeof ChecklistItemComposer>

export default meta
type Story = StoryObj<typeof meta>

export const TopLevel: Story = {
  name: 'types a new item in bold',
}

export const Nested: Story = {
  name: 'types a new subitem behind its guide',
  args: { parentItemId: 'item-1', depth: 1 },
}
