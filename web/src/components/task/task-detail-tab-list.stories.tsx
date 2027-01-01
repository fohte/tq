import type { Meta, StoryObj } from '@storybook/react-vite'
import { fn } from 'storybook/test'

import { TaskDetailTabList } from '#components/task/task-detail-tab-list'

const meta = {
  title: 'Task/TaskDetail/TabList',
  component: TaskDetailTabList,
  args: {
    tab: 'overview',
    counts: { steps: '3/11', links: '4', activity: '2' },
    onTabChange: fn(),
  },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof TaskDetailTabList>

export default meta
type Story = StoryObj<typeof meta>

export const WithCounts: Story = {
  name: 'underlines the overview tab and shows the counts of the other tabs',
}

export const WithoutCounts: Story = {
  name: 'shows the links tab selected with no counts',
  args: { tab: 'links', counts: {} },
}
