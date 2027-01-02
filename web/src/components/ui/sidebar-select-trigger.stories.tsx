import { Select, SelectValue } from '@fohte/ui/select'
import type { Meta, StoryObj } from '@storybook/react-vite'

import { SidebarSelectTrigger } from '#components/ui/sidebar-select-trigger'

const meta = {
  title: 'UI/SidebarSelectTrigger',
  component: SidebarSelectTrigger,
  parameters: {
    layout: 'centered',
  },
  decorators: [
    (Story) => (
      <div className="dark w-48 bg-background p-4">
        <Select value="personal">
          <Story />
        </Select>
      </div>
    ),
  ],
} satisfies Meta<typeof SidebarSelectTrigger>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  name: 'the closed select shows its value without a chevron',
  args: {
    children: <SelectValue />,
  },
}
