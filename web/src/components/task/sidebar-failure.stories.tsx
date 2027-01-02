import type { Meta, StoryObj } from '@storybook/react-vite'

import { SidebarFailure } from '#components/task/sidebar-failure'

const meta = {
  title: 'Task/SidebarFailure',
  component: SidebarFailure,
  parameters: {
    layout: 'centered',
  },
} satisfies Meta<typeof SidebarFailure>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'the message says which change failed',
  args: {
    message: 'Could not change due.',
  },
}
