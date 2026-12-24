import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

import { TaskMentionCard } from '#components/task/task-mention-card'
import { makeTaskPreview } from '#components/task/task-preview-test-fixtures'
import { taskPreviewKeys } from '#lib/query-keys'
import { StoryRouter } from '#storybook-config/story-router'

type TaskPreview = ReturnType<typeof makeTaskPreview>

const baseTask = makeTaskPreview({
  id: '00000000-0000-0000-0000-000000000001',
  number: 42,
  title: 'Implement task mention live preview',
  description:
    'Adds live preview cards for tq-123-style task mentions when they are the entire content of a paragraph.',
})

function Providers({
  number,
  task,
  children,
}: {
  number: number
  task: TaskPreview | null
  children: ReactNode
}) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  queryClient.setQueryData(taskPreviewKeys.preview(String(number)), task)

  return (
    <QueryClientProvider client={queryClient}>
      <StoryRouter
        component={() => <>{children}</>}
        paths={['/tasks/$taskId']}
      />
    </QueryClientProvider>
  )
}

function TaskMentionCardWithProviders({
  number,
  raw,
  task,
}: {
  number: number
  raw: string
  task: TaskPreview | null
}) {
  return (
    <Providers number={number} task={task}>
      <div className="w-full max-w-96">
        <TaskMentionCard data={{ number }} raw={raw} />
      </div>
    </Providers>
  )
}

const meta = {
  title: 'Task/TaskMentionCard',
  component: TaskMentionCardWithProviders,
  parameters: {
    layout: 'centered',
  },
} satisfies Meta<typeof TaskMentionCardWithProviders>

export default meta
type Story = StoryObj<typeof meta>

export const Todo: Story = {
  name: 'the card previews an unfinished task mention',
  args: {
    number: baseTask.number,
    raw: `tq-${String(baseTask.number)}`,
    task: baseTask,
  },
}

export const Completed: Story = {
  name: 'the card previews a completed task mention',
  args: {
    number: baseTask.number,
    raw: `tq-${String(baseTask.number)}`,
    task: {
      ...baseTask,
      status: 'completed',
      statusReason: 'completed',
      title: 'Set up CI pipeline',
    },
  },
}

export const LongTitle: Story = {
  name: 'the card clamps a long task title and description',
  args: {
    number: baseTask.number,
    raw: `tq-${String(baseTask.number)}`,
    task: {
      ...baseTask,
      title:
        'This is a very long task title that should be clamped to two lines instead of overflowing the card layout indefinitely',
      description:
        'This is a fairly long description that should be clamped to three lines instead of overflowing the card indefinitely, so the card keeps a predictable height regardless of how verbose the underlying task description is.',
    },
  },
}

// The task preview hasn't resolved yet (or the mentioned number doesn't
// exist): the card falls back to rendering the raw matched text while its
// data is unresolved.
export const Unresolved: Story = {
  name: 'the card shows raw mention text while its task is unresolved',
  args: { number: 999, raw: 'tq-999', task: null },
}
