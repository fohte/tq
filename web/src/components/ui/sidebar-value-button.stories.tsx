import type { Meta, StoryObj } from '@storybook/react-vite'

import { SidebarValueButton } from '#components/ui/sidebar-value-button'

const meta = {
  title: 'UI/SidebarValueButton',
  component: SidebarValueButton,
  parameters: {
    layout: 'centered',
  },
  decorators: [
    (Story) => (
      <div className="dark w-48 bg-background p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof SidebarValueButton>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'the button shows the value of a field',
  args: {
    children: 'Nov 27',
  },
}

export const LongValue: Story = {
  name: 'a long value is cut off with an ellipsis',
  args: {
    children: '#112 Rework the sign-in flow for the mobile app',
  },
}

export const Expanded: Story = {
  name: 'the button keeps its underline while its popup is open',
  args: {
    children: 'every Monday',
    expanded: true,
  },
}
