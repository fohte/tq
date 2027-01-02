import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fn } from 'storybook/test'

import { ChecklistItemNote } from '#components/task/task-checklist-item-note'
import { makeTaskChecklistItem } from '#components/task/task-checklist-test-fixtures'

const meta = {
  title: 'Task/ChecklistItemNote',
  component: ChecklistItemNote,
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
    item: makeTaskChecklistItem({
      note: '## Where\n\nThe team channel, with a [link](https://example.org).\n\n- the notes\n- the guide',
    }),
    editing: false,
    onDone: fn(),
  },
} satisfies Meta<typeof ChecklistItemNote>

export default meta
type Story = StoryObj<typeof meta>

export const Clamped: Story = {
  name: 'cuts long details after three lines',
}

export const Short: Story = {
  name: 'shows short details without "show more"',
  args: { item: makeTaskChecklistItem({ note: 'Ask the **whole** team.' }) },
}
