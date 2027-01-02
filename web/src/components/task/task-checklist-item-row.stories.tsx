import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fn } from 'storybook/test'

import { ChecklistItemRows } from '#components/task/task-checklist-item-row'
import { makeTaskChecklistItem } from '#components/task/task-checklist-test-fixtures'

const meta = {
  title: 'Task/ChecklistItemRows',
  component: ChecklistItemRows,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <QueryClientProvider client={new QueryClient()}>
        <Story />
      </QueryClientProvider>
    ),
  ],
  args: {
    checklistId: 'checklist-1',
    list: {
      taskId: 'task-1',
      githubLinks: [],
      subtasks: [],
      adding: undefined,
      onStartAdding: fn(),
      onCloseAdding: fn(),
    },
    items: [
      makeTaskChecklistItem({
        content: 'Announce the release to everyone who runs their own server',
        children: [
          makeTaskChecklistItem({
            id: 'item-child',
            content: 'Draft the message',
            checkedAt: '2026-01-02T00:00:00.000Z',
          }),
        ],
      }),
    ],
  },
} satisfies Meta<typeof ChecklistItemRows>

export default meta
type Story = StoryObj<typeof meta>

export const Nested: Story = {
  name: 'wraps a long title and connects its subitem with a line',
}
