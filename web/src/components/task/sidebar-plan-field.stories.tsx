import type { Meta, StoryObj } from '@storybook/react-vite'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ComponentType } from 'react'

import { makeQueueItem } from '#components/task/queue-item-test-fixtures'
import { SidebarPlanField } from '#components/task/sidebar-plan-field'
import { DAY_QUEUE_KEY, queueKeys, WEEK_QUEUE_KEY } from '#hooks/use-queues'
import { formatLocalDate } from '#lib/date-range'

const taskId = '00000000-0000-0000-0000-000000000001'
const today = formatLocalDate(new Date())

function toQueueItems(prefix: string, taskIds: string[]) {
  return taskIds.map((id, index) =>
    makeQueueItem({
      id: `${prefix}-${String(index)}`,
      taskId: id,
      sortOrder: index,
    }),
  )
}

function seedQueues(
  queryClient: QueryClient,
  dayTaskIds: string[],
  weekTaskIds: string[],
) {
  queryClient.setQueryData(
    queueKeys.items(DAY_QUEUE_KEY, today),
    toQueueItems('day', dayTaskIds),
  )
  queryClient.setQueryData(
    queueKeys.items(WEEK_QUEUE_KEY, today),
    toQueueItems('week', weekTaskIds),
  )
}

function withSeededQueues(dayTaskIds: string[], weekTaskIds: string[]) {
  return (Story: ComponentType) => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: Infinity } },
    })
    seedQueues(queryClient, dayTaskIds, weekTaskIds)
    return (
      <QueryClientProvider client={queryClient}>
        <div className="w-80">
          <Story />
        </div>
      </QueryClientProvider>
    )
  }
}

const meta = {
  title: 'Task/TaskDetail/SidebarPlanField',
  component: SidebarPlanField,
  parameters: {
    layout: 'centered',
  },
  args: {
    save: () => {},
    savePriority: () => {},
  },
} satisfies Meta<typeof SidebarPlanField>

export default meta
type Story = StoryObj<typeof meta>

export const NoPlan: Story = {
  name: 'the plan field shows a task that is not in a queue',
  decorators: [withSeededQueues([], [])],
  args: { taskId, priority: 0 },
}

export const InTodayQueue: Story = {
  name: 'the plan field shows the task in today’s queue',
  decorators: [withSeededQueues(['other-task', taskId, 'other-task-2'], [])],
  args: { taskId, priority: 0 },
}

export const InThisWeekQueue: Story = {
  name: 'the plan field shows the task in this week’s queue',
  decorators: [withSeededQueues([], [taskId])],
  args: { taskId, priority: 0 },
}
