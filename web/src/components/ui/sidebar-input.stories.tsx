import type { Meta, StoryObj } from '@storybook/react-vite'

import { SidebarInput } from '#components/ui/sidebar-input'

const meta = {
  title: 'UI/SidebarInput',
  component: SidebarInput,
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
  args: {
    'aria-label': 'Tag name',
    placeholder: 'tag name',
  },
} satisfies Meta<typeof SidebarInput>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'the input fills the value column',
}

export const Narrow: Story = {
  name: 'the narrow input leaves room for the tags before it',
  args: {
    narrow: true,
  },
}
